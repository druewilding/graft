// The bar along the bottom: what git is doing, with a spinner, or how the last
// thing went. Clicking it lists what git has done in this tab lately.

import {
  button,
  checkCircleIcon,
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
  ul,
  warningIcon,
} from "klods-js";

import { state } from "../app.js";
import { friendlyDate, fullDate } from "../dates.js";

const MARKS = {
  done: [checkCircleIcon, "Done"],
  warning: [warningIcon, "Stopped"],
  failed: [dangerCircleIcon, "Failed"],
};

export function spinner() {
  return span({ class: "graft-spinner", "aria-hidden": "true" });
}

function mark(entry) {
  if (entry.state === "working") return spinner();
  const [icon, name] = MARKS[entry.state];
  return span({ class: "graft-activity__mark", title: name }, icon({ size: "small", label: name }));
}

function when(entry) {
  const date = entry.finished ?? entry.started;
  return span({ class: "graft-activity__when", title: fullDate(date) }, friendlyDate(date));
}

export function statusBar() {
  const last = state.activity.at(-1);
  return div({ class: "graft-status-bar" }, [
    button(
      {
        variant: "ghost",
        class: ["graft-status", last && `graft-activity--${last.state}`],
        role: "status",
        title: "What git has done here lately",
        disabled: !last,
        onclick: openActivity,
      },
      last
        ? [mark(last), span({ class: "graft-status__text" }, last.text), last.finished ? when(last) : null]
        : span({ class: "graft-status__text" }, "Nothing done here yet")
    ),
  ]);
}

// Newest first. It shows what was there when it opened.
export function openActivity() {
  if (state.activity.length === 0 || document.querySelector(".graft-activity")) return;
  const entries = [...state.activity].reverse();
  const dialog = modal({ class: "graft-activity", onclose: (event) => event.target.remove() }, [
    modalPanel([
      modalHeader([modalTitle("Recent activity"), modalClose()]),
      modalBody(
        ul(
          { class: "graft-activity__list" },
          entries.map((entry) =>
            li({ class: ["graft-activity__entry", `graft-activity--${entry.state}`] }, [
              mark(entry),
              div({ class: "graft-activity__text" }, [
                p(entry.text),
                // Git's own message when something went wrong
                entry.detail ? pre({ class: "graft-activity__more" }, entry.detail) : null,
              ]),
              when(entry),
            ])
          )
        )
      ),
    ]),
  ]).render(document.body);
  openModal(dialog);
}
