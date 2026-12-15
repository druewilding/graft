// Draws a commit message's body from src/git/markdown.js, as elements built
// from its text, never as HTML. Links open in the browser, and #12 links to
// that pull request or issue when origin is on GitHub.

import { a, blockquote, code, div, em, h3, h4, h5, h6, hr, li, ol, p, pre, strong, ul } from "klods-js";

import { openLink, state } from "../app.js";
import { parseMarkdown } from "../git/markdown.js";

// Headings stay small: the commit's subject is the biggest thing here
const HEADINGS = [h3, h4, h5, h6, h6, h6];

// `github` is the page #12 links to: the open repository's, unless it's
// someone else's notes, like Graft's own release notes
export function markdownView(text, attrs = {}, { github = state.github } = {}) {
  return div(
    { ...attrs, class: ["graft-md", attrs.class] },
    parseMarkdown(text).map((part) => block(part, github))
  );
}

function block(part, github) {
  const inline = (content) => inlineParts(content, github);
  switch (part.type) {
    case "heading":
      return HEADINGS[part.level - 1]({ class: "graft-md__heading" }, inline(part.content));
    case "paragraph":
      return p(inline(part.content));
    case "list": {
      const items = part.items.map((item) => li(inline(item)));
      return part.ordered ? ol(part.start === 1 ? {} : { start: part.start }, items) : ul(items);
    }
    case "code":
      return pre(code(part.text));
    case "quote":
      return blockquote(part.blocks.map((inner) => block(inner, github)));
    case "rule":
      return hr();
    default:
      return null;
  }
}

// Opens in the browser, without selecting anything as well
function linkTo(href, title, open, content) {
  return a(
    {
      class: "graft-md__link",
      href,
      title,
      onclick: (event) => {
        event.preventDefault();
        event.stopPropagation();
        open();
      },
    },
    content
  );
}

function inlineParts(parts, github) {
  const inline = (content) => inlineParts(content, github);
  return parts.map((part) => {
    switch (part.type) {
      case "code":
        return code(part.text);
      case "strong":
        return strong(inline(part.content));
      case "em":
        return em(inline(part.content));
      case "link":
        return linkTo(part.href, part.href, () => openLink(part.href), inline(part.content));
      case "ref":
        return github
          ? linkTo(
              `${github}/pull/${part.number}`,
              `Open #${part.number} on GitHub`,
              () => openLink(`${github}/pull/${part.number}`),
              `#${part.number}`
            )
          : `#${part.number}`;
      default:
        return part.text;
    }
  });
}
