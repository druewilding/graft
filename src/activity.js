// What git has been doing in a tab, newest last, for the status bar and its
// list of recent activity. Each entry is { state, label, text, detail,
// started, finished }: state is "working" while git runs, then "done",
// "warning" (it stopped for something to be fixed, like conflicts) or
// "failed". Text is one line to show, and detail is git's own message when it
// failed.

export const KEEP = 50;

export function begin(log, text, now = new Date()) {
  const entry = { state: "working", label: text, text, detail: null, started: now, finished: null };
  log.push(entry);
  // The oldest finished ones go; one still running stays, so it can say how
  // it went
  while (log.length > KEEP) {
    const oldest = log.findIndex((other) => other.state !== "working");
    if (oldest === -1) break;
    log.splice(oldest, 1);
  }
  return entry;
}

// The outcome is what to say: a string when it worked, { warning } or
// { failed }, or null for something not worth keeping (like staging a file),
// which takes the entry away again
export function settle(log, entry, outcome, now = new Date()) {
  const index = log.indexOf(entry);
  if (outcome == null) {
    if (index !== -1) log.splice(index, 1);
    return null;
  }
  const [state, text] = typeof outcome === "string" ? ["done", outcome] : Object.entries(outcome)[0];
  Object.assign(entry, { state, text, finished: now });
  // Git's message starts with whatever it was doing, like "To github.com:…",
  // so the line to show says what didn't work, and git's message follows
  if (state === "failed") {
    const message = text.trim();
    const lines = message.split("\n");
    entry.text = entry.label ? `${entry.label.replace(/…$/, "")} didn't work` : lines[0];
    entry.detail = entry.label ? message : lines.slice(1).join("\n").trim() || null;
  }
  return entry;
}

// Something that went wrong outside a git action, like a dialog that
// couldn't load what it needed
export function record(log, outcome, now = new Date()) {
  return settle(log, begin(log, "", now), outcome, now);
}
