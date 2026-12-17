import assert from "node:assert/strict";
import { test } from "node:test";

import { begin, KEEP, KEEP_FOR, nextExpiry, recent, record, settle } from "../src/activity.js";

const started = new Date(2026, 11, 15, 14, 0);
const finished = new Date(2026, 11, 15, 14, 1);

test("says what git is doing, then how it went", () => {
  const log = [];
  const entry = begin(log, "Pushing main to origin…", started);
  const label = "Pushing main to origin…";
  assert.deepEqual(log, [{ state: "working", label, text: label, detail: null, started, finished: null }]);
  settle(log, entry, "Pushed main to origin", finished);
  assert.deepEqual(log, [{ state: "done", label, text: "Pushed main to origin", detail: null, started, finished }]);
});

test("keeps warnings and failures, with what went wrong", () => {
  const log = [];
  settle(log, begin(log, "Merging…", started), { warning: "Merging stopped for conflicts" }, finished);
  settle(
    log,
    begin(log, "Pushing main to origin…", started),
    { failed: "To github.com:me/lantern.git\n ! [rejected] main -> main (fetch first)\n" },
    finished
  );
  record(log, { failed: "Couldn't read the remotes\nfatal: not a git repository" }, finished);
  assert.deepEqual(
    log.map((entry) => [entry.state, entry.text, entry.detail]),
    [
      ["warning", "Merging stopped for conflicts", null],
      [
        "failed",
        "Pushing main to origin didn't work",
        "To github.com:me/lantern.git\n ! [rejected] main -> main (fetch first)",
      ],
      ["failed", "Couldn't read the remotes", "fatal: not a git repository"],
    ]
  );
});

test("lets go of actions with nothing to say, like staging", () => {
  const log = [];
  settle(log, begin(log, "Fetching…"), "Fetched");
  settle(log, begin(log, "Staging…"), null);
  assert.deepEqual(
    log.map((entry) => entry.text),
    ["Fetched"]
  );
});

test(`keeps the last ${KEEP}`, () => {
  const log = [];
  for (let i = 1; i <= KEEP + 5; i++) settle(log, begin(log, `${i}…`), `${i}`);
  assert.equal(log.length, KEEP);
  assert.equal(log[0].text, "6");
  assert.equal(log.at(-1).text, String(KEEP + 5));
});

test("keeps an action that's still running, however much happens meanwhile", () => {
  const log = [];
  const push = begin(log, "Pushing…");
  for (let i = 1; i <= KEEP + 5; i++) record(log, { failed: `Refresh ${i} failed` });
  assert.equal(log.length, KEEP);
  assert.equal(log[0], push);
  settle(log, push, "Pushed");
  assert.equal(log[0].text, "Pushed");
});

test("shows only the last day's, and anything still running", () => {
  const log = [];
  settle(log, begin(log, "Fetching…", started), "Fetched", finished);
  const running = begin(log, "Pushing…", started);
  const almost = new Date(finished.getTime() + KEEP_FOR - 1);
  assert.equal(recent(log, almost).length, 2);
  const dayLater = new Date(finished.getTime() + KEEP_FOR);
  assert.deepEqual(recent(log, dayLater), [running]);
});

test("forgets what's older than a day when something new starts", () => {
  const log = [];
  settle(log, begin(log, "Fetching…", started), "Fetched", finished);
  const dayLater = new Date(finished.getTime() + KEEP_FOR);
  const entry = begin(log, "Pulling…", dayLater);
  assert.deepEqual(log, [entry]);
});

test("says when the oldest entry shown will be a day old", () => {
  const log = [];
  assert.equal(nextExpiry(log, finished), null);
  begin(log, "Pushing…", started);
  assert.equal(nextExpiry(log, finished), null);
  settle(log, begin(log, "Fetching…", started), "Fetched", finished);
  const hourLater = new Date(finished.getTime() + 60 * 60 * 1000);
  assert.equal(nextExpiry(log, hourLater), KEEP_FOR - 60 * 60 * 1000);
  assert.equal(nextExpiry(log, new Date(finished.getTime() + KEEP_FOR)), null);
});
