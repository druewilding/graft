// One file's changes: lines of text, or a picture before and after

import { div, el, figcaption, figure, img, p, segmented, span } from "klods-js";

import { prefs, setImageMode } from "../app.js";

const IMAGE_MODES = [
  { label: "Side by side", value: "side-by-side" },
  { label: "Swipe", value: "swipe" },
  { label: "Onion skin", value: "onion-skin" },
];

// Adds the picture's size to its caption once it's loaded
function picture(url, caption) {
  return figure({ class: "graft-picture" }, [
    div({ class: "graft-checkerboard" }, img({ src: url, alt: caption, onload: showSize })),
    figcaption(caption),
  ]);
}

function showSize(event) {
  const image = event.target;
  const caption = image.closest("figure")?.querySelector("figcaption");
  if (caption) caption.textContent += ` · ${image.naturalWidth} × ${image.naturalHeight}`;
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
    img({ src: before, alt: "Before", class: "graft-stack__before" }),
    img({ src: after, alt: "After", class: `graft-stack__after graft-stack__after--${mode}` }),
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

export function fileDiff(diff, { scrollKey, empty }) {
  if (!diff) return p({ class: "graft-empty" }, empty);
  if (diff.error) return p({ class: "graft-empty" }, diff.error);
  if (diff.image) return imageDiff(diff.image);
  if (diff.binary) return p({ class: "graft-empty" }, "This is a binary file, so there's no text to compare.");
  if (diff.lines.length === 0) {
    return p({ class: "graft-empty" }, "No changes to the text (perhaps only its permissions changed).");
  }
  return div(
    { class: "graft-diff graft-scroll", "data-scroll": scrollKey },
    diff.lines.map((line) =>
      div({ class: `graft-diff__line graft-diff__line--${line.type}` }, [
        span({ class: "graft-diff__number" }, line.oldLine ?? ""),
        span({ class: "graft-diff__number" }, line.newLine ?? ""),
        span({ class: "graft-diff__text" }, line.text),
      ])
    )
  );
}
