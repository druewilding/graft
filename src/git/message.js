// A commit message, as the commit box keeps it: a subject line and a
// description, in boxes of their own. Git gets them joined, with a blank line
// between, and messages from git (a merge's, or the commit being amended) are
// split the same way.

export const EMPTY_MESSAGE = { subject: "", description: "" };

// Blank lines at the start, and anything blank at the end
const tidy = (text) => text.replace(/^\s*\n/, "").trimEnd();

// The first line is the subject, and the rest, after any blank lines, the
// description
export function splitMessage(text) {
  const [first, ...rest] = text.replace(/\r\n?/g, "\n").split("\n");
  return { subject: first.trim(), description: tidy(rest.join("\n")) };
}

// The message git is given. With no description, it's the subject alone.
export function joinMessage({ subject, description }) {
  const body = tidy(description);
  return body.trim() === "" ? subject.trim() : `${subject.trim()}\n\n${body}`;
}

export const sameMessage = (a, b) => joinMessage(a) === joinMessage(b);

// Pasting text of more than one line into the subject, between start and
// end: its first line goes there, and the rest into the description, if
// that's empty. A description that's been written is never changed, so the
// rest is left out. Returns the new message, where the cursor goes in the
// subject, and whether some was left out, or null for text of one line, which
// pastes as usual.
export function pasteIntoSubject({ subject, description }, start, end, text) {
  const lines = text.replace(/\r\n?/g, "\n");
  if (!lines.includes("\n")) return null;
  const pasted = splitMessage(lines);
  const before = subject.slice(0, start);
  const written = description.trim() !== "";
  return {
    message: {
      subject: before + pasted.subject + subject.slice(end),
      description: written ? description : pasted.description,
    },
    cursor: before.length + pasted.subject.length,
    leftOut: written && pasted.description !== "",
  };
}
