import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeMessage, parseInProgress } from "../src/git/merge.js";

test("keeps a merge's message, without git's notes about the conflicts", () => {
  const text = "Merge branch 'feature' into main\n\n# Conflicts:\n#\tsrc/app.js\n#\tREADME.md\n";
  assert.equal(mergeMessage(text), "Merge branch 'feature' into main");
});

test("keeps a message's body, and a # that isn't at the start of a line", () => {
  const text = "Merge remote-tracking branch 'origin/main'\n\nFixes #12\n# Conflicts:\n#\ta.txt\n";
  assert.equal(mergeMessage(text), "Merge remote-tracking branch 'origin/main'\n\nFixes #12");
});

test("reads which is in progress, and its message", () => {
  assert.equal(parseInProgress(null), null);
  assert.deepEqual(parseInProgress("cherry-pick\nfix: A thing\n\n# Conflicts:\n#\tf\n"), {
    kind: "cherry-pick",
    message: "fix: A thing",
  });
  assert.deepEqual(parseInProgress("merge\n"), { kind: "merge", message: "" });
});
