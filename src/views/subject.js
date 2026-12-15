// A commit's subject, with a conventional commit's type in bold and, when
// origin is on GitHub, "(#45)" linking to that pull request

import { a, span, strong } from "klods-js";

import { openPullRequest, state } from "../app.js";
import { subjectParts } from "../git/subject.js";

export function subjectView(subject) {
  return subjectParts(subject).map((part) => {
    if (part.prefix) return strong({ class: "graft-subject__type" }, part.text);
    if (part.number && state.github) {
      return a(
        {
          class: "graft-subject__link",
          href: `${state.github}/pull/${part.number}`,
          title: `Open pull request ${part.text} on GitHub`,
          // Opens in the browser, without selecting the commit as well
          onclick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            openPullRequest(part.number);
          },
        },
        part.text
      );
    }
    return span(part.text);
  });
}
