import assert from "node:assert/strict";
import { test } from "node:test";

import { parseDiff } from "../src/git/diff.js";

test("reads lines with their old and new line numbers, skipping the header", () => {
  const output = [
    "diff --git a/a.txt b/a.txt",
    "index 96c18f0..eb50e4b 100644",
    "--- a/a.txt",
    "+++ b/a.txt",
    "@@ -1,2 +1,2 @@",
    " hi",
    "-old",
    "+new",
    "\\ No newline at end of file",
    "",
  ].join("\n");
  assert.deepEqual(parseDiff(output), {
    binary: false,
    lines: [
      { type: "hunk", text: "@@ -1,2 +1,2 @@" },
      { type: "context", text: "hi", oldLine: 1, newLine: 1 },
      { type: "delete", text: "old", oldLine: 2 },
      { type: "add", text: "new", newLine: 2 },
      { type: "note", text: "No newline at end of file" },
    ],
  });
});

test("a new file starts at line 1", () => {
  const { lines } = parseDiff("--- /dev/null\n+++ b/x\n@@ -0,0 +1 @@\n+x y\n");
  assert.deepEqual(lines[1], { type: "add", text: "x y", newLine: 1 });
});

test("knows a binary file when it sees one", () => {
  assert.equal(parseDiff("diff --git a/i.png b/i.png\nBinary files /dev/null and b/i.png differ\n").binary, true);
});
