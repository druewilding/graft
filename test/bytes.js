import assert from "node:assert/strict";
import { test } from "node:test";

import { fileSize } from "../src/bytes.js";

const size = (bytes, locale = "en-GB") => fileSize(bytes, { locale });

test("gives small files in bytes", () => {
  assert.equal(size(0), "0 bytes");
  assert.equal(size(1), "1 byte");
  assert.equal(size(999), "999 bytes");
});

test("counts in thousands, to three figures", () => {
  assert.equal(size(1000), "1 kB");
  assert.equal(size(12_345), "12.3 kB");
  assert.equal(size(123_456), "123 kB");
  assert.equal(size(1_500_000), "1.5 MB");
  assert.equal(size(2_340_000_000), "2.34 GB");
});

test("moves to the next unit when rounding would reach a thousand", () => {
  assert.equal(size(999_999), "1 MB");
  assert.equal(size(999_499), "999 kB");
});

test("follows the language and region", () => {
  assert.equal(size(12_345, "da-DK"), "12,3 kB");
  assert.equal(size(500, "de-DE"), "500 Byte");
});
