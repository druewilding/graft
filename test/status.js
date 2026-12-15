import assert from "node:assert/strict";
import { test } from "node:test";

import { isPushed, parseAmendStaged, parseStatus } from "../src/git/status.js";

const zero = "0".repeat(64);
const blob = "9".repeat(64);

test("reads the branch and which files are staged, unstaged and new", () => {
  const output = [
    `# branch.oid ${"a".repeat(64)}`,
    "# branch.head main",
    "# branch.upstream origin/main",
    "# branch.ab +2 -1",
    `1 AM N... 000000 100644 100644 ${zero} ${blob} a.txt`,
    `1 .D N... 100644 100644 000000 ${blob} ${blob} gone.txt`,
    `2 R. N... 100644 100644 100644 ${blob} ${blob} R100 new name.txt`,
    "old name.txt",
    "? with space.txt",
    "",
  ].join("\0");
  const { branch, staged, unstaged, conflicted } = parseStatus(output);
  assert.deepEqual(branch, { head: "main", oid: "a".repeat(64), upstream: "origin/main", ahead: 2, behind: 1 });
  assert.deepEqual(staged, [
    { path: "a.txt", status: "A" },
    { path: "new name.txt", status: "R", origPath: "old name.txt" },
  ]);
  assert.deepEqual(unstaged, [
    { path: "a.txt", status: "M" },
    { path: "gone.txt", status: "D" },
    { path: "with space.txt", status: "?" },
  ]);
  assert.deepEqual(conflicted, []);
});

test("a new repository has no commit yet, and a detached HEAD has no branch", () => {
  assert.equal(parseStatus("# branch.oid (initial)\0# branch.head main\0").branch.oid, null);
  assert.equal(parseStatus(`# branch.oid ${"a".repeat(64)}\0# branch.head (detached)\0`).branch.head, null);
});

test("reads conflicts", () => {
  const output = `u UU N... 100644 100644 100644 100644 ${blob} ${blob} ${blob} both changed.txt\0`;
  assert.deepEqual(parseStatus(output).conflicted, [{ path: "both changed.txt", status: "U" }]);
});

test("reads the staged files while amending, with the old path of a rename", () => {
  const output = ["A", "new.txt", "M", "with space.txt", "R100", "old name.txt", "new name.txt", ""].join("\0");
  assert.deepEqual(parseAmendStaged(output), [
    { path: "new.txt", status: "A" },
    { path: "with space.txt", status: "M" },
    { path: "new name.txt", status: "R", origPath: "old name.txt" },
  ]);
  assert.deepEqual(parseAmendStaged(""), []);
});

test("knows whether the last commit has been pushed", () => {
  const branch = { head: "main", oid: "a".repeat(64), upstream: "origin/main", ahead: 0, behind: 0 };
  assert.equal(isPushed(branch), true);
  assert.equal(isPushed({ ...branch, behind: 3 }), true, "behind, but the commit is on the upstream");
  assert.equal(isPushed({ ...branch, ahead: 1 }), false, "the last commit is only here");
  assert.equal(isPushed({ ...branch, upstream: null }), false, "nowhere to push to");
  assert.equal(isPushed({ ...branch, oid: null }), false, "no commit yet");
  assert.equal(isPushed(undefined), false);
});

test("lists new files among the changed ones, in path order", () => {
  const output = [
    `1 .M N... 100644 100644 100644 ${blob} ${blob} apps/billing/a.js`,
    `1 .M N... 100644 100644 100644 ${blob} ${blob} apps/zebra/a.js`,
    "? apps/licensing-service/new.js",
    "? README.md",
    "",
  ].join("\0");
  assert.deepEqual(
    parseStatus(output).unstaged.map((file) => file.path),
    ["README.md", "apps/billing/a.js", "apps/licensing-service/new.js", "apps/zebra/a.js"]
  );
});
