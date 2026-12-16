// Draws a commit message's body from src/git/markdown.js, as elements built
// from its text, never as HTML. Links open in the browser, and references
// like #12 or !12 link to that pull request, merge request or issue when
// origin is on GitHub or GitLab.

import {
  a,
  blockquote,
  code,
  div,
  em,
  h3,
  h4,
  h5,
  h6,
  hr,
  li,
  ol,
  p,
  pre,
  strong,
  table,
  tableWrap,
  tbody,
  td,
  th,
  thead,
  tr,
  ul,
} from "klods-js";

import { openLink, state } from "../app.js";
import { parseMarkdown } from "../git/markdown.js";
import { referenceLink } from "../git/remotes.js";

// Headings stay small: the commit's subject is the biggest thing here
const HEADINGS = [h3, h4, h5, h6, h6, h6];

// `forge` is the site #12 links to (see forgeOf in src/git/remotes.js): the
// open repository's, unless it's someone else's notes, like Graft's own
// release notes
export function markdownView(text, attrs = {}, { forge = state.forge } = {}) {
  return div(
    { ...attrs, class: ["graft-md", attrs.class] },
    parseMarkdown(text).map((part) => block(part, forge))
  );
}

function block(part, forge) {
  const inline = (content) => inlineParts(content, forge);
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
      return blockquote(part.blocks.map((inner) => block(inner, forge)));
    case "rule":
      return hr();
    case "table": {
      const row = (cell, cells) =>
        tr(
          cells.map((content, k) =>
            cell(part.align[k] ? { style: `text-align: ${part.align[k]}` } : {}, inline(content))
          )
        );
      return tableWrap({ class: "graft-md__table" }, [
        table({ dense: true }, [thead(row(th, part.head)), tbody(part.rows.map((cells) => row(td, cells)))]),
      ]);
    }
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

function inlineParts(parts, forge) {
  const inline = (content) => inlineParts(content, forge);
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
      case "ref": {
        const text = `${part.project ?? ""}${part.sign}${part.number}`;
        const link = forge && referenceLink(forge, part);
        return link ? linkTo(link.url, link.title, () => openLink(link.url), text) : text;
      }
      default:
        return part.text;
    }
  });
}
