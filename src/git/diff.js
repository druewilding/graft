// Reads one file's unified diff into lines, each with its line numbers in the
// old and new file. The header (diff --git, index, ---, +++) is left out.

export function parseDiff(output) {
  if (/^Binary files .* differ$/m.test(output)) return { binary: true, lines: [] };

  const lines = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const text of output.split("\n")) {
    const hunk = text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      lines.push({ type: "hunk", text });
    } else if (!inHunk) {
      continue;
    } else if (text.startsWith("+")) {
      lines.push({ type: "add", text: text.slice(1), newLine: newLine++ });
    } else if (text.startsWith("-")) {
      lines.push({ type: "delete", text: text.slice(1), oldLine: oldLine++ });
    } else if (text.startsWith(" ")) {
      lines.push({ type: "context", text: text.slice(1), oldLine: oldLine++, newLine: newLine++ });
    } else if (text.startsWith("\\")) {
      lines.push({ type: "note", text: text.slice(2) });
    }
  }

  return { binary: false, lines };
}
