// Graft puts lists back where they were scrolled to after each redraw, and
// scrolls the selected commit into view. Those scroll events aren't the user
// scrolling, so they're kept from klods' menus, which close when the page
// scrolls: a right-click selects the row, which redraws the window, just as
// its menu opens. Whatever else the list does when it scrolls has to be done
// by whoever scrolls it (like showRowsInView in the history).

const placed = new WeakMap();

// Scrolls el to top, quietly
export function scrollQuietly(el, top) {
  const before = el.scrollTop;
  el.scrollTop = top;
  // Only a change makes a scroll event
  if (el.scrollTop !== before) placed.set(el, el.scrollTop);
}

// The scroll event comes a frame later. If the list is still where it was
// put, it's ours; anything else is the user's. Listening on the window, as
// it's caught on its way down, stops it before it reaches the document,
// where klods listens.
window.addEventListener(
  "scroll",
  (event) => {
    const el = event.target;
    if (!placed.has(el)) return;
    const ours = placed.get(el) === el.scrollTop;
    placed.delete(el);
    if (ours) event.stopImmediatePropagation();
  },
  true
);
