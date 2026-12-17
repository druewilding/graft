import assert from "node:assert/strict";
import { test } from "node:test";

import { layoutGraph } from "../src/graph/layout.js";

function commit(hash, ...parents) {
  return { hash, parents };
}

const lanes = (lines) => lines.map((line) => line.lane);

test("a straight line of commits stays in one lane", () => {
  const { rows, lanes: width } = layoutGraph([commit("c", "b"), commit("b", "a"), commit("a")]);
  assert.equal(width, 1);
  assert.deepEqual(
    rows.map((row) => row.column),
    [0, 0, 0]
  );
  // The tip has nothing above it, and the root nothing below
  assert.deepEqual(rows[0].incoming, []);
  assert.deepEqual(lanes(rows[0].outgoing), [0]);
  assert.deepEqual(lanes(rows[2].incoming), [0]);
  assert.deepEqual(rows[2].outgoing, []);
});

test("a merge opens a lane for the branch, which joins back where it started", () => {
  //   m      merge of b2 into a2
  //   | \
  //   a2 b2
  //   |  |
  //   |  b1
  //   | /
  //   a1
  const { rows, lanes: width } = layoutGraph([
    commit("m", "a2", "b2"),
    commit("a2", "a1"),
    commit("b2", "b1"),
    commit("b1", "a1"),
    commit("a1"),
  ]);
  assert.equal(width, 2);
  const [m, a2, b2, b1, a1] = rows;
  assert.deepEqual(lanes(m.outgoing), [0, 1]);
  assert.equal(a2.column, 0);
  assert.deepEqual(lanes(a2.passing), [1]);
  assert.equal(b2.column, 1);
  assert.deepEqual(lanes(b2.passing), [0]);
  // The branch keeps its lane down to a1, where the two meet
  assert.equal(b1.column, 1);
  assert.deepEqual(lanes(b1.outgoing), [1]);
  assert.equal(a1.column, 0);
  assert.deepEqual(lanes(a1.incoming), [0, 1]);
  // The branch keeps its own colour all the way down
  assert.notEqual(b2.color, a2.color);
  assert.equal(b1.color, b2.color);
});

test("two branch tips from the same commit take a lane each, and meet at it", () => {
  const { rows } = layoutGraph([commit("x", "base"), commit("y", "base"), commit("base")]);
  const [x, y, base] = rows;
  assert.equal(x.column, 0);
  assert.equal(y.column, 1);
  assert.deepEqual(lanes(y.passing), [0]);
  assert.equal(base.column, 0);
  assert.deepEqual(lanes(base.incoming), [0, 1]);
});

test("a lane that ends is used again by the next new branch", () => {
  const { rows, lanes: width } = layoutGraph([
    commit("x", "base"),
    commit("y", "base"),
    commit("base", "root"),
    commit("z", "root"),
    commit("root"),
  ]);
  assert.equal(rows[3].column, 1);
  assert.equal(width, 2);
});

test("no commits, no lanes", () => {
  assert.deepEqual(layoutGraph([]), { rows: [], lanes: 0 });
});

test("draws a row's lines and its commit", async () => {
  const { drawRow } = await import("../src/graph/draw.js");
  const { rows } = layoutGraph([commit("m", "a", "b"), commit("a", "base"), commit("b", "base"), commit("base")]);
  const svg = drawRow(rows[0], 2, { merge: true, current: true });
  assert.match(svg, /class="graft-node graft-lane-0 graft-node--merge graft-node--current"/);
  // Down its own lane, and a curve out to the merged branch's lane
  assert.match(svg, /<path class="graft-lane-0" d="M8 14V28"\/>/);
  assert.match(svg, /<path class="graft-lane-1" d="M8 14C8 28 24 14 24 28"\/>/);
});

test("each row is only as wide as the lanes it reaches", () => {
  //   m      merge of b into a2
  //   | \
  //   a2 |
  //   |  b
  //   | /
  //   a1
  //   |
  //   a0
  const { rows, lanes: width } = layoutGraph([
    commit("m", "a2", "b"),
    commit("a2", "a1"),
    commit("b", "a1"),
    commit("a1", "a0"),
    commit("a0"),
  ]);
  assert.equal(width, 2);
  assert.deepEqual(
    rows.map((row) => row.width),
    [2, 2, 2, 2, 1]
  );
});

test("the first lane's colour, the theme's own, is never used again", () => {
  // Ten branches side by side, each one commit off the root
  const root = { hash: "r", parents: [] };
  const tips = Array.from({ length: 10 }, (_, i) => ({ hash: `t${i}`, parents: ["r"] }));
  const { rows } = layoutGraph([...tips, root]);
  const colours = rows.slice(0, 10).map((row) => row.color);
  assert.equal(colours[0], 0);
  assert.ok(colours.slice(1).every((colour) => colour >= 1 && colour <= 7));
  assert.deepEqual(colours.slice(1, 8), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(colours[8], 1);
});
