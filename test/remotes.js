import assert from "node:assert/strict";
import { test } from "node:test";

import {
  defaultRemote,
  forgeOf,
  newRequestUrl,
  parseRemotes,
  parseUpstream,
  referenceLink,
  webPage,
} from "../src/git/remotes.js";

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

test("finds a remote's page on the web, however git reaches it", () => {
  for (const url of [
    "git@github.com:druewilding/graft.git",
    "git@github.com:druewilding/graft",
    "https://github.com/druewilding/graft.git",
    "https://github.com/druewilding/graft",
    "https://github.com/druewilding/graft/",
    "https://someone@github.com/druewilding/graft.git",
    "ssh://git@github.com/druewilding/graft.git",
    "ssh://git@GitHub.com:22/druewilding/graft.git",
  ]) {
    assert.equal(webPage(url), "https://github.com/druewilding/graft", url);
  }
  // GitLab's groups can have groups in them, and a server can have its own port
  assert.equal(webPage("git@gitlab.work.dk:team/tools/graft.git"), "https://gitlab.work.dk/team/tools/graft");
  assert.equal(webPage("ssh://git@gitlab.work.dk:2222/team/graft.git"), "https://gitlab.work.dk/team/graft");
  assert.equal(webPage("http://gitlab.local:8080/team/graft.git"), "http://gitlab.local:8080/team/graft");
  // Folders have no page
  for (const folder of [
    "/srv/git/graft.git",
    "C:\\repos\\graft",
    "C:/repos/graft",
    "../graft",
    "file:///srv/graft.git",
  ]) {
    assert.equal(webPage(folder), null, folder);
  }
  assert.equal(webPage("git@github.com:graft.git"), null);
});

test("tells GitHub and GitLab apart", () => {
  assert.equal(forgeOf("git@github.com:me/repo.git").kind, "github");
  assert.equal(forgeOf("git@gitlab.com:me/repo.git").kind, "gitlab");
  assert.equal(forgeOf("https://gitlab.work.dk/me/repo.git").kind, "gitlab");
  assert.equal(forgeOf("git@my-gitlab.example.org:me/repo.git").kind, "gitlab");
  assert.equal(forgeOf("git@git.work.dk:me/repo.git"), null);
  assert.equal(forgeOf("git@notgitlabby.dk:me/repo.git"), null);
  assert.equal(forgeOf("/srv/git/repo.git", "gitlab"), null);
  // git's config can say so, for a server named something else
  assert.deepEqual(forgeOf("git@git.work.dk:team/repo.git", "GitLab\n"), {
    kind: "gitlab",
    name: "GitLab",
    request: "merge request",
    page: "https://git.work.dk/team/repo",
  });
  assert.equal(forgeOf("git@git.work.dk:team/repo.git", "bitbucket"), null);
});

test("finds the page for a new pull request on GitHub", () => {
  const github = forgeOf("git@github.com:druewilding/graft.git");
  assert.equal(newRequestUrl(github, "feat/graph"), "https://github.com/druewilding/graft/pull/new/feat/graph");
  assert.equal(newRequestUrl(github, "a#b"), "https://github.com/druewilding/graft/pull/new/a%23b");
});

test("finds the page for a new merge request on GitLab", () => {
  const gitlab = forgeOf("git@gitlab.work.dk:team/tools/graft.git");
  assert.equal(
    newRequestUrl(gitlab, "feat/graph"),
    "https://gitlab.work.dk/team/tools/graft/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fgraph"
  );
});

test("links references as each site means them", () => {
  const github = forgeOf("git@github.com:me/graft.git");
  assert.deepEqual(referenceLink(github, { sign: "#", number: 12 }), {
    url: "https://github.com/me/graft/pull/12",
    title: "Open #12 on GitHub",
  });
  assert.deepEqual(referenceLink(github, { sign: "#", number: 3, project: "you/lantern" }), {
    url: "https://github.com/you/lantern/pull/3",
    title: "Open you/lantern#3 on GitHub",
  });
  assert.equal(referenceLink(github, { sign: "!", number: 12 }), null);

  const gitlab = forgeOf("https://gitlab.work.dk/team/graft.git");
  assert.deepEqual(referenceLink(gitlab, { sign: "#", number: 12 }), {
    url: "https://gitlab.work.dk/team/graft/-/issues/12",
    title: "Open issue #12 on GitLab",
  });
  assert.deepEqual(referenceLink(gitlab, { sign: "!", number: 7, project: "team/tools/lantern" }), {
    url: "https://gitlab.work.dk/team/tools/lantern/-/merge_requests/7",
    title: "Open merge request team/tools/lantern!7 on GitLab",
  });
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
