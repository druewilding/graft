// Splits a commit's subject into parts to show differently: a conventional
// commit's type, up to and including its colon ("feat(graph)!:"), and
// references to pull requests, merge requests or issues in brackets, like
// the "(#45)" GitHub adds to a squash merge, or GitLab's "(!45)" and
// "(group/project!45)". Everything else is plain text, with emoji shortcodes like
// gitmoji's ":sparkles:" turned into emoji.
//
// Types are lower case, as they are in practice, so "Note: …" stays plain.
//
// Parts: { text }, { text, prefix: true } or { text, sign, number, project }
// (with the text "#45", without the brackets, and project only when named).

import { withEmoji } from "./emoji.js";

const PREFIX = /^[a-z]+(?:\([^()\n]*\))?!?:(?=\s)/;
// A project's name only comes before !, as GitLab writes it
const REFERENCE = /\((?:([\w-][\w.-]*(?:\/[\w-][\w.-]*)+)(?=!))?([#!])(\d+)\)/g;

export function subjectParts(subject) {
  const parts = [];
  const prefix = subject.match(PREFIX);
  if (prefix) parts.push({ text: prefix[0], prefix: true });
  const rest = prefix ? subject.slice(prefix[0].length) : subject;
  let last = 0;
  for (const match of rest.matchAll(REFERENCE)) {
    // The brackets stay plain text, so only "#45" is a link
    parts.push({ text: rest.slice(last, match.index + 1) });
    const [, project, sign, number] = match;
    parts.push({ text: match[0].slice(1, -1), sign, number: Number(number), ...(project && { project }) });
    last = match.index + match[0].length - 1;
  }
  parts.push({ text: rest.slice(last) });
  return parts
    .map((part) => (part.prefix || part.number ? part : { text: withEmoji(part.text) }))
    .filter((part) => part.text !== "");
}
