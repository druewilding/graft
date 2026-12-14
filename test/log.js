import assert from "node:assert/strict";
import { test } from "node:test";

import { parseLog, parseRefs } from "../src/git/log.js";

const sha256 = "a".repeat(64);
const parent1 = "b".repeat(64);
const parent2 = "c".repeat(64);

function record(fields) {
  return fields.join("\x1f");
}

test("reads SHA-256 commits, with their parents, refs and date", () => {
  const output = [
    record([
      sha256,
      "aaaaaaa",
      `${parent1} ${parent2}`,
      "HEAD -> refs/heads/main",
      "Drue",
      "drue@example.com",
      "1765700000",
      "Merge the twig",
    ]),
    record([parent1, "bbbbbbb", "", "", "Drue", "drue@example.com", "1765600000", "First, with a \x1f-free subject"]),
  ].join("\0");
  const [merge, first] = parseLog(output);
  assert.equal(merge.hash, sha256);
  assert.equal(merge.hash.length, 64);
  assert.equal(merge.shortHash, "aaaaaaa");
  assert.deepEqual(merge.parents, [parent1, parent2]);
  assert.deepEqual(merge.refs, [{ type: "branch", name: "main", current: true }]);
  assert.equal(merge.subject, "Merge the twig");
  assert.deepEqual(merge.date, new Date(1765700000 * 1000));
  // The root commit has no parents
  assert.deepEqual(first.parents, []);
});

test("reads SHA-1 commits too", () => {
  const sha1 = "d".repeat(40);
  const [commit] = parseLog(
    record([sha1, "ddddddd", "", "", "Drue", "drue@example.com", "1765700000", "Hello"]) + "\0"
  );
  assert.equal(commit.hash, sha1);
});

test("an empty repository has no commits", () => {
  assert.deepEqual(parseLog(""), []);
});

test("sorts refs into branches, remote branches, tags and a detached HEAD", () => {
  assert.deepEqual(
    parseRefs(
      "HEAD -> refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/HEAD, tag: refs/tags/v1.0.0, refs/heads/origin/odd, refs/stash"
    ),
    [
      { type: "remote", name: "origin/main" },
      { type: "branch", name: "main", current: true },
      { type: "tag", name: "v1.0.0" },
      // A local branch that happens to have a slash, which only the full name can tell apart
      { type: "branch", name: "origin/odd" },
      { type: "stash", name: "stash" },
    ]
  );
  assert.deepEqual(parseRefs("HEAD"), [{ type: "head", name: "HEAD" }]);
  // A remote branch sits just before its local one, wherever git puts it
  assert.deepEqual(
    parseRefs(
      "HEAD -> refs/heads/feature, refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/old, refs/remotes/fork/main"
    ),
    [
      { type: "branch", name: "feature", current: true },
      { type: "remote", name: "origin/main" },
      { type: "remote", name: "fork/main" },
      { type: "branch", name: "main" },
      { type: "remote", name: "origin/old" },
    ]
  );
  assert.deepEqual(parseRefs(""), []);
});
