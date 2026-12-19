// Compares two pictures for the Diff view (src/views/pixel-diff.js) away from
// the window's own thread, so big ones don't hold it up. It's handed both as
// ImageBitmaps, and hands back the picture painted (src/pixel-diff.js) and
// which pixels are highlighted, to recolour them by.

import { comparePixels, nearChanged, paintPixels } from "./pixel-diff.js";

self.onmessage = ({ data: { id, before, after, width, height, radius, highlight } }) => {
  try {
    const pixelsOf = (bitmap) => {
      const ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return ctx.getImageData(0, 0, width, height).data;
    };
    const afterPixels = pixelsOf(after);
    const { changed, count } = comparePixels(pixelsOf(before), afterPixels);
    const near = nearChanged(changed, width, height, radius);
    const pixels = paintPixels(afterPixels, changed, near, highlight);
    self.postMessage({ id, pixels, changed, near, count }, [pixels.buffer, changed.buffer, near.buffer]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
