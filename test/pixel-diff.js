import assert from "node:assert/strict";
import { test } from "node:test";

import { comparePixels, describeChange, nearChanged, paintPixels, recolour } from "../src/pixel-diff.js";

const pixels = (...list) => new Uint8ClampedArray(list.flat());

test("finds the pixels whose colour or see-throughness changed", () => {
  const before = pixels([1, 2, 3, 255], [10, 20, 30, 255], [0, 0, 0, 255], [5, 5, 5, 100]);
  const after = pixels([1, 2, 3, 255], [10, 21, 30, 255], [0, 0, 0, 254], [5, 5, 5, 100]);
  const { changed, count } = comparePixels(before, after);
  assert.deepEqual([...changed], [0, 1, 1, 0]);
  assert.equal(count, 2);
});

test("counts see-through pixels as the same, whatever colour they'd be", () => {
  const { changed, count } = comparePixels(pixels([255, 0, 0, 0], [0, 0, 0, 0]), pixels([0, 255, 0, 0], [0, 0, 0, 1]));
  assert.deepEqual([...changed], [0, 1]);
  assert.equal(count, 1);
});

test("finds the pixels near a changed one, diagonals too", () => {
  // 5 × 4, with one changed pixel at (1, 1)
  const changed = new Uint8Array(20);
  changed[6] = 1;
  const near = nearChanged(changed, 5, 4, 1);
  // prettier-ignore
  assert.deepEqual([...near], [
    1, 1, 1, 0, 0,
    1, 1, 1, 0, 0,
    1, 1, 1, 0, 0,
    0, 0, 0, 0, 0,
  ]);
  assert.deepEqual([...nearChanged(changed, 5, 4, 0)], [...changed]);
});

test("reaches the edges, however big the radius", () => {
  const changed = new Uint8Array([0, 0, 0, 1]);
  assert.deepEqual([...nearChanged(changed, 4, 1, 10)], [1, 1, 1, 1]);
});

test("paints changed pixels in the highlight, a halo round them, and the rest grey and faint", () => {
  const after = pixels([255, 255, 255, 255], [0, 0, 0, 255], [9, 9, 9, 0], [0, 0, 0, 255]);
  const out = paintPixels(after, new Uint8Array([0, 1, 0, 0]), new Uint8Array([0, 1, 0, 1]), [200, 100, 50]);
  assert.deepEqual([...out], [255, 255, 255, 89, 200, 100, 50, 255, 9, 9, 9, 0, 200, 100, 50, 96]);
});

test("recolours the highlighted pixels, keeping their see-throughness", () => {
  const painted = pixels([1, 2, 3, 255], [200, 100, 50, 96], [9, 9, 9, 40]);
  recolour(painted, new Uint8Array([1, 0, 0]), new Uint8Array([1, 1, 0]), [7, 8, 9]);
  assert.deepEqual([...painted], [7, 8, 9, 255, 7, 8, 9, 96, 9, 9, 9, 40]);
});

const size = (width, height) => ({ width, height });
const describe = (count, total, before = size(10, 10), after = before) =>
  describeChange({ count, total, before, after }, { locale: "en-GB" });

test("says how many pixels changed, and what share of the picture", () => {
  assert.equal(describe(0, 100), "No pixels changed");
  assert.equal(describe(1, 100), "1 pixel changed (1%)");
  assert.equal(describe(1204, 50_000), "1,204 pixels changed (2.4%)");
  assert.equal(describe(1, 4_000_000), "1 pixel changed (under 0.1%)");
  assert.equal(describe(9996, 10_000), "9,996 pixels changed (over 99.9%)");
  assert.equal(describe(100, 100), "100 pixels changed (100%)");
});

test("says when the size changed too", () => {
  assert.equal(
    describe(2000, 12_000, size(100, 80), size(120, 100)),
    "2,000 pixels changed (16.7%). It was 100 × 80 and is now 120 × 100, lined up at the top left"
  );
});
