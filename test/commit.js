import assert from "node:assert/strict";
import { test } from "node:test";

import { parseCommitInfo, parseNameStatus } from "../src/git/commit.js";
import { imageType } from "../src/git/images.js";

test("reads a commit's details, keeping its whole message", () => {
  const hash = "a".repeat(64);
  const parent = "b".repeat(64);
  const output = [
    hash,
    parent,
    "Drue",
    "drue@example.com",
    "1765700000",
    "Bot",
    "bot@example.com",
    "1765700100",
    "Subject\n\nA body\nover two lines\n\n",
  ].join("\x1f");
  const info = parseCommitInfo(output);
  assert.equal(info.hash, hash);
  assert.deepEqual(info.parents, [parent]);
  assert.equal(info.author, "Drue");
  assert.equal(info.committer, "Bot");
  assert.deepEqual(info.authorDate, new Date(1765700000 * 1000));
  assert.equal(info.message, "Subject\n\nA body\nover two lines");
});

test("reads a commit's files, with the old path of a rename", () => {
  assert.deepEqual(parseNameStatus("M\0a.txt\0R100\0b.txt\0c d.txt\0A\0new.png\0D\0gone\0"), [
    { status: "M", path: "a.txt" },
    { status: "R", oldPath: "b.txt", path: "c d.txt" },
    { status: "A", path: "new.png" },
    { status: "D", path: "gone" },
  ]);
  assert.deepEqual(parseNameStatus(""), []);
});

test("knows which files are pictures", () => {
  assert.equal(imageType("icons/Logo.PNG"), "image/png");
  assert.equal(imageType("a.svg"), "image/svg+xml");
  assert.equal(imageType("README.md"), null);
  assert.equal(imageType("png"), null);
});
