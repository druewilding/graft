import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { parseDiff } from "../src/git/diff.js";
import { hunks, makePatch } from "../src/git/patch.js";

// Each test gets a repository of its own, where git applies the patches as
// Graft would
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "graft-patch-"));
  const git = (args, input) =>
    execFileSync("git", ["-C", dir, ...args], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  git(["init", "--quiet"]);
  git(["config", "user.name", "Test"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "commit.gpgsign", "false"]);
  const write = (name, lines) => writeFileSync(join(dir, name), lines.map((line) => `${line}\n`).join(""));
  const commit = (name, lines) => {
    write(name, lines);
    git(["add", name]);
    git(["commit", "--quiet", "-m", "Add"]);
  };
  const staged = (name) => git(["show", `:${name}`]);
  const done = () => rmSync(dir, { recursive: true, force: true });
  return { dir, git, write, commit, staged, done };
}

// The places of the lines with this text that were added or deleted
function changed(output, type, ...texts) {
  const { lines } = parseDiff(output);
  return texts.map((text) => lines.findIndex((line) => line.type === type && line.text === text));
}

const apply = (r, patch, reverse) => r.git(["apply", "--cached", ...(reverse ? ["--reverse"] : []), "-"], patch);

test("finds each hunk's changed lines", () => {
  const { lines } = parseDiff("@@ -1,2 +1,2 @@\n a\n-b\n+c\n@@ -9 +9 @@\n-x\n+y\n");
  assert.deepEqual(hunks(lines), [
    { header: 0, changes: [2, 3] },
    { header: 4, changes: [5, 6] },
  ]);
});

test("nothing chosen makes no patch", () => {
  assert.equal(makePatch("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n", []), null);
});

test("stages some lines, leaving the rest unstaged", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("a.txt", ["one", "two", "three", "four"]);
  r.write("a.txt", ["one", "2", "three", "4", "five"]);
  const diff = r.git(["diff", "--", "a.txt"]);
  apply(r, makePatch(diff, [...changed(diff, "delete", "two"), ...changed(diff, "add", "2", "five")]));
  assert.equal(r.staged("a.txt"), "one\n2\nthree\nfour\nfive\n");
});

test("stages a later hunk on its own", (t) => {
  const r = repo();
  t.after(r.done);
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  r.commit("a.txt", lines);
  r.write("a.txt", ["new start", ...lines.slice(0, 25), "line 26 changed", ...lines.slice(26)]);
  const diff = r.git(["diff", "--", "a.txt"]);
  apply(r, makePatch(diff, [...changed(diff, "delete", "line 26"), ...changed(diff, "add", "line 26 changed")]));
  assert.equal(r.staged("a.txt"), [...lines.slice(0, 25), "line 26 changed", ...lines.slice(26), ""].join("\n"));
});

test("unstages some lines, leaving the rest staged", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("a.txt", ["one", "two", "three"]);
  r.write("a.txt", ["one", "2", "three", "four"]);
  r.git(["add", "a.txt"]);
  const diff = r.git(["diff", "--cached", "--", "a.txt"]);
  apply(r, makePatch(diff, changed(diff, "add", "four"), { reverse: true }), true);
  assert.equal(r.staged("a.txt"), "one\n2\nthree\n");
});

test("stages part of a new file", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("keep.txt", ["x"]);
  r.write("new.txt", ["a", "b", "c"]);
  // As Graft shows a file git doesn't know about yet
  let output;
  try {
    r.git(["diff", "--no-index", "--", "/dev/null", "new.txt"]);
  } catch (error) {
    output = error.stdout; // Exits with 1 when the files differ
  }
  apply(r, makePatch(output, changed(output, "add", "a", "c")));
  assert.equal(r.staged("new.txt"), "a\nc\n");
});

test("unstages part of a new file, which stays a new file", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("keep.txt", ["x"]);
  r.write("new.txt", ["a", "b", "c"]);
  r.git(["add", "new.txt"]);
  const diff = r.git(["diff", "--cached", "--", "new.txt"]);
  apply(r, makePatch(diff, changed(diff, "add", "b"), { reverse: true }), true);
  assert.equal(r.staged("new.txt"), "a\nc\n");
});

test("stages part of a deleted file", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("old.txt", ["a", "b", "c"]);
  unlinkSync(join(r.dir, "old.txt"));
  const diff = r.git(["diff", "--", "old.txt"]);
  apply(r, makePatch(diff, changed(diff, "delete", "a")));
  assert.equal(r.staged("old.txt"), "b\nc\n");
});

test("stages the end of a file that had no newline", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("a.txt", ["one"]);
  writeFileSync(join(r.dir, "a.txt"), "one\ntwo");
  const diff = r.git(["diff", "--", "a.txt"]);
  apply(r, makePatch(diff, changed(diff, "add", "two")));
  assert.equal(r.staged("a.txt"), "one\ntwo");
});

test("won't leave out a last line with no newline when lines come after it", (t) => {
  const r = repo();
  t.after(r.done);
  writeFileSync(join(r.dir, "a.txt"), "a");
  r.git(["add", "a.txt"]);
  r.git(["commit", "--quiet", "-m", "Add"]);
  r.write("a.txt", ["a", "b"]);
  const diff = r.git(["diff", "--", "a.txt"]);
  // Choosing only +b would stage "ab", which is neither side
  assert.throws(() => makePatch(diff, changed(diff, "add", "b")), /no newline/);
  apply(r, makePatch(diff, [...changed(diff, "delete", "a"), ...changed(diff, "add", "a", "b")]));
  assert.equal(r.staged("a.txt"), "a\nb\n");
});

// Discarding takes the patch backwards off the working tree
const discard = (r, patch) => r.git(["apply", "--reverse", "-"], patch);
const working = (r, name) => readFileSync(join(r.dir, name), "utf8");

test("discards some lines, keeping the rest", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("a.txt", ["one", "two", "three"]);
  r.write("a.txt", ["one", "2", "three", "four"]);
  const diff = r.git(["diff", "--", "a.txt"]);
  discard(r, makePatch(diff, changed(diff, "add", "four"), { reverse: true }));
  assert.equal(working(r, "a.txt"), "one\n2\nthree\n");
});

test("discarding puts lines back as they're staged", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("a.txt", ["one", "two"]);
  r.write("a.txt", ["one", "staged"]);
  r.git(["add", "a.txt"]);
  r.write("a.txt", ["one", "unstaged"]);
  const diff = r.git(["diff", "--", "a.txt"]);
  discard(
    r,
    makePatch(diff, [...changed(diff, "delete", "staged"), ...changed(diff, "add", "unstaged")], { reverse: true })
  );
  assert.equal(working(r, "a.txt"), "one\nstaged\n");
  assert.equal(r.staged("a.txt"), "one\nstaged\n");
});

test("discards part of a new file, or all of it, which deletes it", (t) => {
  const r = repo();
  t.after(r.done);
  r.commit("keep.txt", ["x"]);
  r.write("new.txt", ["a", "b", "c"]);
  const untracked = () => {
    try {
      r.git(["diff", "--no-index", "--", "/dev/null", "new.txt"]);
    } catch (error) {
      return error.stdout;
    }
  };
  let diff = untracked();
  discard(r, makePatch(diff, changed(diff, "add", "b"), { reverse: true }));
  assert.equal(working(r, "new.txt"), "a\nc\n");
  diff = untracked();
  discard(r, makePatch(diff, changed(diff, "add", "a", "c"), { reverse: true }));
  assert.equal(existsSync(join(r.dir, "new.txt")), false);
});
