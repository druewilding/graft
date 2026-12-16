// Makes a patch from part of a file's diff, for staging or unstaging just some
// of its lines with `git apply --cached`, the way `git add --patch` does, or
// for discarding them, with `git apply --reverse` on the working tree.
//
// The lines are chosen by their place in parseDiff's lines. To stage, the patch
// goes forward onto the index, which has the old side: an added line that
// isn't chosen is left out, and a deleted one stays, as context. To unstage, it
// goes backwards (`--reverse`) off the index, which has the new side, so it's
// the other way round: an added line that isn't chosen stays, and a deleted
// one is left out.

import { parseDiff } from "./diff.js";

// The changed lines in each hunk, by their place in parseDiff's lines
export function hunks(lines) {
  const found = [];
  lines.forEach((line, i) => {
    if (line.type === "hunk") found.push({ header: i, changes: [] });
    else if (line.type === "add" || line.type === "delete") found.at(-1)?.changes.push(i);
  });
  return found;
}

// A patch with only the chosen lines' changes, or null if none are chosen.
// `output` is the diff as git gave it, header and all. Throws when the chosen
// lines can't be taken on their own.
export function makePatch(output, chosen, { reverse = false } = {}) {
  const all = output.split("\n");
  const header = all.slice(
    0,
    all.findIndex((text) => text.startsWith("@@ "))
  );
  const { lines } = parseDiff(output);
  const pick = new Set(chosen);

  const body = [];
  let shift = 0; // How far the new side has moved, from the hunks so far
  let oldLines = 0;
  let newLines = 0;

  for (const { header: at, changes } of hunks(lines)) {
    if (!changes.some((i) => pick.has(i))) continue;
    const [, start, count] = lines[at].text.match(/^@@ -(\d+)(?:,(\d+))? /);
    // With no lines, a side's start is the line before
    const first = Number(count ?? 1) === 0 ? Number(start) + 1 : Number(start);

    const kept = [];
    let olds = 0;
    let news = 0;
    let dropped = false; // So a note about the line before goes too
    for (let i = at + 1; i < lines.length && lines[i].type !== "hunk"; i++) {
      const { type, text } = lines[i];
      let mark;
      if (type === "context") mark = " ";
      else if (type === "note") {
        if (!dropped) kept.push(`\\ ${text}`);
        continue;
      } else if (pick.has(i)) mark = type === "add" ? "+" : "-";
      else if ((type === "add") === reverse) mark = " ";
      else mark = null;

      dropped = mark === null;
      if (dropped) continue;
      kept.push(mark + text);
      if (mark !== "+") olds++;
      if (mark !== "-") news++;
    }

    // A line with no newline after it can only be the last. Left as context
    // with lines after it, git would join the next one onto it.
    kept.forEach((text, k) => {
      if (text.startsWith("\\") && kept[k - 1]?.startsWith(" ") && k < kept.length - 1) {
        throw new Error(
          "The file's last line has no newline, so it can't be left out while lines after it are " +
            "taken. Choose its change too, or the whole hunk."
        );
      }
    });

    const newFirst = first + shift;
    const range = (from, n) => `${n === 0 ? from - 1 : from},${n}`;
    body.push(`@@ -${range(first, olds)} +${range(newFirst, news)} @@`, ...kept);
    shift += news - olds;
    oldLines += olds;
    newLines += news;
  }
  if (body.length === 0) return null;

  return [...fileHeader(header, oldLines, newLines), ...body, ""].join("\n");
}

// The file's header, made to fit. Part of a new file is still a new file if
// nothing was there before (staging some of its lines), but not if some of it
// stays (unstaging some of them), and the same goes for a deleted file. The
// index line names whole files' blobs, which a part doesn't match, so it goes.
function fileHeader(header, oldLines, newLines) {
  const created = header.some((text) => text.startsWith("new file mode")) && oldLines > 0;
  const deleted = header.some((text) => text.startsWith("deleted file mode")) && newLines > 0;
  const gitPath = (side) => header.find((text) => text.startsWith(side === "a" ? "+++ " : "--- "))?.slice(4);

  return header
    .filter((text) => !text.startsWith("index "))
    .filter((text) => !(created && text.startsWith("new file mode")))
    .filter((text) => !(deleted && text.startsWith("deleted file mode")))
    .map((text) => {
      // /dev/null becomes the file, named as on its other side
      if (created && text === "--- /dev/null") return `--- a/${gitPath("a").replace(/^b\//, "")}`;
      if (deleted && text === "+++ /dev/null") return `+++ b/${gitPath("b").replace(/^a\//, "")}`;
      return text;
    });
}
