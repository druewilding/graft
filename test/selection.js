import assert from "node:assert/strict";
import { test } from "node:test";

import { afterRemoving, all, click, EMPTY, move, prune, single } from "../src/selection.js";

const list = ["a", "b", "c", "d", "e"];

test("a click selects one, shift-click a range, and ⌘-click adds or removes one", () => {
  let selection = click(EMPTY, list, "b");
  assert.deepEqual(selection, single("b"));
  selection = click(selection, list, "d", { shift: true });
  assert.deepEqual(selection, { paths: ["b", "c", "d"], anchor: "b", cursor: "d" });
  // Shift-clicking again ranges from the same anchor
  selection = click(selection, list, "a", { shift: true });
  assert.deepEqual(selection.paths, ["a", "b"]);
  selection = click(selection, list, "e", { toggle: true });
  assert.deepEqual(selection.paths, ["a", "b", "e"]);
  selection = click(selection, list, "a", { toggle: true });
  assert.deepEqual(selection.paths, ["b", "e"]);
});

test("arrow keys move, and stretch the selection with shift", () => {
  let selection = single("b");
  selection = move(selection, list, 1);
  assert.deepEqual(selection, single("c"));
  selection = move(selection, list, 1, { shift: true });
  selection = move(selection, list, 1, { shift: true });
  assert.deepEqual(selection, { paths: ["c", "d", "e"], anchor: "c", cursor: "e" });
  // Back up past the anchor
  selection = move(move(move(selection, list, -1, { shift: true }), list, -1, { shift: true }), list, -1, {
    shift: true,
  });
  assert.deepEqual(selection.paths, ["b", "c"]);
});

test("moving off either end says so, so the other list can take over", () => {
  assert.equal(move(single("e"), list, 1), null);
  assert.equal(move(single("a"), list, -1), null);
  assert.equal(move(EMPTY, [], 1), null);
  // With nothing selected yet, it starts at the near end
  assert.deepEqual(move(EMPTY, list, 1), single("a"));
  assert.deepEqual(move(EMPTY, list, -1), single("e"));
});

test("selects everything", () => {
  assert.deepEqual(all(list).paths, list);
  assert.deepEqual(all([]), EMPTY);
});

test("after staging, the next file along is selected", () => {
  assert.deepEqual(afterRemoving(list, ["b", "c"], ["a", "d", "e"]), single("d"));
  // At the end of the list, it's the one before
  assert.deepEqual(afterRemoving(list, ["e"], ["a", "b", "c", "d"]), single("d"));
  assert.deepEqual(afterRemoving(list, list, []), EMPTY);
});

test("forgets what's no longer in the list", () => {
  assert.deepEqual(prune({ paths: ["b", "c"], anchor: "b", cursor: "c" }, ["a", "c"]), {
    paths: ["c"],
    anchor: "c",
    cursor: "c",
  });
  assert.deepEqual(prune(single("x"), list), EMPTY);
});
