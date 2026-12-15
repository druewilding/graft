import assert from "node:assert/strict";
import { test } from "node:test";

import { isAncestor } from "../src/graph/ancestry.js";

//   m      merge of b into a2
//   | \
//   a2 b
//   | /
//   a1
const commits = [
  { hash: "m", parents: ["a2", "b"] },
  { hash: "a2", parents: ["a1"] },
  { hash: "b", parents: ["a1"] },
  { hash: "a1", parents: [] },
];

test("finds a commit down either side of a merge", () => {
  assert.equal(isAncestor(commits, "a1", "m"), true);
  assert.equal(isAncestor(commits, "b", "m"), true);
  assert.equal(isAncestor(commits, "m", "m"), true);
});

test("a commit on another branch isn't in the history", () => {
  assert.equal(isAncestor(commits, "b", "a2"), false);
  assert.equal(isAncestor(commits, "m", "a1"), false);
});
