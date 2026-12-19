// The bar along the bottom: what git is doing, with a spinner, or how the last
// thing went. Clicking it lists what git has done in this tab lately.

import {
  checkCircleIcon,
  closeModal,
  dangerCircleIcon,
  div,
  li,
  modal,
  modalBody,
  modalClose,
  modalHeader,
  modalPanel,
  modalTitle,
  openModal,
  p,
  pre,
  span,
  spinner,
  statusBar as bar,
  statusBarItem,
  ul,
  warningIcon,
} from "klods-js";

import { recent } from "../activity.js";
import { state } from "../app.js";
import { friendlyDate, fullDate } from "../dates.js";
import { shortcutLabel } from "../keys.js";

const MARKS = {
  done: [checkCircleIcon, "Done"],
  warning: [warningIcon, "Stopped"],
  failed: [dangerCircleIcon, "Failed"],
};

function mark(entry) {
  if (entry.state === "working") return spinner();
  const [icon, name] = MARKS[entry.state];
  return span({ class: "graft-activity__mark", title: name }, icon({ size: "small", label: name }));
}

const dateOf = (entry) => entry.finished ?? entry.started;

function when(entry) {
  return span({ class: "graft-activity__when", title: fullDate(dateOf(entry)) }, friendlyDate(dateOf(entry)));
}

// Screen readers hear what git is doing and how it went from a live region
// that stays put, since the bar itself is drawn afresh on every change
let live = null;
function announce(text) {
  if (!live) {
    live = div({ class: "klods-sr-only", role: "status", "aria-live": "polite" }).render(document.body);
  }
  if (live.textContent !== text) live.textContent = text;
}

export function statusBar() {
  const last = recent(state.activity).at(-1);
  announce(last?.text ?? "");
  return bar({ class: "graft-status-bar" }, [
    statusBarItem(
      {
        button: true,
        grow: true,
        icon: last ? mark(last) : undefined,
        class: last && `graft-activity--${last.state}`,
        // The whole text, which may not fit in the bar
        title: [last?.text, `Show what git has done here lately (${shortcutLabel("A", { shift: true })})`]
          .filter(Boolean)
          .join("\n\n"),
        "aria-haspopup": "dialog",
        disabled: !last,
        onclick: openActivity,
      },
      last?.text ?? "Nothing done here lately"
    ),
    last?.finished ? statusBarItem({ title: fullDate(dateOf(last)) }, friendlyDate(dateOf(last))) : null,
  ]);
}

function entryView(entry) {
  return li({ class: ["graft-activity__entry", `graft-activity--${entry.state}`] }, [
    mark(entry),
    div({ class: "graft-activity__text" }, [
      p(entry.text),
      // Git's own message when something went wrong
      entry.detail ? pre({ class: "graft-activity__more" }, entry.detail) : null,
    ]),
    when(entry),
  ]);
}

// The open list, which the window updates on every redraw (src/main.js), so
// it keeps up as git finishes things, and follows a switch to another tab. A
// tab with no repository, or nothing left to show, closes it.
let list = null;

export function refreshActivity() {
  if (!list?.isConnected) return;
  const shown = recent(state.activity);
  if (!state.repo || shown.length === 0) return closeModal(list);
  list.replaceChildren(...shown.reverse().map((entry) => entryView(entry).render()));
}

// Newest first. The menu's shortcut gets here even while another dialog is
// open, so it waits until that's closed.
export function openActivity() {
  if (!state.repo || recent(state.activity).length === 0 || document.querySelector("dialog[open]")) return;
  const dialog = modal({ class: "graft-activity", onclose: (event) => event.target.remove() }, [
    modalPanel([
      modalHeader([modalTitle("Recent activity"), modalClose()]),
      modalBody(ul({ class: "graft-activity__list" })),
    ]),
  ]).render(document.body);
  list = dialog.querySelector(".graft-activity__list");
  refreshActivity();
  openModal(dialog);
}
