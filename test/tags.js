import assert from "node:assert/strict";
import { test } from "node:test";

import { movedTagsText, moveTo, parseTagRefs, tagsToMove } from "../src/git/tags.js";

// Tags from { "v1": "a", "origin/v1": "b" }, where a letter is a commit
function tags(refs, remotes = ["origin"]) {
  const lines = Object.entries(refs).map(([name, hash]) => {
    const theirs = remotes.some((remote) => name.startsWith(`${remote}/`));
    return `${theirs ? "refs/graft/tags/" : "refs/tags/"}${name}\x1f${hash}\x1f\n`;
  });
  return parseTagRefs(lines.join(""), remotes);
}

const move = (before, after, { all = true, remotes } = {}) =>
  tagsToMove(tags(before, remotes), tags(after, remotes), { all });

test("reads your tags and each remote's", () => {
  const { local, remote } = parseTagRefs(
    [
      "refs/graft/tags/team/backup/v1\x1fa\x1f",
      "refs/graft/tags/team/x/v1\x1fb\x1f",
      "refs/graft/tags/gone/v1\x1fb\x1f",
      "refs/tags/v1\x1fc\x1fd",
      "",
    ].join("\n"),
    ["team", "team/backup"]
  );
  assert.deepEqual([...local], [["v1", { object: "c", commit: "d" }]]);
  assert.deepEqual([...remote.get("team")], [["x/v1", { object: "b", commit: "b" }]]);
  assert.deepEqual([...remote.get("team/backup")], [["v1", { object: "a", commit: "a" }]]);
});

test("a tag where the remote had it moves along with the remote's", () => {
  assert.deepEqual(move({ v1: "a", "origin/v1": "a" }, { v1: "a", "origin/v1": "b" }, { all: false }), [
    { name: "v1", from: "a", to: "b", forward: false },
  ]);
});

test("a tag not seen on the remote before may only move forwards, after fetching every remote", () => {
  const after = { v1: "a", "origin/v1": "b" };
  assert.deepEqual(move({ v1: "a" }, after), [{ name: "v1", from: "a", to: "b", forward: true }]);
  assert.deepEqual(move({ v1: "a" }, after, { all: false }), []);
});

test("a tag stays if you moved it, or the remote hasn't got it, or it's the same there", () => {
  assert.deepEqual(move({ v1: "x", "origin/v1": "a" }, { v1: "x", "origin/v1": "b" }), []);
  assert.deepEqual(move({ v1: "x", "origin/v1": "a" }, { v1: "x", "origin/v1": "a" }), []);
  assert.deepEqual(move({ v1: "a", "origin/v1": "a" }, { v1: "a" }), []);
  assert.deepEqual(move({ v1: "a" }, { v1: "a", "origin/v1": "a" }), []);
});

test("a tag stays if a remote still has it there, or remotes disagree", () => {
  const remotes = ["origin", "fork"];
  assert.deepEqual(move({ v1: "a" }, { v1: "a", "origin/v1": "a", "fork/v1": "b" }, { remotes }), []);
  assert.deepEqual(move({ v1: "a" }, { v1: "a", "origin/v1": "b", "fork/v1": "c" }, { remotes }), []);
});

test("moves your tag to a remote's when asked", () => {
  const refs = tags({ v1: "a", "origin/v1": "b", "origin/v2": "b" });
  assert.deepEqual(moveTo(refs, "origin/v1"), { name: "v1", from: "a", to: "b", forward: false });
  assert.equal(moveTo(refs, "origin/v2"), null);
});

test("says which tags moved", () => {
  assert.equal(movedTagsText([]), "");
  assert.equal(movedTagsText(["v1"]), ", and updated the tag v1");
  assert.equal(movedTagsText(["v1", "v2", "v3"]), ", and updated the tags v1, v2 and v3");
  assert.equal(movedTagsText(["a", "b", "c", "d"]), ", and updated 4 tags");
});
