// Asks before deleting a local branch, and again, with an explanation, if git
// says the branch isn't fully merged

import {
  button,
  modal,
  modalActions,
  modalBody,
  modalClose,
  modalDismiss,
  modalHeader,
  modalPanel,
  modalTitle,
  openModal,
  p,
} from "klods-js";

import { deleteBranch } from "../app.js";

export function openDeleteBranch(name) {
  if (document.querySelector(".graft-delete-branch")) return;

  const body = modalBody();
  const actions = modalActions();
  const dialog = modal({ class: "graft-delete-branch", onclose: (event) => event.target.remove() }, [
    modalPanel([modalHeader([modalTitle(`Delete ${name}?`), modalClose()]), body, actions]),
  ]).render(document.body);
  const bodyEl = dialog.querySelector(".klods-modal__body");
  const actionsEl = dialog.querySelector(".klods-modal__actions");

  function show(text, label, force) {
    bodyEl.replaceChildren(...text.map((line) => p(line).render()));
    actionsEl.replaceChildren(
      modalDismiss("Cancel").render(),
      button(
        {
          variant: "danger",
          onclick: async (event) => {
            for (const b of actionsEl.querySelectorAll("button")) b.disabled = true;
            const result = await deleteBranch(name, force);
            if (result === "not-merged") return askAgain();
            event.target.closest("dialog")?.close();
          },
        },
        label
      ).render()
    );
    actionsEl.querySelector(".klods-button--danger").focus();
  }

  function askAgain() {
    show(
      [
        `Git says ${name} isn't fully merged: it has commits that aren't on the branch it tracks, or on the one you're on.`,
        "After a squash merge that's normal, because the squashed commit is a new one. Otherwise, those commits will only be on this branch.",
      ],
      "Delete anyway",
      true
    );
  }

  show([`This deletes ${name} from this computer, but not from any remote.`], "Delete", false);
  openModal(dialog);
  actionsEl.querySelector(".klods-button--danger").focus();
}
