import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatAgreed,
  movedTagsText,
  moveTo,
  parseAgreed,
  parseTagRefs,
  splitRemoteTag,
  tagsToMove,
  updateAgreed,
} from "../src/git/tags.js";

const REMOTES = ["origin", "fork"];

// Tags from { "v1": "a", "origin/v1": "b" }, where a letter is a commit, or
// "t>a" is an annotated tag t on it
function tags(refs) {
  const lines = Object.entries(refs).map(([name, at]) => {
    const [object, commit = ""] = at.split(">");
    return `${splitRemoteTag(name, REMOTES) ? "refs/graft/tags/" : "refs/tags/"}${name}\x1f${object}\x1f${commit}\n`;
  });
  return parseTagRefs(lines.join(""), REMOTES);
}

// Which tags move, when they were once as in `before`, if ever
const move = (before, after, { all = true } = {}) =>
  tagsToMove(tags(after), updateAgreed(new Map(), tags(before)), { all });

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

test("a tag that was the same as the remote's moves along with it", () => {
  assert.deepEqual(move({ v1: "a", "origin/v1": "a" }, { v1: "a", "origin/v1": "b" }, { all: false }), [
    { name: "v1", from: "a", to: "b", forward: false },
  ]);
});

test("an annotated tag and a plain one on the same commit are the same", () => {
  assert.deepEqual(move({ v1: "a", "origin/v1": "t>a" }, { v1: "a", "origin/v1": "u>b" }), [
    { name: "v1", from: "a", to: "u", forward: false },
  ]);
  assert.deepEqual(move({}, { v1: "a", "origin/v1": "t>a" }), []);
});

test("a tag that was never the same may only move forwards, after fetching every remote", () => {
  const after = { v1: "a", "origin/v1": "b" };
  assert.deepEqual(move({}, after), [{ name: "v1", from: "a", to: "b", forward: true }]);
  assert.deepEqual(move({}, after, { all: false }), []);
  // Having seen it there before, without moving, makes no difference
  assert.deepEqual(move(after, after), [{ name: "v1", from: "a", to: "b", forward: true }]);
});

test("a tag stays if you moved it, or the remote hasn't got it, or it's the same there", () => {
  const same = { v1: "a", "origin/v1": "a" };
  assert.deepEqual(move(same, { v1: "x", "origin/v1": "b" }), []);
  assert.deepEqual(move(same, { v1: "x", "origin/v1": "a" }), []);
  assert.deepEqual(move(same, { v1: "x", "origin/v1": "b", "fork/v1": "c" }), []);
  assert.deepEqual(move(same, { v1: "a" }), []);
  assert.deepEqual(move({}, same), []);
});

test("a tag stays if a remote still has it there, or remotes disagree", () => {
  assert.deepEqual(move({}, { v1: "a", "origin/v1": "a", "fork/v1": "b" }), []);
  assert.deepEqual(move({}, { v1: "a", "origin/v1": "b", "fork/v1": "c" }), []);
});

test("keeps where the tags were last the same", () => {
  let agreed = updateAgreed(new Map(), tags({ v1: "a", "origin/v1": "t>a", v2: "a", "origin/v2": "b" }));
  assert.deepEqual([...agreed], [["origin\x1fv1", "a"]]);
  // Written down and read back
  agreed = parseAgreed(formatAgreed(agreed));
  assert.deepEqual([...agreed], [["origin\x1fv1", "a"]]);
  assert.deepEqual([...parseAgreed("")], []);
  // Still there once they differ, until the remote's is gone
  assert.deepEqual([...updateAgreed(agreed, tags({ v1: "a", "origin/v1": "b" }))], [["origin\x1fv1", "a"]]);
  assert.deepEqual([...updateAgreed(agreed, tags({ v1: "a" }))], []);
});

test("moves your tag to a remote's when asked", () => {
  const refs = tags({ v1: "a", "origin/v1": "b", "origin/v2": "b" });
  assert.deepEqual(moveTo(refs, { remote: "origin", tag: "v1" }), { name: "v1", from: "a", to: "b", forward: false });
  assert.equal(moveTo(refs, { remote: "origin", tag: "v2" }), null);
  assert.equal(moveTo(refs, { remote: "fork", tag: "v1" }), null);
});

test("says which tags moved, and which couldn't", () => {
  const text = (moved, failed = []) => movedTagsText({ moved, failed });
  assert.equal(text([]), "");
  assert.equal(text(["v1"]), ", and updated the tag v1");
  assert.equal(text(["v1", "v2", "v3"]), ", and updated the tags v1, v2 and v3");
  assert.equal(text(["a", "b", "c", "d"]), ", and updated 4 tags");
  assert.equal(text(["v1"], ["v2"]), ", and updated the tag v1, but couldn't update the tag v2");
});
