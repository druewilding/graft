// Whether the commit button can be pressed, and if not, why not, for its
// tooltip. While amending, something has to change, or the "amended" commit
// would only be a copy of the last one, which can't be pushed without forcing.
//
// A merge that stopped for conflicts is committed once they're fixed, even
// if that leaves nothing different from the branch you're on. A cherry-pick
// isn't: git won't make it if nothing's left to commit.
//
// staged: how many files are staged since the last commit. conflicted: how
// many files still have conflicts. message: the message git would be given
// (src/git/message.js), so a description with no subject starts with a blank
// line. lastMessage: the last commit's message while amending, or null until
// it's loaded.

// What's missing from the message, if anything
function missing(message) {
  if (message.trim() === "") return "Write a commit message first";
  if (message.split("\n")[0].trim() === "") return "Write a subject first";
  return null;
}

// finishing: "merge" or "cherry-pick" while one waits for its conflicts to
// be fixed, otherwise null
export function whyNotCommit({ busy, finishing, conflicted, amend, hasCommit, staged, message, lastMessage }) {
  if (busy) return "Graft is busy";
  if (finishing) {
    if (conflicted > 0) return "Fix the conflicts and stage the files first";
    if (finishing === "cherry-pick" && staged === 0) {
      return "Nothing's left to commit, so abort the cherry-pick instead";
    }
    return missing(message);
  }
  if (amend && !hasCommit) return "There's no commit to amend yet";
  if (!amend && staged === 0) return "Stage some changes first";
  if (missing(message)) return missing(message);
  if (!amend || staged > 0 || lastMessage == null) return null;
  if (message.trim() !== lastMessage.trim()) return null;
  return "Stage some changes, or change the message, to amend the commit";
}
