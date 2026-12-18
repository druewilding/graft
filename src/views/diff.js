// One file's changes: lines of text, or a picture before and after

import { button, div, el, figcaption, figure, img, p, segmented, span } from "klods-js";

import { prefs, setImageMode } from "../app.js";
import { fileSize } from "../bytes.js";

const IMAGE_MODES = [
  { label: "Side by side", value: "side-by-side" },
  { label: "Swipe", value: "swipe" },
  { label: "Onion skin", value: "onion-skin" },
];

// Adds the picture's size, in pixels and bytes, to its caption once it's
// loaded: "After · 1200 × 630 (84.2 kB)"
function picture({ url, size }, caption) {
  const showSize = (event) => {
    const image = event.target;
    const figcaption = image.closest("figure")?.querySelector("figcaption");
    if (figcaption) {
      figcaption.textContent += ` · ${image.naturalWidth} × ${image.naturalHeight} (${fileSize(size)})`;
    }
  };
  return figure({ class: "graft-picture" }, [
    div({ class: "graft-checkerboard" }, img({ src: url, alt: caption, onload: showSize })),
    figcaption(caption),
  ]);
}

// A slider that sets a CSS variable on the pictures it controls, without
// redrawing anything
function slider(label, variable, value) {
  return el("input", {
    type: "range",
    min: "0",
    max: "100",
    value: String(value),
    class: "graft-slider",
    "aria-label": label,
    oninput: (event) => {
      event.target.closest(".graft-image-diff").style.setProperty(variable, `${event.target.value}%`);
    },
  });
}

function stacked(before, after, mode) {
  return div({ class: "graft-checkerboard graft-stack" }, [
    img({ src: before.url, alt: "Before", class: "graft-stack__before" }),
    img({ src: after.url, alt: "After", class: `graft-stack__after graft-stack__after--${mode}` }),
    mode === "swipe" ? div({ class: "graft-stack__divider", "aria-hidden": "true" }) : null,
  ]);
}

function imageDiff({ before, after, vector }) {
  if (!before && !after) return p({ class: "graft-empty" }, "Graft couldn't load this picture.");
  const single = ["graft-image-diff graft-scroll", vector && "graft-image-diff--vector"];
  if (!after) return div({ class: single }, picture(before, "Deleted"));
  if (!before) return div({ class: single }, picture(after, "New"));

  const mode = prefs.imageMode;
  let view;
  if (mode === "swipe") {
    view = [stacked(before, after, "swipe"), slider("Swipe between before and after", "--graft-swipe", 50)];
  } else if (mode === "onion-skin") {
    view = [stacked(before, after, "onion-skin"), slider("How much of after shows through", "--graft-onion", 50)];
  } else {
    view = div({ class: "graft-side-by-side" }, [picture(before, "Before"), picture(after, "After")]);
  }

  return div(
    {
      class: ["graft-image-diff graft-scroll", vector && "graft-image-diff--vector"],
      style: "--graft-swipe: 50%; --graft-onion: 50%",
    },
    [
      segmented({
        name: "graft-image-mode",
        label: "How to compare the pictures",
        options: IMAGE_MODES,
        value: mode,
        onchange: (event) => setImageMode(event.target.value),
      }),
      view,
    ]
  );
}

// `staging`, in the changes, lets lines be chosen by their numbers and
// staged, unstaged or discarded, a hunk or a few lines at a time:
// { hunks, staged, busy, choose(i, event), drag(i), stage(hunk), discard(hunk) }
export function fileDiff(diff, { scrollKey, empty, staging = null }) {
  if (!diff) return p({ class: "graft-empty" }, empty);
  if (diff.error) return p({ class: "graft-empty" }, diff.error);
  if (diff.image) return imageDiff(diff.image);
  if (diff.binary) return p({ class: "graft-empty" }, "This is a binary file, so there's no text to compare.");
  if (diff.lines.length === 0) {
    return p({ class: "graft-empty" }, "No changes to the text (perhaps only its permissions changed).");
  }
  const byHeader = new Map(staging?.hunks.map((hunk) => [hunk.header, hunk]));
  const chosen = new Set(staging?.hunks.flatMap((hunk) => hunk.chosen));
  return div(
    { class: ["graft-diff graft-scroll", staging && "graft-diff--staging"], "data-scroll": scrollKey },
    diff.lines.map((line, i) => {
      if (line.type === "hunk" && byHeader.has(i)) return hunkHeader(line, byHeader.get(i), staging);
      const changed = staging && (line.type === "add" || line.type === "delete");
      const number = (n) =>
        span(
          {
            class: "graft-diff__number",
            ...(changed && {
              onmousedown: (event) => {
                if (event.button !== 0) return;
                // Not the start of choosing text
                event.preventDefault();
                staging.choose(i, event);
              },
              onmouseenter: (event) => {
                if (event.buttons & 1) staging.drag(i);
              },
            }),
          },
          n ?? ""
        );
      return div(
        {
          class: [
            `graft-diff__line graft-diff__line--${line.type}`,
            changed && "graft-diff__line--choosable",
            chosen.has(i) && "graft-diff__line--chosen",
          ],
        },
        [number(line.oldLine), number(line.newLine), span({ class: "graft-diff__text" }, line.text)]
      );
    })
  );
}

// Space and ↩ on a focused button press it, rather than doing what they do
// elsewhere in the changes (staging the selected files)
export const pressOnly = (event) => {
  if (event.key === " " || event.key === "Enter") event.stopPropagation();
};

// A hunk's header, with a button to stage (or unstage) it, or just the lines
// chosen in it
function hunkHeader(line, hunk, { staged, busy, stage, discard }) {
  const verb = staged ? "Unstage" : "Stage";
  const n = hunk.chosen.length;
  const what = n === 0 ? "hunk" : n === 1 ? "line" : `${n} lines`;
  return div({ class: "graft-diff__line graft-diff__line--hunk" }, [
    span({ class: "graft-diff__text" }, line.text),
    span({ class: "graft-diff__actions" }, [
      // Staged lines are unstaged before they're discarded
      staged
        ? null
        : button(
            {
              class: "graft-diff__stage",
              variant: "ghost",
              disabled: busy,
              onclick: () => discard(hunk.header),
              onkeydown: pressOnly,
            },
            `Discard ${what}…`
          ),
      button(
        {
          class: "graft-diff__stage",
          variant: n > 0 ? "primary" : "default",
          disabled: busy,
          onclick: () => stage(hunk.header),
          onkeydown: pressOnly,
        },
        `${verb} ${what}`
      ),
    ]),
  ]);
}
