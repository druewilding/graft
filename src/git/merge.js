// Reads the message git writes for a merge or cherry-pick that stopped for
// conflicts (MERGE_MSG, from the Rust `in_progress` command). Lines starting
// with # are notes for whoever edits it, such as which files clashed, so
// they go.

export function mergeMessage(text) {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim();
}

// `in_progress`: which it is ("merge" or "cherry-pick") on the first line,
// then the message. Nothing in progress is null.
export function parseInProgress(output) {
  if (output == null) return null;
  const newline = output.indexOf("\n");
  const kind = newline === -1 ? output : output.slice(0, newline);
  return { kind, message: newline === -1 ? "" : mergeMessage(output.slice(newline + 1)) };
}
