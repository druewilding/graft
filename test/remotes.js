import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultRemote, githubRepo, parseRemotes, parseUpstream, pullRequestUrl } from "../src/git/remotes.js";

test("reads each remote once, with its push address", () => {
  const output = [
    "origin\tgit@github.com:druewilding/graft.git (fetch)",
    "origin\tgit@github.com:druewilding/graft.git (push)",
    "mirror\thttps://example.com/fetch.git (fetch)",
    "mirror\thttps://example.com/push.git (push)",
    "",
  ].join("\n");
  assert.deepEqual(parseRemotes(output), [
    { name: "origin", url: "git@github.com:druewilding/graft.git" },
    { name: "mirror", url: "https://example.com/push.git" },
  ]);
});

test("pushes a new branch to origin, or to the only remote", () => {
  assert.equal(defaultRemote([{ name: "upstream" }, { name: "origin" }]).name, "origin");
  assert.equal(defaultRemote([{ name: "mine" }]).name, "mine");
  assert.equal(defaultRemote([{ name: "a" }, { name: "b" }]), null);
  assert.equal(defaultRemote([]), null);
});

test("finds the page for a new pull request, whichever way GitHub is addressed", () => {
  const page = "https://github.com/druewilding/graft/pull/new/feat/graph";
  for (const url of [
    "git@github.com:druewilding/graft.git",
    "git@github.com:druewilding/graft",
    "https://github.com/druewilding/graft.git",
    "https://github.com/druewilding/graft",
    "https://someone@github.com/druewilding/graft.git",
    "ssh://git@github.com/druewilding/graft.git",
  ]) {
    assert.equal(pullRequestUrl(url, "feat/graph"), page, url);
  }
  assert.equal(pullRequestUrl("git@github.com:me/repo.git", "a#b"), "https://github.com/me/repo/pull/new/a%23b");
  assert.equal(pullRequestUrl("git@gitlab.com:me/repo.git", "main"), null);
});

test("reads the remote branch a local one tracks", () => {
  assert.deepEqual(parseUpstream("origin\x1frefs/heads/feature/x\n"), {
    remote: "origin",
    branch: "feature/x",
    name: "origin/feature/x",
  });
  assert.equal(parseUpstream("\x1f\n"), null);
  assert.equal(parseUpstream(""), null);
  // Tracking another local branch isn't a remote one to delete
  assert.equal(parseUpstream(".\x1frefs/heads/main\n"), null);
});

test("finds a repository's page on GitHub", () => {
  assert.equal(githubRepo("git@github.com:druewilding/graft.git"), "https://github.com/druewilding/graft");
  assert.equal(githubRepo("https://github.com/druewilding/graft"), "https://github.com/druewilding/graft");
  assert.equal(githubRepo("git@gitlab.com:me/repo.git"), null);
});
