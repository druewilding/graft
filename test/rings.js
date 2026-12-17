import assert from "node:assert/strict";
import { test } from "node:test";

import { ringAt, ringEdges, ringsFor, trunk, wedgesFor } from "../src/rings.js";

const A = "a".repeat(64);
const B = "b".repeat(40);

const file = (path, lines) => ({ path, lines });

test("makes a wedge of each top-level folder, and one of the files at the top", () => {
  const wedges = wedgesFor([file("README.md", 10), file("docs/a.md", 30), file("lib/x.js", 30), file("lib/y.js", 30)]);
  assert.deepEqual(
    wedges.map((w) => [w.key, w.label, w.lines]),
    [
      ["docs/", "docs", 30],
      ["lib/", "lib", 60],
      ["*", "Top level", 10],
    ]
  );
  assert.deepEqual(wedges[1].paths, ["lib/x.js", "lib/y.js"]);
});

test("splits a folder that holds most of the lines into its own folders", () => {
  const wedges = wedgesFor([
    file("README.md", 10),
    file("src/main.js", 20),
    file("src/views/a.js", 50),
    file("src/git/b.js", 40),
    file("test/t.js", 20),
  ]);
  assert.deepEqual(
    wedges.map((w) => w.label),
    ["Rest of src", "src/git", "src/views", "test", "Top level"]
  );
});

test("leaves a folder whole when it has nothing to split into", () => {
  const wedges = wedgesFor([file("src/only/a.js", 90), file("README.md", 10)]);
  assert.deepEqual(
    wedges.map((w) => w.label),
    ["src", "Top level"]
  );
});

test("puts the smallest folders together when there are too many", () => {
  const files = Array.from({ length: 15 }, (_, i) => file(`f${String(i).padStart(2, "0")}/a.js`, 100 - i));
  const wedges = wedgesFor(files);
  assert.equal(wedges.length, 12);
  assert.equal(wedges.at(-1).label, "Everything else");
  assert.equal(wedges.at(-1).lines, 89 + 88 + 87 + 86);
  assert.deepEqual(wedges.at(-1).paths, ["f11/a.js", "f12/a.js", "f13/a.js", "f14/a.js"]);
});

test("picks rings short enough to show something, starting where the calendar does", () => {
  const at = (...parts) => new Date(...parts).getTime();
  const days = ringsFor(at(2026, 11, 14, 20, 46), at(2026, 11, 17, 19, 35));
  assert.equal(days.unit, "six hours");
  assert.equal(days.rings[0].start, at(2026, 11, 14, 18));
  assert.equal(days.rings.length, 13);

  const weeks = ringsFor(at(2026, 9, 1), at(2026, 11, 17));
  assert.equal(weeks.unit, "week");
  // 1 October 2026 is a Thursday, so the first week starts on the Monday before
  assert.equal(weeks.rings[0].start, at(2026, 8, 28));

  const years = ringsFor(at(1990, 5, 1), at(2026, 0, 1));
  assert.equal(years.unit, "years");
  assert.equal(years.years, 2);
  assert.equal(years.rings[0].start, at(1990, 0));
  assert.equal(years.rings.length, 19);

  const decade = ringsFor(at(2004, 5, 1), at(2026, 0, 1));
  assert.equal(decade.unit, "year");
  assert.equal(decade.rings.length, 23);

  // One wrong date from long ago can't make hundreds of thin rings
  const epoch = ringsFor(0, at(2026, 0, 1));
  assert.equal(epoch.unit, "years");
  assert.ok(epoch.rings.length <= 24);
});

test("finds the ring a time falls in", () => {
  const rings = [
    { start: 0, end: 10 },
    { start: 10, end: 20 },
    { start: 20, end: 30 },
  ];
  assert.equal(ringAt(rings, 0), 0);
  assert.equal(ringAt(rings, 15), 1);
  assert.equal(ringAt(rings, 20), 2);
  assert.equal(ringAt(rings, 29), 2);
});

test("adds up the lines in each wedge and ring, and who wrote them", () => {
  const day = 86_400_000;
  const start = new Date(2026, 0, 5).getTime();
  const wedges = wedgesFor([file("a/x.js", 6), file("b/y.js", 2), file("b/z.js", 1)]);
  const blames = new Map([
    [
      "a/x.js",
      {
        lines: { [A]: 4, [B]: 2 },
        commits: { [A]: { time: start, summary: "First" }, [B]: { time: start + 20 * day, summary: "Later" } },
      },
    ],
    ["b/y.js", { lines: { [B]: 2 }, commits: { [B]: { time: start + 20 * day, summary: "Later" } } }],
  ]);
  const t = trunk(wedges, blames);
  assert.equal(t.unit, "day");
  assert.equal(t.rings.length, 21);
  assert.equal(t.read, 2);
  assert.deepEqual(
    t.wedges.map((w) => [w.counts[0], w.counts[20]]),
    [
      [4, 2],
      [0, 2],
    ]
  );
  assert.deepEqual(t.wedges[0].wrote[20], { [B]: 2 });
  assert.deepEqual(trunk(wedges, new Map()).rings, []);
});

test("sizes rings by area, and borrows the trunk's shape until a wedge is read", () => {
  assert.deepEqual(ringEdges([1, 0, 3]), [0.5, 0.5, 1]);
  assert.deepEqual(ringEdges([0, 0], [0.4, 1]), [0.4, 1]);
});

test("puts wedges too thin to name together, unless there's only one", () => {
  const wedges = wedgesFor([file("src/a.js", 900), file("docs/b.md", 80), file(".vscode/c.json", 10), file("x/d", 10)]);
  assert.deepEqual(
    wedges.map((w) => [w.label, w.lines]),
    [
      ["docs", 80],
      ["src", 900],
      ["Everything else", 20],
    ]
  );
  assert.deepEqual(
    wedgesFor([file("src/a.js", 990), file(".vscode/c.json", 10)]).map((w) => w.label),
    [".vscode", "src"]
  );
});
