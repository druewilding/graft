// Whether the commit button can be pressed, and if not, why not, for its
// tooltip. While amending, something has to change, or the "amended" commit
// would only be a copy of the last one, which can't be pushed without forcing.
//
// A merge that stopped for conflicts is committed once they're fixed, even
// if that leaves nothing different from the branch you're on.
//
// staged: how many files are staged since the last commit. conflicted: how
// many files still have conflicts. lastMessage: the last commit's message
// while amending, or null until it's loaded.

export function whyNotCommit({ busy, merging, conflicted, amend, hasCommit, staged, message, lastMessage }) {
  if (busy) return "Graft is busy";
  if (merging) {
    if (conflicted > 0) return "Fix the conflicts and stage the files first";
    return message.trim() === "" ? "Write a commit message first" : null;
  }
  if (amend && !hasCommit) return "There's no commit to amend yet";
  if (!amend && staged === 0) return "Stage some changes first";
  if (message.trim() === "") return "Write a commit message first";
  if (!amend || staged > 0 || lastMessage == null) return null;
  if (message.trim() !== lastMessage.trim()) return null;
  return "Stage some changes, or change the message, to amend the commit";
}
