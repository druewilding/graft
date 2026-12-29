// Asks before deleting a stash, which can't be undone

import {
  button,
  closeModal,
  form,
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
  stack,
} from "klods-js";

import { dropStash } from "../app.js";

// commit: the stash's row in the history (with `stash` set by foldStash)
export function openDropStash(commit) {
  if (!commit?.stash || document.querySelector(".graft-drop-stash")) return;
  const dialog = modal({ class: "graft-drop-stash", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            for (const b of box.querySelectorAll("button")) b.disabled = true;
            await dropStash(commit);
            closeModal(box);
          },
        },
        [
          modalHeader([modalTitle("Delete the stash?"), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              p(`This deletes the stash “${commit.subject}”, and the changes kept in it.`),
              p("This can't be undone."),
            ])
          ),
          // ⌘⌫ then ↩ deletes it, as with a branch
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "danger", type: "submit", autofocus: true }, "Delete"),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
}
