// The Diff way of comparing pictures: the pixels that changed, in the accent
// colour, on the rest of the picture made grey and faint. The pictures are
// compared in a worker (src/pixel-worker.js), once, and the painted canvas is
// put back into the page on each redraw, rather than painted again.

import { div, el, p, spinner } from "klods-js";

import { describeChange, recolour } from "../pixel-diff.js";

// The longest side vector pictures are drawn at, to be compared
const VECTOR_SIZE = 1024;
// How far the halo round changed pixels reaches, as a share of the picture's
// longest side, so it still shows when the picture is shrunk to fit
const HALO = 1 / 200;

const keyOf = ({ before, after }) => `${before} ${after}`;

const dataAttrs = ({ before, after, vector }) => ({
  "data-before": before,
  "data-after": after,
  "data-vector": vector,
});

// A stand-in, which drawPixelDiff swaps for the painted picture once it's ready
export function pixelDiff(before, after, vector) {
  return div(
    {
      class: "graft-pixel-diff",
      ...dataAttrs({ before: before.url, after: after.url, vector: vector ? "true" : undefined }),
    },
    p({ class: "graft-pixel-diff__summary" }, [spinner(), " Comparing…"])
  );
}

// The pictures compared, by their key, newest last: { element, canvas,
// changed, near, highlight }, or { element } if they couldn't be. Two, for
// the history's and the changes' pictures, and only while one is on screen.
const results = new Map();
const KEEP = 2;
const pending = new Set();

// Puts the Diff view's picture on the page, comparing the pictures first if
// they're new (called by render in src/main.js)
export function drawPixelDiff() {
  const spot = document.querySelector(".graft-pixel-diff");
  if (!spot) {
    // Nothing to keep them for
    results.clear();
    return;
  }
  const key = keyOf(spot.dataset);
  const result = results.get(key);
  if (result) return show(spot, result);
  if (pending.has(key)) return;
  pending.add(key);
  const dataset = { ...spot.dataset };
  compare(dataset.before, dataset.after, dataset.vector === "true", highlightOf(spot))
    .then(
      (compared) => made(dataset, compared),
      () => failed(dataset)
    )
    .then((result) => {
      pending.delete(key);
      if (!document.querySelector(".graft-pixel-diff")) return;
      results.set(key, result);
      while (results.size > KEEP) results.delete(results.keys().next().value);
      drawPixelDiff();
    });
}

function show(spot, result) {
  if (spot === result.element) return;
  spot.replaceWith(result.element);
  // Newest last, so it's the last to go
  const key = keyOf(spot.dataset);
  results.delete(key);
  results.set(key, result);
  if (!result.canvas) return;
  // Painted again only if the accent colour has changed since
  const highlight = highlightOf(result.element);
  if (highlight.join() === result.highlight.join()) return;
  const ctx = result.canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, result.canvas.width, result.canvas.height);
  recolour(image.data, result.changed, result.near, highlight);
  ctx.putImageData(image, 0, 0);
  result.highlight = highlight;
}

// The summary is said once, a moment after it's on the page, so screen
// readers announce it then, and not again each time it's put back
function summary(text) {
  const live = p({ class: "graft-pixel-diff__summary", "aria-live": "polite" }).render();
  requestAnimationFrame(() => (live.textContent = text));
  return live;
}

function made(dataset, { width, height, pixels, changed, near, highlight, text }) {
  const canvas = el("canvas", {
    class: "graft-pixel-diff__canvas",
    role: "img",
    "aria-label": "The pixels that changed, highlighted",
    width: String(width),
    height: String(height),
  }).render();
  canvas.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
  const picture = div({ class: "graft-checkerboard" }).render();
  picture.append(canvas);
  const element = div({ class: "graft-pixel-diff", ...dataAttrs(dataset) }).render();
  element.append(picture, summary(text));
  return { element, canvas, changed, near, highlight };
}

function failed(dataset) {
  const element = div({ class: "graft-pixel-diff", ...dataAttrs(dataset) }).render();
  element.append(summary("Graft couldn't compare these pictures."));
  return { element };
}

async function loadPicture(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function compare(beforeUrl, afterUrl, vector, highlight) {
  let before, after, width, height, sizes;
  if (vector) {
    // Both at one size, as in the other views, since they may have no size of
    // their own
    const [b, a] = await Promise.all([loadPicture(beforeUrl), loadPicture(afterUrl)]);
    const w = a.naturalWidth || 300;
    const h = a.naturalHeight || 150;
    const scale = VECTOR_SIZE / Math.max(w, h);
    width = Math.round(w * scale);
    height = Math.round(h * scale);
    const drawn = (image) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(image, 0, 0, width, height);
      return createImageBitmap(canvas);
    };
    [before, after] = await Promise.all([drawn(b), drawn(a)]);
    sizes = { before: { width, height }, after: { width, height } };
  } else {
    // Decoded off the window's thread too. Pictures of different sizes are
    // lined up at the top left.
    const bitmap = async (url) => createImageBitmap(await (await fetch(url)).blob());
    [before, after] = await Promise.all([bitmap(beforeUrl), bitmap(afterUrl)]);
    width = Math.max(before.width, after.width);
    height = Math.max(before.height, after.height);
    sizes = {
      before: { width: before.width, height: before.height },
      after: { width: after.width, height: after.height },
    };
  }
  const radius = Math.max(2, Math.round(Math.max(width, height) * HALO));
  const { pixels, changed, near, count } = await inWorker({ before, after, width, height, radius, highlight }, [
    before,
    after,
  ]);
  const text = describeChange({ count, total: width * height, ...sizes });
  return { width, height, pixels, changed, near, highlight, text };
}

// One worker, started the first time it's needed
let worker = null;
let lastId = 0;
const waiting = new Map();

function inWorker(message, transfer) {
  if (!worker) {
    worker = new Worker(new URL("../pixel-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const { resolve, reject } = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
  }
  const id = ++lastId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, ...message }, transfer);
  });
}

// The accent colour (the CSS gives it to .graft-pixel-diff as its colour) as
// red, green and blue, whatever form the browser gives it in
const rgbs = new Map();
function highlightOf(element) {
  const colour = getComputedStyle(element).color;
  if (!rgbs.has(colour)) {
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    probe.fillStyle = colour;
    probe.fillRect(0, 0, 1, 1);
    rgbs.set(colour, [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)]);
  }
  return rgbs.get(colour);
}
