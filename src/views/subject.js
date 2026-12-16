// A commit's subject, with a conventional commit's type in bold and, when
// origin is on GitHub or GitLab, "(#45)" or "(!45)" linking to that pull
// request, merge request or issue

import { a, span, strong } from "klods-js";

import { openLink, state } from "../app.js";
import { referenceLink } from "../git/remotes.js";
import { subjectParts } from "../git/subject.js";

export function subjectView(subject) {
  return subjectParts(subject).map((part) => {
    if (part.prefix) return strong({ class: "graft-subject__type" }, part.text);
    const link = part.number && state.forge && referenceLink(state.forge, part);
    if (link) {
      return a(
        {
          class: "graft-subject__link",
          href: link.url,
          title: link.title,
          // Opens in the browser, without selecting the commit as well
          onclick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            openLink(link.url);
          },
        },
        part.text
      );
    }
    return span(part.text);
  });
}
