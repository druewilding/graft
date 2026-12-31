// Reads what the Rust `log` command prints (src-tauri/src/lib.rs): one commit
// per NUL-separated record, its fields separated by the unit separator (0x1f),
// in the order of FIELDS. Keep the two in step.
//
// Hashes are whatever length the repository uses: 40 characters for SHA-1, 64
// for SHA-256. Never assume either.

import { splitRemoteTag } from "./tags.js";

// The most commits the log gives, so a huge repository still loads quickly.
// The same as --max-count in the Rust `log` command.
export const LOG_LIMIT = 50_000;

const REMOTE_TAGS = "refs/graft/tags/";

const FIELDS = ["hash", "shortHash", "parents", "refs", "author", "email", "time", "subject"];

// remoteNames: the repository's remotes, to tell which one a remote's tag is on
export function parseLog(output, remoteNames = []) {
  const commits = output
    .split("\0")
    .map((record) => record.replace(/^\n/, ""))
    .filter((record) => record !== "")
    .map((record) => {
      const values = record.split("\x1f");
      const commit = Object.fromEntries(FIELDS.map((field, i) => [field, values[i] ?? ""]));
      return {
        ...commit,
        parents: commit.parents === "" ? [] : commit.parents.split(" "),
        refs: parseRefs(commit.refs, remoteNames),
        date: new Date(Number(commit.time) * 1000),
      };
    });
  return foldStash(commits);
}

// git keeps a stash as a commit whose other parents hold what was staged
// ("index on main: …") and any untracked files ("untracked files on main: …").
// Those are git's own bookkeeping, so, as Fork does, they're left out, and the
// stash is one row just above the commit it was made on, with only its message.
export function foldStash(commits) {
  const stash = commits.find((commit) => commit.refs.some((ref) => ref.type === "stash"));
  if (!stash || stash.parents.length === 0) return commits;
  const [base, ...helpers] = stash.parents;
  // Only drop a helper nothing else leads to
  const needed = new Set(commits.filter((c) => c !== stash).flatMap((c) => c.parents));
  const hidden = new Set(helpers.filter((hash) => !needed.has(hash)));
  const folded = {
    ...stash,
    parents: [base],
    refs: stash.refs.map((ref) => (ref.type === "stash" ? { ...ref, name: "stash@{0}" } : ref)),
    subject: stash.subject.replace(/^(?:WIP on|On) [^:]*: /, ""),
    stash: true,
  };
  const rest = commits.filter((commit) => commit !== stash && !hidden.has(commit.hash));
  // Nothing comes from a stash, so just above its base is always in order.
  // A base too old for the log leaves the stash where git put it.
  const at = rest.findIndex((commit) => commit.hash === base);
  if (at === -1) return [folded, ...rest];
  return [...rest.slice(0, at), folded, ...rest.slice(at)];
}

// Reads git's --decorate=full list, like
// "HEAD -> refs/heads/main, refs/remotes/origin/main, tag: refs/tags/v1.0.0".
// Full names are needed to tell a local branch called origin/x from a remote one.
// Tags always come first and the current branch last. A remote branch goes just
// before the local branch of the same name (origin/main, then main), and the
// rest keep git's order.
//
// A remote's tags are Graft's own refs (src/git/tags.js). One on the same commit
// as your tag of that name isn't listed as well: your tag has it in `remotes`.
export function parseRefs(decoration, remoteNames = []) {
  if (decoration === "") return [];
  const refs = decoration.split(", ").flatMap((ref) => {
    if (ref === "HEAD") return [{ type: "head", name: "HEAD" }];
    if (ref.startsWith("HEAD -> ")) return [{ ...parseRef(ref.slice("HEAD -> ".length), remoteNames), current: true }];
    if (ref.startsWith("tag: ")) return [parseRef(ref.slice("tag: ".length), remoteNames)];
    const parsed = parseRef(ref, remoteNames);
    // origin/HEAD only says which branch the remote thinks is the main one
    return parsed.type === "remote" && parsed.name.endsWith("/HEAD") ? [] : [parsed];
  });
  const local = (remote) => remote.name.slice(remote.name.indexOf("/") + 1);
  const sameTag = (theirs, tag) => theirs.type === "remote-tag" && tag.type === "tag" && theirs.tag === tag.name;
  const paired = (remote) => refs.some((ref) => ref.type === "branch" && ref.name === local(remote));
  const currentLast = [...refs.filter((ref) => !ref.current), ...refs.filter((ref) => ref.current)];
  const ordered = currentLast.flatMap((ref) => {
    if (ref.type === "remote") return paired(ref) ? [] : [ref];
    if (ref.type === "remote-tag") return refs.some((other) => sameTag(ref, other)) ? [] : [ref];
    if (ref.type === "tag") {
      const remotes = refs.filter((other) => sameTag(other, ref)).map(({ remote }) => remote);
      return [remotes.length > 0 ? { ...ref, remotes } : ref];
    }
    if (ref.type !== "branch") return [ref];
    return [...refs.filter((other) => other.type === "remote" && local(other) === ref.name), ref];
  });
  const isTag = (ref) => ref.type === "tag" || ref.type === "remote-tag";
  return [...ordered.filter(isTag), ...ordered.filter((ref) => !isTag(ref))];
}

function parseRef(ref, remoteNames) {
  if (ref.startsWith(REMOTE_TAGS)) {
    const name = ref.slice(REMOTE_TAGS.length);
    return { type: "remote-tag", name, ...splitRemoteTag(name, remoteNames) };
  }
  for (const [prefix, type] of [
    ["refs/heads/", "branch"],
    ["refs/remotes/", "remote"],
    ["refs/tags/", "tag"],
  ]) {
    if (ref.startsWith(prefix)) return { type, name: ref.slice(prefix.length) };
  }
  if (ref === "refs/stash") return { type: "stash", name: "stash" };
  return { type: "other", name: ref };
}
