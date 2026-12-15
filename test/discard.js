import assert from "node:assert/strict";
import { test } from "node:test";

import { discardPlan } from "../src/git/discard.js";

test("from the unstaged list, restores changed files and cleans new ones", () => {
  const files = [
    { path: "a.js", status: "M" },
    { path: "b.js", status: "?" },
    { path: "c.js", status: "D" },
  ];
  assert.deepEqual(discardPlan(files, false), { restore: ["a.js", "c.js"], clean: ["b.js"], count: 3 });
});

test("leaves conflicted files alone", () => {
  const files = [
    { path: "a.js", status: "U" },
    { path: "b.js", status: "M" },
  ];
  assert.deepEqual(discardPlan(files, false), { restore: ["b.js"], clean: [], count: 1 });
  assert.deepEqual(discardPlan([files[0]], false), { restore: [], clean: [], count: 0 });
});

test("from the staged list, restores everything, new files too", () => {
  const files = [
    { path: "a.js", status: "M" },
    { path: "b.js", status: "A" },
  ];
  assert.deepEqual(discardPlan(files, true), { restore: ["a.js", "b.js"], clean: [], count: 2 });
});

test("a staged rename brings back the old path as well", () => {
  const files = [{ path: "new.js", origPath: "old.js", status: "R" }];
  assert.deepEqual(discardPlan(files, true), { restore: ["new.js", "old.js"], clean: [], count: 1 });
});
