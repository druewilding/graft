// How Graft looks: light, dark or following the system, and its colours,
// either klods' own or a palette made from one colour (a fixed one, the day's
// colour from daily-color, which changes at midnight, or one of your own).
//
// A palette is written as klods tokens, light and dark, the way
// druewilding.com makes its daily theme: backgrounds faintly tinted with the
// colour's hue, and an accent of that hue made lighter or darker until it
// reads at 4.5:1.

import { contrastColor, getDailyColor, oklch, readableOn, toOklch } from "daily-color";

export const MODES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// "graft" is Graft's own green, from its icon and website, and "iris" klods'
// own colours. The rest are named after things that grow too, which suits a
// git client named after grafting.
export const PALETTES = [
  { value: "graft", label: "Graft", colour: "#5f8f3e" },
  { value: "daily", label: "Today's colour", colour: null },
  { value: "iris", label: "Iris", colour: null },
  { value: "heather", label: "Heather", colour: "#9b6fb8" },
  { value: "fjord", label: "Fjord", colour: "#3a7fb0" },
  { value: "amber", label: "Amber", colour: "#d9922e" },
  { value: "rose", label: "Rose", colour: "#d9607e" },
  { value: "own", label: "Custom", colour: null },
];

// Your own colour, until you choose one: klods' accent, as Iris has
export const OWN_COLOUR = "#5b5bd6";

// A palette chosen before the green became Graft's own, and was called Moss,
// when "graft" meant klods' colours, which are now Iris
export function renamedPalette(old) {
  return { graft: "iris", moss: "graft" }[old] ?? old;
}

export const isColour = (value) => /^#[0-9a-f]{6}$/i.test(value ?? "");

// The colour a palette is made from, or null for klods' own
export function paletteColour(palette, { date = new Date(), own = OWN_COLOUR } = {}) {
  if (palette === "daily") return getDailyColor(date);
  if (palette === "own") return own;
  return PALETTES.find((p) => p.value === palette)?.colour ?? null;
}

// The branch graph's lanes: the first takes the accent (in src/style.css),
// and the rest these hues, in order. None is near the blue of remote
// branches' badges or the amber of tags' (BADGE_HUES), so a local branch
// never looks like either. With a palette, any too close to its own hue is
// left out too, so no other branch looks like the first. There are enough
// that seven are always left.
export const LANE_HUES = [140, 341, 190, 27, 318, 115, 295, 165, 4, 215];
export const BADGE_HUES = { remote: [255, 263], tag: [58, 84] };
const LANES = 8;
const NEAR = 30;

const apart = (a, b) => Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360));

export function laneHues(hue) {
  return LANE_HUES.filter((h) => apart(h, hue) >= NEAR).slice(0, LANES - 1);
}

// Whether a palette's hue is close to the remote branches' or tags' badges,
// so the first branch's badge, in the accent, would look like one of them
export function nearBadgeHues(hue) {
  return Object.values(BADGE_HUES).some(([from, to]) => {
    const inside = hue >= from && hue <= to;
    return inside || Math.min(apart(hue, from), apart(hue, to)) < 15;
  });
}

// Light and dark klods tokens from one colour
export function schemeFrom(hex) {
  const { l, c, h } = toOklch(hex);
  // Grey days get plain greys
  const tint = c < 0.04 ? 0 : Math.min(c, 0.12);
  const accentChroma = Math.min(c, 0.2);

  // Beside a remote branch's or a tag's badge, the first branch's would look
  // the same, so it's drawn as an outline in the accent instead
  const firstBadge = (accent, bg) =>
    tint > 0 && nearBadgeHues(h)
      ? {
          "--graft-first-badge-bg": bg,
          "--graft-first-badge-fg": accent,
          "--graft-first-badge-ring": `inset 0 0 0 1.5px ${accent}`,
        }
      : {};
  // Grey days keep the lanes' usual colours
  const lanes = (l, chroma) =>
    tint === 0 ? {} : Object.fromEntries(laneHues(h).map((hue, i) => [`--graft-lane-${i + 1}`, oklch(l, chroma, hue)]));
  const side = (bg, lightness, parts) => {
    const accent = readableOn({ l: lightness, c: accentChroma, h }, bg);
    return {
      "--klods-color-bg": bg,
      "--klods-color-surface": oklch(parts.surface, tint * parts.surfaceTint, h),
      "--klods-color-surface-2": oklch(parts.surface2, tint * parts.surface2Tint, h),
      "--klods-color-border": oklch(parts.border, tint * parts.borderTint, h),
      "--klods-color-fg": oklch(parts.fg, tint * parts.fgTint, h),
      "--klods-color-muted": oklch(parts.muted, tint * parts.mutedTint, h),
      "--klods-color-accent": accent,
      "--klods-color-accent-fg": contrastColor(accent),
      ...lanes(parts.lane, parts.laneChroma),
      ...firstBadge(accent, bg),
    };
  };

  return {
    light: side(oklch(0.985, tint * 0.1, h), Math.min(l, 0.68), {
      surface: 0.958,
      surfaceTint: 0.22,
      surface2: 0.93,
      surface2Tint: 0.26,
      border: 0.895,
      borderTint: 0.3,
      fg: 0.24,
      fgTint: 0.18,
      muted: 0.5,
      mutedTint: 0.2,
      lane: 0.57,
      laneChroma: 0.17,
    }),
    dark: side(oklch(0.185, tint * 0.14, h), Math.max(l, 0.55), {
      surface: 0.228,
      surfaceTint: 0.2,
      surface2: 0.27,
      surface2Tint: 0.22,
      border: 0.32,
      borderTint: 0.25,
      fg: 0.94,
      fgTint: 0.08,
      muted: 0.74,
      mutedTint: 0.15,
      lane: 0.74,
      laneChroma: 0.15,
    }),
  };
}

// The style sheet for a scheme. Light unless the mode is dark, or the mode
// follows the system and the system is dark, as klods' own themes do.
export function schemeCss({ light, dark }) {
  const decls = (tokens) =>
    Object.entries(tokens)
      .map(([name, value]) => `${name}: ${value};`)
      .join(" ");
  return [
    `:root { ${decls(light)} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${decls(dark)} } }`,
    `:root[data-theme="dark"] { ${decls(dark)} }`,
  ].join("\n");
}

// Puts a mode and palette on the page. The day's colour is worked out afresh
// each time, so calling it again after midnight brings the new one.
export function applyTheme({ mode, palette, ownColour }) {
  const root = document.documentElement;
  if (mode === "light" || mode === "dark") root.dataset.theme = mode;
  else delete root.dataset.theme;

  let style = document.getElementById("graft-palette");
  const colour = paletteColour(palette, { own: ownColour });
  if (!colour) return style?.remove();
  if (!style) {
    style = document.createElement("style");
    style.id = "graft-palette";
    document.head.append(style);
  }
  style.textContent = schemeCss(schemeFrom(colour));
}
