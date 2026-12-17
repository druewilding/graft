import assert from "node:assert/strict";
import { test } from "node:test";

import { contrastRatio, getDailyColor } from "daily-color";

import { isColour, OWN_COLOUR, paletteColour, PALETTES, renamedPalette, schemeCss, schemeFrom } from "../src/theme.js";

const colour = (name) => (tokens) => tokens[`--klods-color-${name}`];
const [bg, fg, muted, accent, accentFg] = ["bg", "fg", "muted", "accent", "accent-fg"].map(colour);

test("Graft's own colours are its green, and Iris is klods', with no palette", () => {
  assert.equal(paletteColour("graft"), "#5f8f3e");
  assert.equal(paletteColour("iris"), null);
  assert.equal(paletteColour("nonsense"), null);
});

test("a palette chosen before Moss became Graft's own keeps its colours", () => {
  assert.equal(renamedPalette("moss"), "graft");
  assert.equal(renamedPalette("graft"), "iris");
  assert.equal(renamedPalette("amber"), "amber");
});

test("today's colour comes from daily-color, so it changes with the day", () => {
  const day = new Date(2026, 11, 25);
  assert.equal(paletteColour("daily", { date: day }), getDailyColor(day));
  assert.notEqual(paletteColour("daily", { date: day }), paletteColour("daily", { date: new Date(2026, 11, 26) }));
});

test("your own colour is the one you chose, or klods' accent until you do", () => {
  assert.equal(paletteColour("own", { own: "#123456" }), "#123456");
  assert.equal(paletteColour("own"), OWN_COLOUR);
  assert.ok(isColour("#AbCdEf"));
  assert.ok(!isColour("#abc"));
  assert.ok(!isColour(null));
});

test("every palette's text and links read well, light and dark", () => {
  // The fixed palettes, and a year of daily colours, including grey days
  const colours = PALETTES.filter((p) => p.colour).map((p) => p.colour);
  for (let day = 0; day < 365; day++) colours.push(getDailyColor(new Date(2026, 0, 1 + day)));
  for (const hex of colours) {
    for (const [side, tokens] of Object.entries(schemeFrom(hex))) {
      const where = `${hex}, ${side}`;
      assert.ok(contrastRatio(fg(tokens), bg(tokens)) >= 7, `text on ${where}`);
      assert.ok(contrastRatio(muted(tokens), bg(tokens)) >= 4.5, `muted text on ${where}`);
      assert.ok(contrastRatio(accent(tokens), bg(tokens)) >= 4.5, `links on ${where}`);
      assert.ok(contrastRatio(accentFg(tokens), accent(tokens)) >= 3, `a primary button on ${where}`);
    }
  }
});

test("the style sheet follows the system unless a mode is chosen", () => {
  const css = schemeCss(schemeFrom("#5f8f3e"));
  assert.match(css, /^:root \{ --klods-color-bg: #[0-9a-f]{6};/);
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-theme="light"\]\) \{/);
  assert.match(css, /:root\[data-theme="dark"\] \{/);
});
