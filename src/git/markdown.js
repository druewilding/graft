// Reads the Markdown that commit messages use (release notes, lists, links,
// `code`) into plain data for src/views/markdown.js to draw. Nothing here
// becomes HTML, so a message can't put anything into the page but text.
//
// Lines next to each other join into one paragraph, since commit messages
// are usually wrapped by hand. Only the parts commit messages tend to use
// are read: headings, lists (nested ones flattened), quotes, code blocks,
// rules, tables (GitHub's, with a | in the header and the line of dashes
// under it), and in a line, `code`, **bold**, *italic*, [links](…), :emoji:, bare
// addresses, and references like #12, !12 or group/project!12 to a pull
// request, merge request or issue.
//
// Blocks: { type: "heading", level, content }, { type: "paragraph", content },
// { type: "list", ordered, start, items: [content] }, { type: "code", text },
// { type: "quote", blocks }, { type: "rule" } and
// { type: "table", align, head: [content], rows: [[content]] }, where align
// has "left", "center", "right" or null for each column.
//
// Content is a list of { type: "text", text }, { type: "code", text },
// { type: "strong", content }, { type: "em", content },
// { type: "link", href, content } and { type: "ref", sign, number, project }
// (project only when the reference names one).

import { EMOJI } from "./emoji.js";

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s*>/;
const ITEM = /^\s*([-*+]|\d{1,9}[.)])\s+(.*)$/;

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

const startsBlock = (line) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

// A table row's cells. A \| is a | in a cell, not the edge of one.
function cells(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

// The columns' alignment, if lines[i] starts a table: a header with a | in
// it, then dashes under each of its cells
function tableAt(lines, i) {
  const [header, delimiter] = [lines[i], lines[i + 1]];
  if (delimiter === undefined || !header.includes("|") || !delimiter.includes("|")) return null;
  if (!DELIMITER.test(delimiter)) return null;
  const marks = cells(delimiter);
  if (marks.length !== cells(header).length) return null;
  return marks.map((mark) => {
    const left = mark.startsWith(":");
    const right = mark.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : null;
  });
}

export function parseMarkdown(text) {
  return parseBlocks(text.replace(/\r\n?/g, "\n").split("\n"));
}

function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++;
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, content: parseInline(heading[2]) });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted = [];
      while (i < lines.length && QUOTE.test(lines[i])) quoted.push(lines[i++].replace(/^\s*> ?/, ""));
      blocks.push({ type: "quote", blocks: parseBlocks(quoted) });
      continue;
    }

    const first = line.match(ITEM);
    if (first) {
      const ordered = /\d/.test(first[1]);
      const items = [];
      while (i < lines.length) {
        const item = lines[i].match(ITEM);
        if (item && /\d/.test(item[1]) === ordered) {
          items.push([item[2]]);
        } else if (!item && lines[i].trim() !== "" && !startsBlock(lines[i])) {
          // A wrapped item carries on in the next line
          items.at(-1).push(lines[i].trim());
        } else {
          break;
        }
        i++;
      }
      blocks.push({
        type: "list",
        ordered,
        start: ordered ? parseInt(first[1], 10) : null,
        items: items.map((item) => parseInline(item.join(" "))),
      });
      continue;
    }

    const align = tableAt(lines, i);
    if (align) {
      // Each row has as many cells as the header, filled or cut to fit
      const row = (line) => {
        const found = cells(line);
        return align.map((_, k) => parseInline(found[k] ?? ""));
      };
      const head = row(lines[i]);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && !startsBlock(lines[i])) rows.push(row(lines[i++]));
      blocks.push({ type: "table", align, head, rows });
      continue;
    }

    const paragraph = [];
    do paragraph.push(lines[i++].trim());
    while (i < lines.length && lines[i].trim() !== "" && !startsBlock(lines[i]) && !tableAt(lines, i));
    blocks.push({ type: "paragraph", content: parseInline(paragraph.join(" ")) });
  }
  return blocks;
}

// Links only go to web pages and email addresses
const SAFE = /^(?:https?:|mailto:)/i;

// Each alternative is one kind of inline part, tried left to right
const INLINE = new RegExp(
  [
    /`([^`]+)`/.source,
    /\[([^[\]]*)\]\(([^()\s]+)\)/.source,
    /\*\*(?!\s)(.+?)(?<!\s)\*\*/.source,
    /(?<!\w)__(?!\s)(.+?)(?<!\s)__(?!\w)/.source,
    /(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])/.source,
    /(?<![\w_])_(?![\s_])(.+?)(?<![\s_])_(?![\w_])/.source,
    /(https?:\/\/[^\s<>]*[^\s<>.,;:!?'")\]])/.source,
    // A project's name only comes before !, as in GitLab's "group/project!12",
    // so a file like docs/guide.md#3 stays text
    /(?<![\w&/#!.])(?:([\w-][\w.-]*(?:\/[\w-][\w.-]*)+)(?=!))?([#!])(\d+)\b/.source,
    /(?<!\w):([a-z0-9_+-]+):(?!\w)/.source,
  ].join("|"),
  "g"
);

export function parseInline(text, { links = true } = {}) {
  const parts = [];
  const add = (part) => {
    const last = parts.at(-1);
    if (part.type === "text" && last?.type === "text") last.text += part.text;
    else parts.push(part);
  };
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, linkText, href, strong1, strong2, em1, em2, url, project, sign, ref, shortcode] = match;
    let part;
    if (code !== undefined) part = { type: "code", text: code };
    else if (linkText !== undefined) {
      const content = parseInline(linkText, { links: false });
      // A link that can't be opened is just its words
      part = links && SAFE.test(href) ? { type: "link", href, content } : null;
      if (!part) {
        if (match.index > last) add({ type: "text", text: text.slice(last, match.index) });
        content.forEach(add);
        last = match.index + whole.length;
        continue;
      }
    } else if (strong1 !== undefined || strong2 !== undefined)
      part = { type: "strong", content: parseInline(strong1 ?? strong2, { links }) };
    else if (em1 !== undefined || em2 !== undefined) part = { type: "em", content: parseInline(em1 ?? em2, { links }) };
    else if (url !== undefined)
      part = links ? { type: "link", href: url, content: [{ type: "text", text: url }] } : null;
    else if (ref !== undefined)
      part = links ? { type: "ref", sign, number: Number(ref), ...(project && { project }) } : null;
    else if (shortcode !== undefined) part = EMOJI[shortcode] ? { type: "text", text: EMOJI[shortcode] } : null;
    if (!part) continue;
    if (match.index > last) add({ type: "text", text: text.slice(last, match.index) });
    add(part);
    last = match.index + whole.length;
  }
  if (last < text.length) add({ type: "text", text: text.slice(last) });
  return parts;
}
