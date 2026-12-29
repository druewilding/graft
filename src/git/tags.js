// Where a remote's tags are, and which of yours should follow them.
//
// Git has nothing like origin/main for tags: a tag is a tag, and fetching
// leaves one you already have alone, even when the remote has moved its own,
// as GitHub Actions' v1 tags are. So Graft's fetch also keeps each remote's
// tags in refs of its own, refs/graft/tags/<remote>/<tag> (see `fetch` in
// src-tauri/src/lib.rs).

const LOCAL = "refs/tags/";
const REMOTE = "refs/graft/tags/";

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
      // Remote names can have slashes in them too, so match the longest one
      const name = remoteNames.filter((r) => rest.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
      if (name) remote.get(name).set(rest.slice(name.length + 1), tag);
    }
  }
  return { local, remote };
}

// Which of your tags should move after a fetch, as [{ name, from, to, forward }],
// from the tags before it and after it:
//
// - one that was where the remote had it moves along with the remote's
// - one Graft hasn't seen on the remote before may only move forwards
//   (`forward`, which the Rust `move_tags` checks), and only when every remote
//   has just been fetched (`all`), so there's none it could belong to instead
//
// A tag you've moved yourself stays, as does one that a remote still has where
// yours is, or that remotes have in different places.
export function tagsToMove(before, after, { all }) {
  const moves = [];
  for (const [name, mine] of after.local) {
    const theirs = [...after.remote].flatMap(([remote, tags]) =>
      tags.has(name) ? [{ now: tags.get(name), was: before.remote.get(remote)?.get(name) }] : []
    );
    if (theirs.length === 0 || theirs.some(({ now }) => now.object === mine.object)) continue;
    const followed = theirs.filter(({ was }) => was?.object === mine.object);
    const unseen = all ? theirs.filter(({ now, was }) => !was && now.commit !== mine.commit) : [];
    const from = followed.length > 0 ? followed : unseen;
    if (new Set(from.map(({ now }) => now.object)).size !== 1) continue;
    moves.push({ name, from: mine.object, to: from[0].now.object, forward: followed.length === 0 });
  }
  return moves;
}

// The move that takes your tag to where a remote has it, given the remote's
// ("origin/v1"), or null if either isn't there
export function moveTo({ local, remote }, remoteTag) {
  for (const [remoteName, tags] of remote) {
    if (!remoteTag.startsWith(`${remoteName}/`)) continue;
    const name = remoteTag.slice(remoteName.length + 1);
    const mine = local.get(name);
    const theirs = tags.get(name);
    if (mine && theirs) return { name, from: mine.object, to: theirs.object, forward: false };
  }
  return null;
}

// What to add to "Fetched graft from every remote"
export function movedTagsText(names) {
  if (names.length === 0) return "";
  return names.length <= 3 ? `, and updated ${listed(names)}` : `, and updated ${names.length} tags`;
}

function listed(names) {
  if (names.length === 1) return `the tag ${names[0]}`;
  return `the tags ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
