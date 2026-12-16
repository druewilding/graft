// The dialog for renaming a local branch, from its right-click menu. Only the
// branch here is renamed: one it tracks on a remote keeps its old name until
// the branch is pushed again.

import {
  button,
  closeModal,
  code,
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

import { renameBranch, state, upstreamOf } from "../app.js";

export async function openRenameBranch(name) {
  if (!state.repo || document.querySelector(".graft-rename-branch")) return;
  const upstream = await upstreamOf(name);

  const dialog = modal({ class: "graft-rename-branch", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          // Branch names can't have spaces, so they're typed as hyphens, as
          // in the new branch dialog
          oninput: (event) => {
            const box = event.target;
            if (box.name !== "name" || !/\s/.test(box.value)) return;
            const caret = box.selectionStart;
            box.value = box.value.replace(/\s/g, "-");
            box.setSelectionRange(caret, caret);
          },
          onsubmit: async (event) => {
            event.preventDefault();
            const newName = String(new FormData(event.target).get("name")).trim();
            if (newName === "") return;
            if (newName === name || (await renameBranch(name, newName))) closeModal(event.target);
          },
        },
        [
          modalHeader([modalTitle("Rename branch"), modalClose()]),
          modalBody([
            field({ label: "New name" }, (id) =>
              input({
                id,
                name: "name",
                value: name,
                autocomplete: "off",
                spellcheck: "false",
                required: true,
              })
            ),
            upstream
              ? p({ class: "graft-rename-branch__note" }, [
                  code(upstream.name),
                  " keeps its name. Pushing puts the branch there under its new name, and you can delete ",
                  code(upstream.name),
                  " afterwards.",
                ])
              : null,
          ]),
          modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Rename")]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  // Ready to type over
  dialog.querySelector("input[name=name]").select();
}
