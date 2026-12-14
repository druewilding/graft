// Graft's icons, drawn like klods' own (src/icons.ts in klods-js): a 16 × 16
// grid of 1.5 lines in currentColor, inside a klods-icon span. They could
// join klods' icons later.

import { el, raw } from "klods-js";

function makeIcon(paths) {
  return ({ size = 20, label } = {}) =>
    el(
      "span",
      { class: "klods-icon", ...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" }) },
      raw(
        `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`
      )
    );
}

export const branchIcon = makeIcon(
  '<circle cx="4" cy="3.5" r="1.75"/><circle cx="4" cy="12.5" r="1.75"/><circle cx="11" cy="4.5" r="1.75"/><path d="M4 5.25v5.5"/><path d="M11 6.25c0 2.5-7 2-7 4.5"/>'
);

export const newBranchIcon = makeIcon(
  '<circle cx="4" cy="3.5" r="1.75"/><circle cx="4" cy="12.5" r="1.75"/><circle cx="10.5" cy="4.5" r="1.75"/><path d="M4 5.25v5.5"/><path d="M10.5 6.25c0 2.5-6.5 2-6.5 4.5"/><path d="M12.5 9.5v5M10 12h5"/>'
);

// Dashed, because fetching only looks: nothing changes in your branches
export const fetchIcon = makeIcon(
  '<path d="M8 2v7.5" stroke-dasharray="1.6 1.6"/><path d="M5 8.5l3 3 3-3"/><path d="M3 14h10"/>'
);

export const pullIcon = makeIcon(
  '<path d="M8 2v8.5"/><path d="M4.75 7.25L8 10.5l3.25-3.25"/><path d="M2.5 10.5v3h11v-3"/>'
);

export const pushIcon = makeIcon(
  '<path d="M8 10.5V2"/><path d="M4.75 5.25L8 2l3.25 3.25"/><path d="M2.5 10.5v3h11v-3"/>'
);

export const folderIcon = makeIcon(
  '<path d="M2 4.25c0-.55.45-1 1-1h3.25L7.75 5H13c.55 0 1 .45 1 1v6.75c0 .55-.45 1-1 1H3c-.55 0-1-.45-1-1z"/>'
);

export const chevronIcon = makeIcon('<path d="M4 6l4 4 4-4"/>');
