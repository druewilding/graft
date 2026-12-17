// The rings view: the repository as a cut through a tree trunk (see
// src/rings.js). Pointing at a ring in a wedge says what was written then and
// is still there. Clicking keeps it in the panel, where each commit opens in
// the history.

import { toOklch } from "daily-color";
import { button, code, div, el, h2, li, p, span, ul } from "klods-js";

import { loadRings, pickRing, selectCommit, setView, state } from "../app.js";
import { friendlyDate } from "../dates.js";
import { ringEdges, trunk } from "../rings.js";
import { revealSelectedCommit } from "./history.js";
import { spinner } from "./status-bar.js";

// The pith, as a share of the radius, and the room left round the bark for
// the folders' names
const PITH = 0.02;
const ROOM = 64;
// The narrowest a wedge is drawn, in radians, however few lines it has
const NARROWEST = 0.12;

// What's drawn: worked out again only when more has been read
let made = null;
function current() {
  const rings = state.rings;
  if (!rings) return null;
  const key = `${rings.head}:${rings.blames.size}:${rings.wedges.length}`;
  if (made?.rings !== rings || made.key !== key) made = { rings, key, trunk: trunk(rings.wedges, rings.blames) };
  return made.trunk;
}

// Where each wedge is and where its rings' edges are
function shape(t, width, height) {
  const radius = Math.max(40, Math.min(width, height) / 2 - ROOM);
  const total = t.wedges.reduce((sum, wedge) => sum + wedge.lines, 0);
  const wanted = t.wedges.map((wedge) => Math.max(NARROWEST, (wedge.lines / total) * Math.PI * 2));
  const scale = (Math.PI * 2) / wanted.reduce((sum, a) => sum + a, 0);
  const whole = ringEdges(t.rings.map((_, k) => t.wedges.reduce((sum, wedge) => sum + wedge.counts[k], 0)));
  let angle = -Math.PI / 2;
  const wedges = t.wedges.map((wedge, i) => {
    const from = angle;
    angle += wanted[i] * scale;
    return { ...wedge, from, to: angle, mid: (from + angle) / 2, edges: ringEdges(wedge.counts, whole) };
  });
  return { cx: width / 2, cy: height / 2, radius, wedges, rings: t.rings };
}

const TURN = Math.PI * 2;
const around = (a) => ((a % TURN) + TURN) % TURN;

// How far out ring k's outer edge is in a wedge itself, as a share of the
// radius
const ownEdge = (wedge, k) => (k < 0 ? PITH : PITH + (1 - PITH) * wedge.edges[k]);

// The most of each side of a wedge that eases into the next, in radians, and
// as a share of the narrower wedge
const EASE = 0.12;
const EASE_SHARE = 0.3;

// How far out ring k's outer edge is drawn at an angle. Each wedge keeps its
// own edge, and only by its sides eases into the next wedge's, meeting it
// halfway, so the rings wobble as a tree's do but every wedge shows its own
// lines.
function edgeAt(s, k, angle) {
  if (k < 0) return PITH;
  const { wedges } = s;
  if (wedges.length === 1) return ownEdge(wedges[0], k);
  const i = wedges.indexOf(wedgeAt(s, angle));
  const wedge = wedges[i];
  const span = (w) => w.to - w.from;
  const before = wedges[(i - 1 + wedges.length) % wedges.length];
  const after = wedges[(i + 1) % wedges.length];
  const into = around(angle - wedge.from);
  const [other, gap] = into < span(wedge) / 2 ? [before, into] : [after, span(wedge) - into];
  const zone = Math.min(EASE, EASE_SHARE * Math.min(span(wedge), span(other)));
  if (gap >= zone) return ownEdge(wedge, k);
  // Halfway between the two at the side, all its own at the zone's end
  const ease = 0.5 + 0.5 * Math.sin((Math.PI / 2) * (gap / zone));
  return ownEdge(other, k) * (1 - ease) + ownEdge(wedge, k) * ease;
}

function wedgeAt(s, angle) {
  return s.wedges.find((wedge) => around(angle - wedge.from) < wedge.to - wedge.from) ?? s.wedges[0];
}

// The outermost ring with lines in the first wedge that has any, where the
// keys start from
function outermost(s) {
  for (const wedge of s.wedges) {
    const k = filled(wedge, s.rings.length - 1);
    if (k != null) return { wedge, k };
  }
  return null;
}

// The ring nearest k that has lines in a wedge, outwards first
function filled(wedge, k) {
  for (let d = 0; d < wedge.counts.length; d++) {
    for (const j of [k + d, k - d]) if (wedge.counts[j] > 0) return j;
  }
  return null;
}

// The colours, from the theme. The wood takes the hue of its accent, and as
// much colour as the accent has, so a grey palette has a grey trunk.
function colours(canvas) {
  const read = (token) => {
    canvas.style.color = `var(${token})`;
    return getComputedStyle(canvas).color;
  };
  // Whatever form the browser gives a colour in, a canvas turns it into red,
  // green and blue
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (colour) => {
    probe.fillStyle = colour;
    probe.fillRect(0, 0, 1, 1);
    return probe.getImageData(0, 0, 1, 1).data;
  };
  const [r, g, b] = rgb(read("--klods-color-bg"));
  const accent = read("--klods-color-accent");
  const hex = `#${[...rgb(accent).slice(0, 3)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  const { c: chroma, h: hue } = toOklch(hex);
  const colour = {
    dark: 0.2126 * r + 0.7152 * g + 0.0722 * b < 128,
    fg: read("--klods-color-fg"),
    muted: read("--klods-color-muted"),
    hue: hue || 0,
    vivid: Math.min(1, chroma / 0.1),
    font: getComputedStyle(canvas).fontFamily,
  };
  canvas.style.color = "";
  return colour;
}

// Heartwood in the middle, paler sapwood outside, every other ring a shade
// apart
function wood(c, k, rings) {
  const age = rings > 1 ? k / (rings - 1) : 1;
  const light = (c.dark ? 0.32 + age * 0.24 : 0.5 + age * 0.34) + (k % 2 ? 0.025 : -0.025);
  const chroma = (c.dark ? 0.09 - age * 0.04 : 0.11 - age * 0.06) * c.vivid;
  return `oklch(${light} ${chroma} ${c.hue})`;
}

// The bark, the rings' edges and the grain, in the wood's hue
const tone = (c, light, chroma, alpha = 1) => `oklch(${light} ${chroma * c.vivid} ${c.hue} / ${alpha})`;
const bark = (c) => (c.dark ? tone(c, 0.27, 0.04) : tone(c, 0.38, 0.06));
const edge = (c) => (c.dark ? tone(c, 0.16, 0.03, 0.7) : tone(c, 0.3, 0.07, 0.5));
const grain = (c) => (c.dark ? tone(c, 0.18, 0.03, 0.25) : tone(c, 0.33, 0.06, 0.14));

// Draws a ring's outer edge, all the way round
function ringPath(ctx, s, k) {
  ctx.beginPath();
  for (let i = 0; i <= 360; i++) {
    const angle = (i / 360) * TURN;
    const r = s.radius * edgeAt(s, k, angle);
    ctx.lineTo(s.cx + r * Math.cos(angle), s.cy + r * Math.sin(angle));
  }
  ctx.closePath();
}

function paint(canvas, s) {
  const hovered = find(s, pointed);
  const ctx = canvas.getContext("2d");
  const c = colours(canvas);
  const ratio = devicePixelRatio || 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const last = s.rings.length - 1;
  ringPath(ctx, s, last);
  ctx.lineWidth = 10;
  ctx.strokeStyle = bark(c);
  ctx.stroke();
  for (let k = last; k >= 0; k--) {
    ringPath(ctx, s, k);
    ctx.fillStyle = wood(c, k, s.rings.length);
    ctx.fill();
  }
  // The grain, two fine lines in each ring, then the rings' edges
  ctx.strokeStyle = grain(c);
  ctx.lineWidth = 0.6;
  for (let k = 0; k <= last; k++) {
    for (const share of [0.35, 0.7]) {
      ctx.beginPath();
      for (let i = 0; i <= 360; i++) {
        const angle = (i / 360) * TURN;
        const inner = edgeAt(s, k - 1, angle);
        const r = s.radius * (inner + (edgeAt(s, k, angle) - inner) * share);
        ctx.lineTo(s.cx + r * Math.cos(angle), s.cy + r * Math.sin(angle));
      }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = edge(c);
  ctx.lineWidth = 1;
  for (let k = 0; k < last; k++) {
    ringPath(ctx, s, k);
    ctx.stroke();
  }
  // Cracks between the wedges
  for (const wedge of s.wedges) {
    const r = s.radius * edgeAt(s, last, wedge.from);
    ctx.beginPath();
    ctx.moveTo(s.cx + s.radius * PITH * Math.cos(wedge.from), s.cy + s.radius * PITH * Math.sin(wedge.from));
    ctx.lineTo(s.cx + r * Math.cos(wedge.from), s.cy + r * Math.sin(wedge.from));
    ctx.stroke();
  }
  // The pith, in the cracks' colour, over where they meet
  ctx.beginPath();
  ctx.arc(s.cx, s.cy, s.radius * PITH, 0, TURN);
  ctx.fillStyle = edge(c);
  ctx.fill();
  const picked = pickedIn(s);
  for (const [band, strong] of [
    [hovered, false],
    [picked, true],
  ]) {
    if (!band) continue;
    bandPath(ctx, s, band);
    // A wash of the text colour, which stands out from wood of any hue
    ctx.globalAlpha = strong ? 0.35 : 0.2;
    ctx.fillStyle = c.fg;
    ctx.fill();
    ctx.globalAlpha = strong ? 1 : 0.6;
    ctx.strokeStyle = c.fg;
    ctx.lineWidth = strong ? 2 : 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // The folders' names round the bark, a name that would cover another
  // moved further out
  ctx.font = `500 12px ${c.font}`;
  ctx.textBaseline = "middle";
  const placed = [];
  for (const wedge of s.wedges) {
    const cos = Math.cos(wedge.mid);
    const align = cos > 0.25 ? "left" : cos < -0.25 ? "right" : "center";
    const width = ctx.measureText(wedge.label).width;
    let box;
    for (let r = s.radius + 18, tries = 0; tries < 6; r += 15, tries++) {
      const x = s.cx + r * Math.cos(wedge.mid);
      const y = s.cy + r * Math.sin(wedge.mid);
      const left = align === "left" ? x : align === "right" ? x - width : x - width / 2;
      box = { x, y, left, right: left + width, top: y - 8, bottom: y + 8 };
      const clash = placed.some(
        (o) => box.left < o.right + 6 && o.left < box.right + 6 && box.top < o.bottom && o.top < box.bottom
      );
      if (!clash) break;
    }
    placed.push(box);
    ctx.textAlign = align;
    const chosen = picked?.wedge.key === wedge.key || hovered?.wedge.key === wedge.key;
    ctx.fillStyle = chosen ? c.fg : c.muted;
    ctx.fillText(wedge.label, box.x, box.y);
  }
}

// The band under a point on the canvas, or null
function bandAt(s, x, y) {
  const dx = x - s.cx;
  const dy = y - s.cy;
  const angle = Math.atan2(dy, dx);
  const r = Math.hypot(dx, dy) / s.radius;
  const last = s.rings.length - 1;
  if (r < PITH || r > edgeAt(s, last, angle)) return null;
  // By the wedge's own rings, so it's never one with nothing in it
  const wedge = wedgeAt(s, angle);
  let k = 0;
  while (k < last && r > ownEdge(wedge, k)) k++;
  return wedge.counts[k] > 0 ? { wedge, k } : null;
}

// The band between a wedge's own edges, as it really is
function bandPath(ctx, s, { wedge, k }) {
  ctx.beginPath();
  ctx.arc(s.cx, s.cy, s.radius * ownEdge(wedge, k), wedge.from, wedge.to);
  ctx.arc(s.cx, s.cy, s.radius * ownEdge(wedge, k - 1), wedge.to, wedge.from, true);
  ctx.closePath();
}

// A band is kept as its folder and when its ring starts, since both the
// wedges and the rings are worked out afresh as more is read
const refTo = (s, band) => band && { key: band.wedge.key, start: s.rings[band.k].start };
function find(s, ref) {
  if (!ref) return null;
  const wedge = s.wedges.find((w) => w.key === ref.key);
  const k = s.rings.findIndex((ring) => ring.start === ref.start);
  return wedge && k !== -1 ? { wedge, k } : null;
}
const pickedIn = (s) => find(s, state.rings?.pick);

// What a ring is called, by how long it is
const say = (options, date) => new Intl.DateTimeFormat(undefined, options).format(new Date(date));
function ringName(unit, ring) {
  const thisYear = new Date(ring.start).getFullYear() === new Date().getFullYear();
  const year = thisYear ? {} : { year: "numeric" };
  switch (unit) {
    case "six hours":
      return `${say({ weekday: "short", day: "numeric", month: "short", ...year }, ring.start)}, ${say({ timeStyle: "short" }, ring.start)} to ${say({ timeStyle: "short" }, ring.end)}`;
    case "day":
      return say({ weekday: "long", day: "numeric", month: "long", ...year }, ring.start);
    case "week":
      return `The week of ${say({ day: "numeric", month: "long", ...year }, ring.start)}`;
    case "month":
      return say({ month: "long", year: "numeric" }, ring.start);
    case "quarter":
      return `${say({ month: "long" }, ring.start)} to ${say({ month: "long", year: "numeric" }, ring.end - 1)}`;
    case "year":
      return say({ year: "numeric" }, ring.start);
    default:
      return `${say({ year: "numeric" }, ring.start)} to ${say({ year: "numeric" }, ring.end - 1)}`;
  }
}

const UNIT_NAMES = {
  "six hours": "six hours",
  day: "a day",
  week: "a week",
  month: "a month",
  quarter: "three months",
  year: "a year",
};

const number = (n) => n.toLocaleString();

// Opens a commit in the history
function showCommit(hash) {
  setView("history");
  selectCommit(hash);
  revealSelectedCommit();
}

function progress(rings) {
  if (rings.unread === 0) return null;
  const done = rings.files.length - rings.unread;
  return p({ class: "graft-rings__progress" }, [
    spinner(),
    `Reading the history of ${number(done)} of ${number(rings.files.length)} files…`,
  ]);
}

function overview(t, rings) {
  const lines = rings.files.reduce((sum, file) => sum + file.lines, 0);
  const firstRing = t.wedges.reduce((sum, wedge) => sum + (wedge.counts[0] ?? 0), 0);
  const counted = t.wedges.reduce((sum, wedge) => sum + wedge.counts.reduce((a, b) => a + b, 0), 0);
  const unit = t.unit === "years" ? `${t.years} years` : UNIT_NAMES[t.unit];
  return [
    h2({ class: "graft-rings__title" }, "Rings"),
    p(
      `Each wedge is a folder, sized by its lines today. Each ring is ${unit}, from the first commit in the middle to the latest at the bark. The more of today's lines were written in a ring's time, the thicker it is.`
    ),
    div({ class: "graft-rings__figure" }, [
      span({ class: "graft-rings__label" }, "Lines today"),
      span({ class: "graft-rings__number" }, number(lines)),
    ]),
    counted > 0
      ? div({ class: "graft-rings__figure" }, [
          span({ class: "graft-rings__label" }, "Still there from the first ring"),
          span({ class: "graft-rings__number" }, `${Math.round((firstRing / counted) * 100)}%`),
        ])
      : null,
    p({ class: "graft-rings__hint" }, "Point at a ring for what was written then. Click it to keep it here."),
  ];
}

function bandDetails(t, band) {
  const { wedge, k } = band;
  const total = wedge.counts.reduce((a, b) => a + b, 0);
  // Newest first
  const time = (hash) => t.commits[hash]?.time ?? 0;
  const commits = Object.entries(wedge.wrote[k]).sort((a, b) => time(b[0]) - time(a[0]));
  const known = new Map(state.commits.map((commit) => [commit.hash, commit]));
  return [
    h2({ class: "graft-rings__title" }, wedge.label),
    span({ class: "graft-rings__label" }, ringName(t.unit, t.rings[k])),
    div({ class: "graft-rings__figure" }, [
      span({ class: "graft-rings__number" }, `${number(wedge.counts[k])} ${wedge.counts[k] === 1 ? "line" : "lines"}`),
      total > 0
        ? span(
            { class: "graft-rings__muted" },
            `${Math.round((wedge.counts[k] / total) * 100)}% of ${wedge.label} today was written then`
          )
        : null,
    ]),
    commits.length > 0
      ? ul(
          { class: "graft-rings__commits" },
          commits.map(([hash, lines]) => {
            const commit = known.get(hash);
            // When, the whole subject, which the panel may cut short, who,
            // and how much of it is left
            const { summary = "", author = "" } = t.commits[hash] ?? {};
            const title = [
              time(hash) ? friendlyDate(new Date(time(hash))) : null,
              summary,
              author,
              `${number(lines)} ${lines === 1 ? "line" : "lines"} still here`,
            ]
              .filter(Boolean)
              .join("\n");
            const about = [
              commit ? code({ class: "graft-rings__hash" }, commit.shortHash) : null,
              span({ class: "graft-rings__subject" }, summary),
              span({ class: "graft-rings__lines" }, number(lines)),
            ];
            return li(
              commit
                ? button(
                    {
                      variant: "ghost",
                      class: "graft-rings__commit",
                      title: `${title}\nClick to show it in the history`,
                      onclick: () => showCommit(hash),
                    },
                    about
                  )
                : div({ class: "graft-rings__commit", title }, about)
            );
          })
        )
      : p({ class: "graft-rings__muted" }, "Nothing from then is left here."),
  ];
}

// The panel beside the trunk, for the band clicked on, or else the one
// pointed at, or else the whole trunk
function sideFor(t, rings, s) {
  if (t.rings.length === 0) return [h2({ class: "graft-rings__title" }, "Rings"), progress(rings)];
  const band = s && (pickedIn(s) ?? find(s, pointed));
  return [band ? bandDetails(t, band) : overview(t, rings), progress(rings)].flat();
}

// The band pointed at, as { key, start }, in the tab it was pointed at in
let pointed = null;
let pointedIn = null;

export function ringsView() {
  // Reads the history, if the last commit has changed since it was last read
  queueMicrotask(() => loadRings());
  const rings = state.rings;
  if (!rings || rings.files === null) {
    return p({ class: "graft-empty" }, [spinner(), " Reading the files…"]);
  }
  if (rings.error) return p({ class: "graft-empty" }, `Couldn't read the files: ${rings.error}`);
  if (rings.head === null) return p({ class: "graft-empty" }, "There are no commits yet.");
  if (rings.files.length === 0) return p({ class: "graft-empty" }, "There are no text files in the last commit.");
  const t = current();
  if (pointedIn !== rings) pointed = null;
  pointedIn = rings;
  return div({ class: "graft-rings" }, [
    div({ class: "graft-rings__trunk" }, [
      el("canvas", {
        // An id, so the window gives it back the focus after a redraw
        id: "graft-rings-canvas",
        class: "graft-rings__canvas",
        tabindex: "0",
        role: "img",
        "aria-label": "The repository's folders as wedges of a tree trunk, and when their lines were written as rings",
        onpointermove: (event) => mine(event) && setHovered(bandOf(event)),
        onpointerleave: (event) => mine(event) && setHovered(null),
        onclick: (event) => mine(event) && pickRing(refTo(drawn.s, bandOf(event))),
        onkeydown: (event) => mine(event) && keys(event),
      }),
    ]),
    div({ class: "graft-rings__side graft-scroll", "data-scroll": "rings" }, sideFor(t, rings, null).filter(Boolean)),
  ]);
}

// What the canvas was last drawn with
let drawn = null;

// Draws the trunk once the view is on the page, and again when it's resized
// (called by render in src/main.js)
export function drawRings() {
  // Nothing drawn belongs to this canvas until it's drawn on
  drawn = null;
  const canvas = document.querySelector(".graft-rings__canvas");
  if (!canvas) return;
  const t = current();
  if (!t || t.rings.length === 0) return;
  const box = canvas.getBoundingClientRect();
  const ratio = devicePixelRatio || 1;
  canvas.width = Math.round(box.width * ratio);
  canvas.height = Math.round(box.height * ratio);
  const s = shape(t, box.width, box.height);
  drawn = { canvas, s, t };
  paint(canvas, s);
  refreshSide();
  watchSize(canvas);
}

// The trunk is painted again straight away when the colours change: a palette
// or mode chosen in Settings (src/theme.js swaps the style sheet in <head> and
// sets data-theme), or the system going light or dark
function repaint() {
  if (drawn?.canvas.isConnected) paint(drawn.canvas, drawn.s);
}
let repainting = false;
function repaintSoon() {
  if (repainting) return;
  repainting = true;
  requestAnimationFrame(() => {
    repainting = false;
    repaint();
  });
}
new MutationObserver(repaintSoon).observe(document.head, { childList: true, subtree: true, characterData: true });
new MutationObserver(repaintSoon).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaintSoon);

// Each redraw of the window makes a new canvas, which is watched instead
let watcher = null;
let watched = null;
function watchSize(canvas) {
  if (watched === canvas) return;
  watcher ??= new ResizeObserver(() => requestAnimationFrame(drawRings));
  watcher.disconnect();
  watcher.observe(canvas);
  watched = canvas;
}

function refreshSide() {
  const side = document.querySelector(".graft-rings__side");
  if (!side || !drawn) return;
  side.replaceChildren(
    ...sideFor(drawn.t, state.rings, drawn.s)
      .filter(Boolean)
      .map((child) => child.render())
  );
}

function bandOf(event) {
  if (!drawn) return null;
  const box = drawn.canvas.getBoundingClientRect();
  return bandAt(drawn.s, event.clientX - box.left, event.clientY - box.top);
}

function setHovered(band) {
  if (!drawn) return;
  const ref = refTo(drawn.s, band);
  if (ref?.key === pointed?.key && ref?.start === pointed?.start) return;
  pointed = ref;
  paint(drawn.canvas, drawn.s);
  refreshSide();
}

// Whether an event is on the canvas last drawn on, and not one from before a
// redraw or from another tab
const mine = (event) => drawn?.canvas === event.currentTarget;

// With the trunk focused, ← and → go round the wedges, ↑ and ↓ out and in
// through the rings, ↩ keeps one in the panel and Escape lets go
function keys(event) {
  if (!drawn) return;
  const { s } = drawn;
  const from = find(s, pointed) ?? pickedIn(s) ?? outermost(s);
  if (!from) return;
  const w = s.wedges.findIndex((wedge) => wedge.key === from.wedge.key);
  const moves = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  if (event.key in moves) {
    // Only to rings with lines in them
    const [dw, dk] = moves[event.key];
    const wedge = s.wedges[(w + dw + s.wedges.length) % s.wedges.length];
    let k = dk === 0 ? filled(wedge, from.k) : from.k + dk;
    while (k != null && k >= 0 && k < s.rings.length && !(wedge.counts[k] > 0)) k += dk;
    if (k != null && wedge.counts[k] > 0) setHovered({ wedge, k });
  } else if (event.key === "Enter") {
    pickRing({ key: from.wedge.key, start: s.rings[from.k].start });
  } else if (event.key === "Escape") {
    pointed = null;
    pickRing(null);
  } else {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}
