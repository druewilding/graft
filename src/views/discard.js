// Asks before throwing away the changes to some files, or to some lines of
// one, which can't be undone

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

import { discardable, discardFiles, discardLines, linesFor, state } from "../app.js";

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

  ask(text, newFiles, () => discardFiles(files, staged));
}

// Some unstaged lines of the file in the diff: the chosen ones, in the hunk
// whose header is at `hunk`, or in every hunk if it's null, or the whole hunk
// when none are chosen there
export function openDiscardLines(hunk = null) {
  const chosen = linesFor(hunk);
  if (!chosen || state.diff.staged || document.querySelector(".graft-discard")) return;
  const { path, untracked } = state.diff;
  const text = `This discards the unstaged changes in ${chosen.what} of ${path}.${untracked ? "" : " Staged changes stay."}`;
  const deleted = untracked && chosen.all ? "That's all of this new file, so it'll be deleted." : null;
  ask(text, deleted, () => discardLines(hunk));
}

function ask(text, more, discard) {
  const dialog = modal({ class: "graft-discard", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            for (const b of box.querySelectorAll("button")) b.disabled = true;
            await discard();
            closeModal(box);
          },
        },
        [
          modalHeader([modalTitle("Discard changes?"), modalClose()]),
          modalBody(stack({ class: "graft-dialog" }, [p(text), more && p(more), p("This can't be undone.")])),
          // ⌫ then ↩ discards, as ⌘⌫ then ↩ deletes a branch
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "danger", type: "submit", autofocus: true }, "Discard"),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
}
