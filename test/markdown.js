import assert from "node:assert/strict";
import { test } from "node:test";

import { parseInline, parseMarkdown } from "../src/git/markdown.js";

const text = (t) => ({ type: "text", text: t });

test("joins wrapped lines into paragraphs", () => {
  assert.deepEqual(parseMarkdown("Git lists new files after all\nthe changed ones.\n\nCloses #31"), [
    { type: "paragraph", content: [text("Git lists new files after all the changed ones.")] },
    { type: "paragraph", content: [text("Closes "), { type: "ref", sign: "#", number: 31 }] },
  ]);
});

test("reads release notes, with headings, links and wrapped list items", () => {
  const notes = [
    "## [1.1.0](https://github.com/me/graft/compare/v1.0.0...v1.1.0) (2026-12-14)",
    "",
    "### Features",
    "",
    "* Give each branch its own submenu, and delete branches on a",
    "remote ([#22](https://github.com/me/graft/issues/22))",
    "* Amend the last commit",
  ].join("\n");
  assert.deepEqual(parseMarkdown(notes), [
    {
      type: "heading",
      level: 2,
      content: [
        { type: "link", href: "https://github.com/me/graft/compare/v1.0.0...v1.1.0", content: [text("1.1.0")] },
        text(" (2026-12-14)"),
      ],
    },
    { type: "heading", level: 3, content: [text("Features")] },
    {
      type: "list",
      ordered: false,
      start: null,
      items: [
        [
          text("Give each branch its own submenu, and delete branches on a remote ("),
          // The #22 inside the link's words isn't a second link
          { type: "link", href: "https://github.com/me/graft/issues/22", content: [text("#22")] },
          text(")"),
        ],
        [text("Amend the last commit")],
      ],
    },
  ]);
});

test("reads numbered lists, code blocks, quotes and rules", () => {
  assert.deepEqual(parseMarkdown("3. Three\n4. Four\n\n```sh\nnpm test\n  --watch\n```\n> Quoted\n> on.\n\n---"), [
    { type: "list", ordered: true, start: 3, items: [[text("Three")], [text("Four")]] },
    { type: "code", text: "npm test\n  --watch" },
    { type: "quote", blocks: [{ type: "paragraph", content: [text("Quoted on.")] }] },
    { type: "rule" },
  ]);
});

test("reads code, bold and italic, but not underscores inside words", () => {
  assert.deepEqual(parseInline("Run `npm test` *now*, **really** and keep snake_case_names"), [
    text("Run "),
    { type: "code", text: "npm test" },
    text(" "),
    { type: "em", content: [text("now")] },
    text(", "),
    { type: "strong", content: [text("really")] },
    text(" and keep snake_case_names"),
  ]);
  assert.deepEqual(parseInline("*beep* *boop* and 2 * 3 * 4"), [
    { type: "em", content: [text("beep")] },
    text(" "),
    { type: "em", content: [text("boop")] },
    text(" and 2 * 3 * 4"),
  ]);
});

test("links bare addresses, without the full stop after them", () => {
  assert.deepEqual(parseInline("See https://example.com/a_b."), [
    text("See "),
    { type: "link", href: "https://example.com/a_b", content: [text("https://example.com/a_b")] },
    text("."),
  ]);
});

test("only links to web pages and email addresses", () => {
  assert.deepEqual(parseInline("[click](javascript:alert(1)) [me](mailto:a@b.dk)"), [
    text("[click](javascript:alert(1)) "),
    { type: "link", href: "mailto:a@b.dk", content: [text("me")] },
  ]);
  assert.deepEqual(parseInline("[here](file:///etc/passwd)"), [text("here")]);
});

test("finds #12, but not in an address, a colour or a word", () => {
  assert.deepEqual(parseInline("Fixes #12 and (#3)"), [
    text("Fixes "),
    { type: "ref", sign: "#", number: 12 },
    text(" and ("),
    { type: "ref", sign: "#", number: 3 },
    text(")"),
  ]);
  assert.deepEqual(parseInline("issue#4 &#38; a/#5 ##6 #fff"), [text("issue#4 &#38; a/#5 ##6 #fff")]);
});

test("finds GitLab's !12, and references that name their project", () => {
  assert.deepEqual(parseInline("See merge request team/tools/graft!12, and !3"), [
    text("See merge request "),
    { type: "ref", sign: "!", number: 12, project: "team/tools/graft" },
    text(", and "),
    { type: "ref", sign: "!", number: 3 },
  ]);
  // Files and folders aren't projects
  assert.deepEqual(parseInline("see docs/guide.md#3, ../graft#2 and ../graft!2"), [
    text("see docs/guide.md#3, ../graft#2 and ../graft!2"),
  ]);
  assert.deepEqual(parseInline("Done!12 !!3 a!4"), [text("Done!12 !!3 a!4")]);
});

test("text that looks like HTML stays text", () => {
  assert.deepEqual(parseMarkdown("<img src=x onerror=alert(1)>"), [
    { type: "paragraph", content: [text("<img src=x onerror=alert(1)>")] },
  ]);
});

test("turns common emoji shortcodes into emoji, but not in code or unknown ones", () => {
  assert.deepEqual(parseInline(":robot: I have created a release :+1: :heart:"), [
    text("🤖 I have created a release 👍 ❤️"),
  ]);
  assert.deepEqual(parseInline("Looking so good :heart_eyes: :partying_face:"), [text("Looking so good 😍 🥳")]);
  assert.deepEqual(parseInline("`:robot:` :not_an_emoji: 12:30:45 a:robot:b"), [
    { type: "code", text: ":robot:" },
    text(" :not_an_emoji: 12:30:45 a:robot:b"),
  ]);
});

test("reads tables, with their columns' alignment", () => {
  const notes = [
    "Settings:",
    "| Variable | Used for | Default |",
    "|---|:---:|--:|",
    "| `MODEL` | Visual search, in both matching modes | `gemini` |",
    "| A \\| B | Short",
    "",
    "After",
  ].join("\n");
  assert.deepEqual(parseMarkdown(notes), [
    { type: "paragraph", content: [text("Settings:")] },
    {
      type: "table",
      align: [null, "center", "right"],
      head: [[text("Variable")], [text("Used for")], [text("Default")]],
      rows: [
        [
          [{ type: "code", text: "MODEL" }],
          [text("Visual search, in both matching modes")],
          [{ type: "code", text: "gemini" }],
        ],
        // A row with too few cells gets empty ones
        [[text("A | B")], [text("Short")], []],
      ],
    },
    { type: "paragraph", content: [text("After")] },
  ]);
});

test("needs a matching line of dashes for a table", () => {
  assert.deepEqual(parseMarkdown("a | b\n---"), [{ type: "paragraph", content: [text("a | b")] }, { type: "rule" }]);
  assert.deepEqual(parseMarkdown("a | b\n| --- |"), [{ type: "paragraph", content: [text("a | b | --- |")] }]);
});
