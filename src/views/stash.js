// The dialog for stashing some files' changes, with a name for the stash that
// starts as a suggestion

import {
  button,
  closeModal,
  field,
  form,
  input,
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

import { stashFiles } from "../app.js";

const fileName = (path) => path.slice(path.lastIndexOf("/") + 1);

// "Changes to app.js", "Changes to app.js and style.css" or "Changes to
// app.js and 3 more files"
export function suggestName(files) {
  const [first, second] = files.map((file) => fileName(file.path));
  if (files.length === 1) return `Changes to ${first}`;
  if (files.length === 2) return `Changes to ${first} and ${second}`;
  return `Changes to ${first} and ${files.length - 1} more files`;
}

export function openStash(files) {
  if (files.length === 0 || document.querySelector(".graft-stash")) return;
  const what = files.length === 1 ? files[0].path : `${files.length} files`;

  const dialog = modal({ class: "graft-stash", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const message = String(new FormData(event.target).get("name")).trim();
            const box = event.target;
            for (const b of box.querySelectorAll("button")) b.disabled = true;
            await stashFiles(files, message);
            closeModal(box);
          },
        },
        [
          modalHeader([modalTitle("Stash"), modalClose()]),
          modalBody([
            p(`This puts the changes to ${what} away in a stash, staged or not, and takes them out of your files.`),
            field({ label: "Name" }, (id) =>
              input({ id, name: "name", value: suggestName(files), autocomplete: "off", spellcheck: "false" })
            ),
          ]),
          modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Stash")]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  // Selected, so typing replaces the suggestion and ↩ accepts it
  dialog.querySelector("input[name=name]").select();
}
