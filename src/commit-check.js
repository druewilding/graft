// Whether the commit button can be pressed, and if not, why not, for its
// tooltip. While amending, something has to change, or the "amended" commit
// would only be a copy of the last one, which can't be pushed without forcing.
//
// staged: how many files are staged since the last commit. lastMessage: the
// last commit's message while amending, or null until it's loaded.

export function whyNotCommit({ busy, amend, hasCommit, staged, message, lastMessage }) {
  if (busy) return "Graft is busy";
  if (amend && !hasCommit) return "There's no commit to amend yet";
  if (!amend && staged === 0) return "Stage some changes first";
  if (message.trim() === "") return "Write a commit message first";
  if (!amend || staged > 0 || lastMessage == null) return null;
  if (message.trim() !== lastMessage.trim()) return null;
  return "Stage some changes, or change the message, to amend the commit";
}
