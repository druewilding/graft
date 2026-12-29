// Where the remotes' tags are, and which of yours should follow them.
//
// Git has nothing like origin/main for tags: a tag is a tag, and fetching
// leaves one you already have alone, even when the remote has moved its own,
// as GitHub Actions' v1 tags are. So Graft's fetch also notes where each remote
// has the tags you have, in refs of its own, refs/graft/tags/<remote>/<tag>
// (`note_tags` in src-tauri/src/lib.rs).
//
// To tell a tag that's behind from one you've moved yourself, it also keeps the
// commit where yours and the remote's were last the same (`agreed`).

const LOCAL = "refs/tags/";
const REMOTE = "refs/graft/tags/";

// Splits "origin/v1" into { remote, tag }, or null if it's no remote's. Remote
// names can have slashes in them too, so it's the longest that fits.
export function splitRemoteTag(name, remoteNames) {
  const remote = remoteNames.filter((r) => name.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
  return remote ? { remote, tag: name.slice(remote.length + 1) } : null;
}

// Reads the Rust `tag_refs` command: a full ref name, the object it points to
// and, for an annotated tag, the commit that leads to, separated by 0x1f, one
// tag a line. Gives { local: { v1: tag }, remote: { origin: { v1: tag } } },
// where a tag is { object, commit }.
export function parseTagRefs(output, remoteNames) {
  const local = new Map();
  const remote = new Map(remoteNames.map((name) => [name, new Map()]));
  for (const line of output.split("\n")) {
    const [ref, object, peeled] = line.split("\x1f");
    const tag = { object, commit: peeled || object };
    if (ref.startsWith(LOCAL)) {
      local.set(ref.slice(LOCAL.length), tag);
    } else if (ref.startsWith(REMOTE)) {
      const rest = ref.slice(REMOTE.length);
      const theirs = splitRemoteTag(rest, remoteNames);
      if (theirs) remote.get(theirs.remote).set(theirs.tag, tag);
    }
  }
  return { local, remote };
}

// Reads what formatAgreed wrote: a remote, a tag and a commit a line, separated
// by 0x1f. Gives a Map from "remote\x1ftag" to the commit.
export function parseAgreed(text) {
  const lines = text.split("\n").filter((line) => line !== "");
  return new Map(
    lines.map((line) => {
      const at = line.lastIndexOf("\x1f");
      return [line.slice(0, at), line.slice(at + 1)];
    })
  );
}

export function formatAgreed(agreed) {
  return [...agreed].map(([key, commit]) => `${key}\x1f${commit}\n`).join("");
}

const keyOf = (remote, name) => `${remote}\x1f${name}`;

// `agreed`, brought up to date with where the tags are now. Those the remotes
// no longer have are left out.
export function updateAgreed(agreed, { local, remote }) {
  const updated = new Map();
  for (const [remoteName, tags] of remote) {
    for (const [name, { commit }] of tags) {
      const key = keyOf(remoteName, name);
      if (local.get(name)?.commit === commit) updated.set(key, commit);
      else if (agreed.has(key)) updated.set(key, agreed.get(key));
    }
  }
  return updated;
}

// Which of your tags should move after a fetch, as [{ name, from, to, forward }]:
//
// - one that's still where it last was the same as the remote's moves along
//   with the remote's
// - one that has never been the same as a remote's may only move forwards
//   (`forward`, which the Rust `move_tags` checks), and only when every remote
//   has just been fetched (`all`), so there's none it could belong to instead
//
// A tag you've moved yourself stays, as does one that a remote still has where
// yours is, or that remotes have in different places.
export function tagsToMove({ local, remote }, agreed, { all }) {
  const moves = [];
  for (const [name, mine] of local) {
    const theirs = [...remote].flatMap(([remoteName, tags]) =>
      tags.has(name) ? [{ now: tags.get(name), was: agreed.get(keyOf(remoteName, name)) }] : []
    );
    if (theirs.length === 0 || theirs.some(({ now }) => now.commit === mine.commit)) continue;
    const followed = theirs.filter(({ was }) => was === mine.commit);
    const unseen = all && theirs.every(({ was }) => !was) ? theirs : [];
    const from = followed.length > 0 ? followed : unseen;
    if (new Set(from.map(({ now }) => now.commit)).size !== 1) continue;
    moves.push({ name, from: mine.object, to: from[0].now.object, forward: followed.length === 0 });
  }
  return moves;
}

// The move that takes your tag to where a remote has it, given { remote, tag },
// or null if either isn't there
export function moveTo({ local, remote }, { remote: remoteName, tag: name }) {
  const mine = local.get(name);
  const theirs = remote.get(remoteName)?.get(name);
  return mine && theirs ? { name, from: mine.object, to: theirs.object, forward: false } : null;
}

// What to add to "Fetched graft from every remote"
export function movedTagsText({ moved, failed }) {
  return [
    moved.length > 0 ? `, and updated ${listed(moved)}` : "",
    failed.length > 0 ? `, but couldn't update ${listed(failed)}` : "",
  ].join("");
}

function listed(names) {
  if (names.length > 3) return `${names.length} tags`;
  if (names.length === 1) return `the tag ${names[0]}`;
  return `the tags ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
