// Reads the message git writes for a merge that stopped for conflicts
// (MERGE_MSG, from the Rust `merging` command). Lines starting with # are
// notes for whoever edits it, such as which files clashed, so they go.

export function mergeMessage(text) {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim();
}
