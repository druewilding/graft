import assert from "node:assert/strict";
import { test } from "node:test";

import { whyNotCommit } from "../src/commit-check.js";

const ready = {
  busy: false,
  amend: false,
  hasCommit: true,
  staged: 2,
  message: "feat: Add a thing",
  lastMessage: null,
};

test("commits when something's staged and there's a message", () => {
  assert.equal(whyNotCommit(ready), null);
});

test("doesn't commit with nothing staged, no message, or while busy", () => {
  assert.equal(whyNotCommit({ ...ready, staged: 0 }), "Stage some changes first");
  assert.equal(whyNotCommit({ ...ready, message: "  \n " }), "Write a commit message first");
  assert.equal(whyNotCommit({ ...ready, busy: true }), "Graft is busy");
  assert.equal(whyNotCommit({ ...ready, message: "\n\nJust a description" }), "Write a subject first");
});

test("amends with only a new message, or only new files", () => {
  const amending = { ...ready, amend: true, staged: 0, lastMessage: "feat: Add a thing" };
  assert.equal(whyNotCommit({ ...amending, message: "feat: Add a better thing" }), null);
  assert.equal(whyNotCommit({ ...amending, staged: 1 }), null);
});

test("doesn't amend when nothing would change", () => {
  const amending = { ...ready, amend: true, staged: 0, lastMessage: "feat: Add a thing\n" };
  assert.equal(
    whyNotCommit(amending),
    "Stage some changes, or change the message, to amend the commit",
    "the same message, give or take spaces at the end"
  );
  assert.equal(whyNotCommit({ ...amending, hasCommit: false }), "There's no commit to amend yet");
  assert.equal(whyNotCommit({ ...amending, message: "" }), "Write a commit message first");
});

test("finishes a merge once its conflicts are fixed, even with nothing staged", () => {
  const merging = { ...ready, finishing: "merge", staged: 0, message: "Merge branch 'feature'" };
  assert.equal(whyNotCommit(merging), null);
  assert.equal(whyNotCommit({ ...merging, conflicted: 2 }), "Fix the conflicts and stage the files first");
  assert.equal(whyNotCommit({ ...merging, message: "" }), "Write a commit message first");
});

test("finishes a cherry-pick only when something's left to commit", () => {
  const picking = { ...ready, finishing: "cherry-pick", message: "fix: A thing" };
  assert.equal(whyNotCommit(picking), null);
  assert.equal(whyNotCommit({ ...picking, conflicted: 1 }), "Fix the conflicts and stage the files first");
  assert.equal(whyNotCommit({ ...picking, staged: 0 }), "Nothing's left to commit, so abort the cherry-pick instead");
});
