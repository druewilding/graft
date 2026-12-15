import assert from "node:assert/strict";
import { test } from "node:test";

import { friendlyDate, fullDate } from "../src/dates.js";

// Tuesday 15 December 2026, in the afternoon
const now = new Date(2026, 11, 15, 16, 0);
const at = (month, day, hour = 14, minute = 32, year = 2026) => new Date(year, month - 1, day, hour, minute);
const friendly = (date, options) => friendlyDate(date, { now, locale: "en-GB", ...options });

test("says today and yesterday, by the calendar rather than 24 hours", () => {
  assert.equal(friendly(at(12, 15, 0, 1)), "Today, 00:01");
  assert.equal(friendly(at(12, 14, 23, 59)), "Yesterday, 23:59");
  assert.equal(friendly(at(12, 14, 9, 5)), "Yesterday, 09:05");
});

test("names the day for the rest of the last week", () => {
  assert.equal(friendly(at(12, 13)), "Sunday, 14:32");
  assert.equal(friendly(at(12, 9)), "Wednesday, 14:32");
  // A week ago would have the same name as today, so it gets a date
  assert.equal(friendly(at(12, 8)), "8 Dec, 14:32");
});

test("leaves the year out for this year, and spells the month out when asked", () => {
  assert.equal(friendly(at(1, 2)), "2 Jan, 14:32");
  assert.equal(friendly(at(1, 2), { long: true }), "2 January, 14:32");
  assert.equal(friendly(at(12, 31, 14, 32, 2025)), "31 Dec 2025, 14:32");
  assert.equal(friendly(at(12, 31, 14, 32, 2025), { long: true }), "31 December 2025, 14:32");
});

test("gives a date in the future in full, since that clock was wrong", () => {
  assert.equal(friendly(at(12, 16)), "16 Dec 2026, 14:32");
});

test("follows the language and region", () => {
  assert.equal(friendly(at(12, 14), { locale: "en-US" }), "Yesterday, 2:32 PM");
  assert.equal(friendly(at(12, 13), { locale: "en-US" }), "Sunday, 2:32 PM");
  assert.equal(friendly(at(12, 3), { locale: "en-US" }), "Dec 3, 2:32 PM");
});

test("gives the whole date for a tooltip", () => {
  assert.equal(fullDate(at(12, 3), { locale: "en-GB" }), "Thursday, 3 December 2026 at 14:32");
});
