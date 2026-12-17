import assert from "node:assert/strict";
import { test } from "node:test";

import { isGenerated, parseBlame, parseTextFiles, parseTree } from "../src/git/blame.js";

const A = "a".repeat(64);
const B = "b".repeat(40);

test("lists the text files and their lines, leaving out lock files", () => {
  const output = "HEAD:README.md\x0012\nHEAD:src/a\nb.js\x003\nHEAD:package-lock.json\x00900\nHEAD:empty.txt\x000\n";
  assert.deepEqual(parseTextFiles(output), [
    { path: "README.md", lines: 12 },
    { path: "src/a\nb.js", lines: 3 },
  ]);
  assert.deepEqual(parseTextFiles(""), []);
  assert.equal(isGenerated("site/yarn.lock"), true);
  assert.equal(isGenerated("src/lock.js"), false);
});

test("reads each file's blob from the tree", () => {
  const output = `100644 blob ${A}\tREADME.md\x00160000 commit ${B}\tvendor/lib\x00100644 blob ${B}\tsrc/has\ttab.js\x00`;
  assert.deepEqual(
    parseTree(output),
    new Map([
      ["README.md", A],
      ["src/has\ttab.js", B],
    ])
  );
});

test("counts the lines each commit wrote, with when and why", () => {
  const output = [
    `${A} 1 1 3`,
    "author Someone",
    "author-time 1797364000",
    "summary feat: Start",
    "filename a.js",
    `${B} 4 4 2`,
    "author-time 1797450000",
    "summary fix: Mend it",
    "previous " + A + " a.js",
    "filename a.js",
    `${A} 7 6 1`,
    "filename a.js",
    "",
  ].join("\n");
  assert.deepEqual(parseBlame(output), {
    lines: { [A]: 4, [B]: 2 },
    commits: {
      [A]: { author: "Someone", time: 1797364000000, summary: "feat: Start" },
      [B]: { author: "", time: 1797450000000, summary: "fix: Mend it" },
    },
  });
});
