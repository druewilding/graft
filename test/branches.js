import assert from "node:assert/strict";
import { test } from "node:test";

import { parseBranches } from "../src/git/branches.js";

test("reads the local branches, and each remote's, leaving out a remote's HEAD", () => {
  const output = [
    "refs/heads/main",
    "refs/heads/feature/amend",
    "refs/remotes/origin/HEAD",
    "refs/remotes/origin/main",
    "refs/remotes/origin/feature/amend",
    "refs/remotes/team/backup/main",
    "refs/remotes/team/main",
    "",
  ].join("\n");
  assert.deepEqual(parseBranches(output, ["origin", "team", "team/backup", "empty"]), {
    local: ["main", "feature/amend"],
    remote: {
      origin: ["main", "feature/amend"],
      team: ["main"],
      "team/backup": ["main"],
      empty: [],
    },
  });
});

test("a repository with no branches yet", () => {
  assert.deepEqual(parseBranches("", ["origin"]), { local: [], remote: { origin: [] } });
});
