// Asks before throwing away the changes to some files, which can't be undone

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

import { discardable, discardFiles } from "../app.js";

// files: the files to discard, from the staged list or the unstaged one.
// Without them, the selected files.
export function openDiscard(files, staged) {
  if (!files) ({ files, staged } = discardable());
  files = files.filter((file) => file.status !== "U");
  if (files.length === 0 || document.querySelector(".graft-discard")) return;
  const what = files.length === 1 ? files[0].path : `the ${files.length} selected files`;
  const added = files.filter((file) => file.status === (staged ? "A" : "?")).length;

  const text = staged
    ? `This puts ${what} back as ${files.length === 1 ? "it was" : "they were"} in the last commit. Staged and unstaged changes are both lost.`
    : `This discards the unstaged changes to ${what}. Staged changes stay.`;
  const newFiles =
    added === 0
      ? null
      : files.length === 1
        ? "It's a new file, so it'll be deleted."
        : `${added === 1 ? "1 of them is a new file" : `${added} of them are new files`}, which will be deleted.`;

  const dialog = modal({ class: "graft-discard", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            for (const b of box.querySelectorAll("button")) b.disabled = true;
            await discardFiles(files, staged);
            closeModal(box);
          },
        },
        [
          modalHeader([modalTitle("Discard changes?"), modalClose()]),
          modalBody(stack({ class: "graft-dialog" }, [p(text), newFiles && p(newFiles), p("This can't be undone.")])),
          modalActions([modalDismiss("Cancel"), button({ variant: "danger", type: "submit" }, "Discard")]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  // ⌫ then ↩ discards, as ⌘⌫ then ↩ deletes a branch
  dialog.querySelector("button[type=submit]").focus();
}
