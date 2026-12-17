// Reads what the Rust `log` command prints (src-tauri/src/lib.rs): one commit
// per NUL-separated record, its fields separated by the unit separator (0x1f),
// in the order of FIELDS. Keep the two in step.
//
// Hashes are whatever length the repository uses: 40 characters for SHA-1, 64
// for SHA-256. Never assume either.

// The most commits the log gives, so a huge repository still loads quickly.
// The same as --max-count in the Rust `log` command.
export const LOG_LIMIT = 50_000;

const FIELDS = ["hash", "shortHash", "parents", "refs", "author", "email", "time", "subject"];

export function parseLog(output) {
  return output
    .split("\0")
    .map((record) => record.replace(/^\n/, ""))
    .filter((record) => record !== "")
    .map((record) => {
      const values = record.split("\x1f");
      const commit = Object.fromEntries(FIELDS.map((field, i) => [field, values[i] ?? ""]));
      return {
        ...commit,
        parents: commit.parents === "" ? [] : commit.parents.split(" "),
        refs: parseRefs(commit.refs),
        date: new Date(Number(commit.time) * 1000),
      };
    });
}

// Reads git's --decorate=full list, like
// "HEAD -> refs/heads/main, refs/remotes/origin/main, tag: refs/tags/v1.0.0".
// Full names are needed to tell a local branch called origin/x from a remote one.
// A remote branch goes just before the local branch of the same name
// (origin/main, then main), and the rest keep git's order.
export function parseRefs(decoration) {
  if (decoration === "") return [];
  const refs = decoration.split(", ").flatMap((ref) => {
    if (ref === "HEAD") return [{ type: "head", name: "HEAD" }];
    if (ref.startsWith("HEAD -> ")) return [{ ...parseRef(ref.slice("HEAD -> ".length)), current: true }];
    if (ref.startsWith("tag: ")) return [parseRef(ref.slice("tag: ".length))];
    const parsed = parseRef(ref);
    // origin/HEAD only says which branch the remote thinks is the main one
    return parsed.type === "remote" && parsed.name.endsWith("/HEAD") ? [] : [parsed];
  });
  const local = (remote) => remote.name.slice(remote.name.indexOf("/") + 1);
  const paired = (remote) => refs.some((ref) => ref.type === "branch" && ref.name === local(remote));
  return refs.flatMap((ref) => {
    if (ref.type === "remote") return paired(ref) ? [] : [ref];
    if (ref.type !== "branch") return [ref];
    return [...refs.filter((other) => other.type === "remote" && local(other) === ref.name), ref];
  });
}

function parseRef(ref) {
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
