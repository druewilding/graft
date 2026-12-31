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
      // Tags come first, wherever git puts them
      { type: "tag", name: "v1.0.0" },
      // A local branch that happens to have a slash, which only the full name can tell apart
      { type: "branch", name: "origin/odd" },
      { type: "stash", name: "stash" },
      // The current branch comes last, with its remote one just before it
      { type: "remote", name: "origin/main" },
      { type: "branch", name: "main", current: true },
    ]
  );
  assert.deepEqual(parseRefs("HEAD"), [{ type: "head", name: "HEAD" }]);
  // A remote branch sits just before its local one, wherever git puts it
  assert.deepEqual(
    parseRefs(
      "HEAD -> refs/heads/feature, refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/old, refs/remotes/fork/main"
    ),
    [
      { type: "remote", name: "origin/main" },
      { type: "remote", name: "fork/main" },
      { type: "branch", name: "main" },
      { type: "remote", name: "origin/old" },
      { type: "branch", name: "feature", current: true },
    ]
  );
  assert.deepEqual(parseRefs(""), []);
});

test("lists a remote's tag only where yours isn't", () => {
  const remotes = ["origin", "fork", "team", "team/backup"];
  assert.deepEqual(
    parseRefs("tag: refs/tags/v1, refs/graft/tags/origin/v1, tag: refs/graft/tags/team/backup/v1", remotes),
    [{ type: "tag", name: "v1", remotes: ["origin", "team/backup"] }]
  );
  assert.deepEqual(parseRefs("refs/graft/tags/team/backup/v1, tag: refs/tags/v1.0.0, refs/heads/v1", remotes), [
    { type: "remote-tag", name: "team/backup/v1", remote: "team/backup", tag: "v1" },
    { type: "tag", name: "v1.0.0" },
    { type: "branch", name: "v1" },
  ]);
});

test("folds a stash into one row just above the commit it was made on", () => {
  const [stash, index, untracked, newer, base, old] = ["1", "2", "3", "4", "5", "6"].map((c) => c.repeat(64));
  const row = (hash, parents, refs, subject) =>
    record([hash, hash.slice(0, 7), parents, refs, "Drue", "drue@example.com", "1765700000", subject]);
  const output = [
    row(stash, `${base} ${index} ${untracked}`, "refs/stash", "On twig: Graft: your changes"),
    row(untracked, "", "", "untracked files on twig: 5555555 Grow"),
    row(index, base, "", "index on twig: 5555555 Grow"),
    row(newer, base, "HEAD -> refs/heads/main", "Newer"),
    row(base, old, "refs/heads/twig", "Grow"),
    row(old, "", "", "Start"),
  ].join("\0");
  const commits = parseLog(output);
  assert.deepEqual(
    commits.map((c) => c.hash),
    [newer, stash, base, old]
  );
  const folded = commits[1];
  assert.deepEqual(folded.parents, [base]);
  assert.equal(folded.subject, "Graft: your changes");
  assert.deepEqual(folded.refs, [{ type: "stash", name: "stash@{0}" }]);
  assert.equal(folded.stash, true);
});
