// Reads the Markdown that commit messages use (release notes, lists, links,
// `code`) into plain data for src/views/markdown.js to draw. Nothing here
// becomes HTML, so a message can't put anything into the page but text.
//
// Lines next to each other join into one paragraph, since commit messages
// are usually wrapped by hand. Only the parts commit messages tend to use
// are read: headings, lists (nested ones flattened), quotes, code blocks,
// rules, and in a line, `code`, **bold**, *italic*, [links](…), :emoji:, bare
// addresses and #12 for a pull request or issue.
//
// Blocks: { type: "heading", level, content }, { type: "paragraph", content },
// { type: "list", ordered, start, items: [content] }, { type: "code", text },
// { type: "quote", blocks } and { type: "rule" }.
//
// Content is a list of { type: "text", text }, { type: "code", text },
// { type: "strong", content }, { type: "em", content },
// { type: "link", href, content } and { type: "ref", number }.

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s*>/;
const ITEM = /^\s*([-*+]|\d{1,9}[.)])\s+(.*)$/;

const startsBlock = (line) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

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

    const paragraph = [];
    do paragraph.push(lines[i++].trim());
    while (i < lines.length && lines[i].trim() !== "" && !startsBlock(lines[i]));
    blocks.push({ type: "paragraph", content: parseInline(paragraph.join(" ")) });
  }
  return blocks;
}

// Links only go to web pages and email addresses
const SAFE = /^(?:https?:|mailto:)/i;

// GitHub's shortcodes for the emoji commit messages use most, like the
// :robot: in release-please's. Others stay as they're written.
const EMOJI = {
  "+1": "👍",
  "-1": "👎",
  thumbsup: "👍",
  thumbsdown: "👎",
  heart: "❤️",
  robot: "🤖",
  tada: "🎉",
  rocket: "🚀",
  sparkles: "✨",
  bug: "🐛",
  fire: "🔥",
  wrench: "🔧",
  hammer: "🔨",
  lock: "🔒",
  memo: "📝",
  pencil: "📝",
  books: "📚",
  art: "🎨",
  zap: "⚡",
  recycle: "♻️",
  white_check_mark: "✅",
  heavy_check_mark: "✔️",
  x: "❌",
  warning: "⚠️",
  construction: "🚧",
  arrow_up: "⬆️",
  arrow_down: "⬇️",
  package: "📦",
  lipstick: "💄",
  rotating_light: "🚨",
  green_heart: "💚",
  bookmark: "🔖",
  smile: "😄",
  joy: "😂",
  wink: "😉",
  eyes: "👀",
  thinking: "🤔",
  pray: "🙏",
  wave: "👋",
  star: "⭐",
  bulb: "💡",
  boom: "💥",
  ok_hand: "👌",
  clap: "👏",
  muscle: "💪",
  coffee: "☕",
  see_no_evil: "🙈",
};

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
    /(?<![\w&/#])#(\d+)\b/.source,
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
    const [whole, code, linkText, href, strong1, strong2, em1, em2, url, ref, shortcode] = match;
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
    else if (ref !== undefined) part = links ? { type: "ref", number: Number(ref) } : null;
    else if (shortcode !== undefined) part = EMOJI[shortcode] ? { type: "text", text: EMOJI[shortcode] } : null;
    if (!part) continue;
    if (match.index > last) add({ type: "text", text: text.slice(last, match.index) });
    add(part);
    last = match.index + whole.length;
  }
  if (last < text.length) add({ type: "text", text: text.slice(last) });
  return parts;
}
