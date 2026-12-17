import assert from "node:assert/strict";
import { test } from "node:test";

import { joinMessage, pasteIntoSubject, splitMessage } from "../src/git/message.js";

test("a message's first line is its subject, and the rest its description", () => {
  assert.deepEqual(splitMessage("feat: Add a thing\n\nWhy it's needed.\n\nMore.\n"), {
    subject: "feat: Add a thing",
    description: "Why it's needed.\n\nMore.",
  });
  assert.deepEqual(splitMessage("fix: One line"), { subject: "fix: One line", description: "" });
  // git commit -m with no blank line, and Windows line endings
  assert.deepEqual(splitMessage("Subject\r\nRight under it"), { subject: "Subject", description: "Right under it" });
});

test("a description keeps its own indenting", () => {
  assert.deepEqual(splitMessage("Subject\n\n\n    code\n"), { subject: "Subject", description: "    code" });
});

test("git gets the subject and description with a blank line between", () => {
  assert.equal(joinMessage({ subject: " feat: Add a thing ", description: "\nWhy.\n\n" }), "feat: Add a thing\n\nWhy.");
  assert.equal(joinMessage({ subject: "fix: One line", description: "  \n" }), "fix: One line");
  assert.equal(joinMessage({ subject: "", description: "" }), "");
  // No subject leaves a blank first line, so the commit check asks for one
  assert.equal(joinMessage({ subject: "", description: "Why." }), "\n\nWhy.");
});

test("splitting and joining give back the same message", () => {
  const message = "feat: Add a thing\n\n- one\n- two\n\nBREAKING CHANGE: It's different now.";
  assert.equal(joinMessage(splitMessage(message)), message);
});

test("pasting one line into the subject pastes as usual", () => {
  assert.equal(pasteIntoSubject({ subject: "", description: "" }, 0, 0, "feat: Add a thing"), null);
});

test("pasting a whole message into the subject splits it", () => {
  const pasted = pasteIntoSubject({ subject: "", description: "" }, 0, 0, "feat: Add a thing\n\nWhy it's needed.\n");
  assert.deepEqual(pasted, {
    message: { subject: "feat: Add a thing", description: "Why it's needed." },
    cursor: 17,
    leftOut: false,
  });
});

test("the paste goes where the cursor is, replacing what's selected", () => {
  const pasted = pasteIntoSubject({ subject: "feat: OLD thing", description: "" }, 6, 9, "New\nWhy.");
  assert.deepEqual(pasted, { message: { subject: "feat: New thing", description: "Why." }, cursor: 9, leftOut: false });
});

test("pasting never changes a description that's been written", () => {
  const written = { subject: "", description: "Written first.\n" };
  const pasted = pasteIntoSubject(written, 0, 0, "Subject\n\nPasted.");
  assert.deepEqual(pasted.message, { subject: "Subject", description: "Written first.\n" });
  assert.equal(pasted.leftOut, true, "so Graft can say so");
  // Only spaces counts as empty
  const blank = pasteIntoSubject({ subject: "", description: " \n" }, 0, 0, "Subject\n\nPasted.");
  assert.deepEqual(blank.message, { subject: "Subject", description: "Pasted." });
});
