// Splits a commit's subject into parts to show differently: a conventional
// commit's type, up to and including its colon ("feat(graph)!:"), and
// references to pull requests or issues, like the "(#45)" GitHub adds to a
// squash merge. Everything else is plain text, with emoji shortcodes like
// gitmoji's ":sparkles:" turned into emoji.
//
// Types are lower case, as they are in practice, so "Note: …" stays plain.
//
// Parts: { text }, { text, prefix: true } or { text, number } (with the
// text "#45", without the brackets).

import { withEmoji } from "./emoji.js";

const PREFIX = /^[a-z]+(?:\([^()\n]*\))?!?:(?=\s)/;
const REFERENCE = /\(#(\d+)\)/g;

export function subjectParts(subject) {
  const parts = [];
  const prefix = subject.match(PREFIX);
  if (prefix) parts.push({ text: prefix[0], prefix: true });
  const rest = prefix ? subject.slice(prefix[0].length) : subject;
  let last = 0;
  for (const match of rest.matchAll(REFERENCE)) {
    // The brackets stay plain text, so only "#45" is a link
    parts.push({ text: rest.slice(last, match.index + 1) });
    parts.push({ text: `#${match[1]}`, number: Number(match[1]) });
    last = match.index + match[0].length - 1;
  }
  parts.push({ text: rest.slice(last) });
  return parts
    .map((part) => (part.prefix || part.number ? part : { text: withEmoji(part.text) }))
    .filter((part) => part.text !== "");
}
