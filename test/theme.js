import assert from "node:assert/strict";
import { test } from "node:test";

import { contrastRatio, getDailyColor } from "daily-color";

import {
  BADGE_HUES,
  isColour,
  LANE_HUES,
  laneHues,
  nearBadgeHues,
  OWN_COLOUR,
  paletteColour,
  PALETTES,
  renamedPalette,
  schemeCss,
  schemeFrom,
} from "../src/theme.js";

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

test("no branch after the first takes a colour like the theme's", () => {
  // Graft's green leaves out the green lanes, and Rose the pink and red ones
  assert.deepEqual(laneHues(134), [341, 190, 27, 318, 295, 165, 4]);
  assert.deepEqual(laneHues(7), [140, 190, 318, 115, 295, 165, 215]);
  // Whatever the theme, seven different colours, none near its own
  const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  for (let hue = 0; hue < 360; hue++) {
    const hues = laneHues(hue);
    assert.equal(new Set(hues).size, 7, `${hue}°`);
    assert.ok(
      hues.every((h) => apart(h, hue) >= 30),
      `${hue}°`
    );
  }
});

test("no branch looks like a remote branch or a tag", () => {
  const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  for (const hue of LANE_HUES) {
    for (const badge of Object.values(BADGE_HUES).flat()) {
      assert.ok(apart(hue, badge) >= 25, `${hue}° is near ${badge}°`);
    }
  }
});

test("the first branch's badge is an outline when the theme's colour is like a remote's or a tag's", () => {
  // Fjord is blue and Amber amber; Graft's green, Iris, Heather and Rose aren't
  assert.ok(nearBadgeHues(242));
  assert.ok(nearBadgeHues(70));
  for (const hue of [134, 278, 311, 7]) assert.ok(!nearBadgeHues(hue), `${hue}°`);
  assert.equal(
    schemeFrom("#3a7fb0").dark["--graft-first-badge-fg"],
    schemeFrom("#3a7fb0").dark["--klods-color-accent"]
  );
  assert.equal(schemeFrom("#5f8f3e").dark["--graft-first-badge-fg"], undefined);
});

test("a palette's scheme colours the lanes, but a grey day keeps the usual ones", () => {
  const { light, dark } = schemeFrom("#5f8f3e");
  assert.match(light["--graft-lane-1"], /^#[0-9a-f]{6}$/);
  assert.notEqual(light["--graft-lane-1"], dark["--graft-lane-1"]);
  assert.equal(schemeFrom("#808080").light["--graft-lane-1"], undefined);
});
