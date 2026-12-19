// The Diff way of comparing pictures: the pixels that changed, in the accent
// colour, on the rest of the picture made grey and faint. The pictures are
// compared once (src/pixel-diff.js), and painted again on each redraw.

import { div, el, p } from "klods-js";

import { comparePixels, describeChange, nearChanged, paintPixels } from "../pixel-diff.js";

// The longest side vector pictures are drawn at, to be compared
const VECTOR_SIZE = 1024;
// How far the halo round changed pixels reaches, as a share of the picture's
// longest side, so it still shows when the picture is shrunk to fit
const HALO = 1 / 200;

export function pixelDiff(before, after, vector) {
  const ready = compared?.key === keyOf(before.url, after.url) ? compared : null;
  return [
    div(
      { class: "graft-checkerboard graft-pixel-diff" },
      el("canvas", {
        class: "graft-pixel-diff__canvas",
        role: "img",
        "aria-label": "The pixels that changed, highlighted",
        "data-before": before.url,
        "data-after": after.url,
        "data-vector": vector ? "true" : undefined,
        // Shown once it's painted
        hidden: true,
      })
    ),
    p({ class: "graft-pixel-diff__summary", "aria-live": "polite" }, ready?.summary ?? "Comparing…"),
  ];
}

const keyOf = (beforeUrl, afterUrl) => `${beforeUrl} ${afterUrl}`;

// The last pictures compared: { key, width, height, after, changed, near,
// summary },
// or { key, error }, and the key of the ones being compared
let compared = null;
let comparing = null;

// Paints the Diff view once it's on the page, comparing its pictures first if
// they're new (called by render in src/main.js)
export function drawPixelDiff() {
  const canvas = document.querySelector(".graft-pixel-diff__canvas");
  if (!canvas) return;
  const { before, after, vector } = canvas.dataset;
  const key = keyOf(before, after);
  if (compared?.key === key) return paint(canvas, compared);
  if (comparing === key) return;
  comparing = key;
  compare(before, after, vector === "true")
    .then(
      (result) => ({ key, ...result }),
      (error) => ({ key, error: String(error) })
    )
    .then((result) => {
      // Pictures chosen since then are being compared instead
      if (comparing !== key) return;
      comparing = null;
      compared = result;
      drawPixelDiff();
    });
}

async function loadPicture(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function compare(beforeUrl, afterUrl, vector) {
  const [before, after] = await Promise.all([loadPicture(beforeUrl), loadPicture(afterUrl)]);
  const sizeOf = (image) => ({ width: image.naturalWidth, height: image.naturalHeight });
  let width, height, place;
  if (vector) {
    // Both at one size, as in the other views, since they may have no size of
    // their own
    const w = after.naturalWidth || 300;
    const h = after.naturalHeight || 150;
    const scale = VECTOR_SIZE / Math.max(w, h);
    width = Math.round(w * scale);
    height = Math.round(h * scale);
    place = (ctx, image) => ctx.drawImage(image, 0, 0, width, height);
  } else {
    // Pictures of different sizes are lined up at the top left
    width = Math.max(before.naturalWidth, after.naturalWidth);
    height = Math.max(before.naturalHeight, after.naturalHeight);
    place = (ctx, image) => ctx.drawImage(image, 0, 0);
  }
  const pixelsOf = (image) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    place(ctx, image);
    return ctx.getImageData(0, 0, width, height).data;
  };
  const afterPixels = pixelsOf(after);
  const { changed, count } = comparePixels(pixelsOf(before), afterPixels);
  const total = width * height;
  const sizes = vector
    ? { before: { width, height }, after: { width, height } }
    : { before: sizeOf(before), after: sizeOf(after) };
  const near = nearChanged(changed, width, height, Math.max(2, Math.round(Math.max(width, height) * HALO)));
  return { width, height, after: afterPixels, changed, near, summary: describeChange({ count, total, ...sizes }) };
}

// The accent colour (the canvas's own colour, in the CSS) as red, green and
// blue, whatever form the browser gives it in
function highlightOf(canvas) {
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  probe.fillStyle = getComputedStyle(canvas).color;
  probe.fillRect(0, 0, 1, 1);
  return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

function paint(canvas, c) {
  const summary = canvas.closest(".graft-image-diff")?.querySelector(".graft-pixel-diff__summary");
  if (c.error) {
    if (summary) summary.textContent = "Graft couldn't compare these pictures.";
    return;
  }
  // Painted again only when the colour changes
  const highlight = highlightOf(canvas);
  if (c.painted?.highlight.join() !== highlight.join()) {
    c.painted = {
      highlight,
      image: new ImageData(paintPixels(c.after, c.changed, c.near, highlight), c.width, c.height),
    };
  }
  canvas.width = c.width;
  canvas.height = c.height;
  canvas.getContext("2d").putImageData(c.painted.image, 0, 0);
  canvas.hidden = false;
  if (summary) summary.textContent = c.summary;
}
