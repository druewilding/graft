import assert from "node:assert/strict";
import { test } from "node:test";

import { subjectParts } from "../src/git/subject.js";

test("marks a conventional commit's type, up to the colon", () => {
  assert.deepEqual(subjectParts("feat: Add a thing"), [{ text: "feat:", prefix: true }, { text: " Add a thing" }]);
  assert.deepEqual(subjectParts("fix(graph)!: Keep lanes straight"), [
    { text: "fix(graph)!:", prefix: true },
    { text: " Keep lanes straight" },
  ]);
});

test("leaves a subject that isn't a conventional commit alone", () => {
  assert.deepEqual(subjectParts("Merge branch 'main'"), [{ text: "Merge branch 'main'" }]);
  assert.deepEqual(subjectParts("Note: this has a space"), [{ text: "Note: this has a space" }]);
  assert.deepEqual(subjectParts("http://example.com"), [{ text: "http://example.com" }]);
  assert.deepEqual(subjectParts("feat:no space"), [{ text: "feat:no space" }]);
});

test("finds pull request numbers in brackets", () => {
  assert.deepEqual(subjectParts("feat: Amend the last commit (#37)"), [
    { text: "feat:", prefix: true },
    { text: " Amend the last commit (" },
    { text: "#37", sign: "#", number: 37 },
    { text: ")" },
  ]);
  assert.deepEqual(subjectParts("Revert (#1) and (#22)"), [
    { text: "Revert (" },
    { text: "#1", sign: "#", number: 1 },
    { text: ") and (" },
    { text: "#22", sign: "#", number: 22 },
    { text: ")" },
  ]);
  // Only in brackets, as GitHub writes them
  assert.deepEqual(subjectParts("Fix #12"), [{ text: "Fix #12" }]);
});

test("finds GitLab's merge request numbers in brackets", () => {
  assert.deepEqual(subjectParts("Add the graph (!45)"), [
    { text: "Add the graph (" },
    { text: "!45", sign: "!", number: 45 },
    { text: ")" },
  ]);
  assert.deepEqual(subjectParts("Add the graph (team/tools/graft!45)"), [
    { text: "Add the graph (" },
    { text: "team/tools/graft!45", sign: "!", number: 45, project: "team/tools/graft" },
    { text: ")" },
  ]);
  assert.deepEqual(subjectParts("Wow (!) and (team!4) and (docs/a.md#4)"), [
    { text: "Wow (!) and (team!4) and (docs/a.md#4)" },
  ]);
});

test("turns emoji shortcodes into emoji, as gitmoji subjects use", () => {
  assert.deepEqual(subjectParts(":sparkles: Add dark mode (#7)"), [
    { text: "✨ Add dark mode (" },
    { text: "#7", sign: "#", number: 7 },
    { text: ")" },
  ]);
  assert.deepEqual(subjectParts("fix: :bug: Stop the crash"), [
    { text: "fix:", prefix: true },
    { text: " 🐛 Stop the crash" },
  ]);
});
