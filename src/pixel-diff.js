// Which pixels changed between two pictures of the same size, given as RGBA
// bytes (a canvas's getImageData().data)

// Two pixels are the same if every channel is, or if both are see-through,
// whatever colour they'd be
export function comparePixels(before, after) {
  const changed = new Uint8Array(after.length / 4);
  let count = 0;
  for (let i = 0; i < changed.length; i++) {
    const at = i * 4;
    if (before[at + 3] === 0 && after[at + 3] === 0) continue;
    if (
      before[at] !== after[at] ||
      before[at + 1] !== after[at + 1] ||
      before[at + 2] !== after[at + 2] ||
      before[at + 3] !== after[at + 3]
    ) {
      changed[i] = 1;
      count++;
    }
  }
  return { changed, count };
}

// The pixels within `radius` of a changed one, across, down or diagonally,
// so a lone changed pixel can be given a halo big enough to find
export function nearChanged(changed, width, height, radius) {
  // Each pass marks a pixel if one within radius of it along a row (then a
  // column) is marked, counting with running totals
  const spread = (from, length, count, step, stride) => {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < count; line++) {
      const start = line * stride;
      let marked = 0;
      for (let i = 0; i < Math.min(radius, length); i++) marked += from[start + i * step];
      for (let i = 0; i < length; i++) {
        if (i + radius < length) marked += from[start + (i + radius) * step];
        if (i - radius - 1 >= 0) marked -= from[start + (i - radius - 1) * step];
        to[start + i * step] = marked > 0 ? 1 : 0;
      }
    }
    return to;
  };
  return spread(spread(changed, width, height, 1, width), height, width, width, 1);
}

// What the Diff view shows: the changed pixels in the highlight colour
// ([r, g, b]), with a fainter halo of it around them (`near`), on the rest of
// the picture made grey and faint, so there's something to find them by
export function paintPixels(after, changed, near, highlight) {
  const out = new Uint8ClampedArray(after.length);
  for (let i = 0; i < changed.length; i++) {
    const at = i * 4;
    if (changed[i] || near[i]) {
      out.set(highlight, at);
      out[at + 3] = changed[i] ? 255 : 96;
      continue;
    }
    const grey = Math.round(0.2126 * after[at] + 0.7152 * after[at + 1] + 0.0722 * after[at + 2]);
    out[at] = out[at + 1] = out[at + 2] = grey;
    out[at + 3] = Math.round(after[at + 3] * 0.35);
  }
  return out;
}

// Changes the highlight colour of pixels painted by paintPixels, keeping how
// see-through each is
export function recolour(pixels, changed, near, highlight) {
  for (let i = 0; i < changed.length; i++) {
    if (changed[i] || near[i]) pixels.set(highlight, i * 4);
  }
  return pixels;
}

// "1,204 pixels changed (2.4%)", saying so when the sizes differ too
export function describeChange({ count, total, before, after }, { locale } = {}) {
  const number = new Intl.NumberFormat(locale);
  let text;
  if (count === 0) text = "No pixels changed";
  else {
    const share = count / total;
    const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
    // Never 0% or 100% when some pixels did or didn't change
    let shown = percent.format(share);
    if (share < 0.001) shown = `under ${percent.format(0.001)}`;
    else if (count < total && shown === percent.format(1)) shown = `over ${percent.format(0.999)}`;
    text = `${number.format(count)} ${count === 1 ? "pixel" : "pixels"} changed (${shown})`;
  }
  if (before.width === after.width && before.height === after.height) return text;
  const size = ({ width, height }) => `${number.format(width)} × ${number.format(height)}`;
  return `${text}. It was ${size(before)} and is now ${size(after)}, lined up at the top left`;
}
