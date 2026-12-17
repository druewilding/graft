// The dialog for making a branch: at the commit you're on, or at another one
// when it's asked for from the right-click menu

import {
  button,
  checkbox,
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
  stack,
} from "klods-js";

import { createBranch, headCommit, state } from "../app.js";

export function openNewBranch(at = null) {
  if (!state.repo || document.querySelector(".graft-new-branch")) return;
  // A click passes an event, which isn't a commit
  const start = typeof at === "string" ? at : headCommit();
  if (!start) return;
  const commit = state.commits.find((c) => c.hash === start);

  const dialog = modal({ class: "graft-new-branch", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          // Branch names can't have spaces, so they're typed as hyphens. It
          // listens here, on the form, because klods' input() drops an
          // oninput given to a text box.
          oninput: (event) => {
            const box = event.target;
            if (box.name !== "name" || !/\s/.test(box.value)) return;
            const caret = box.selectionStart;
            box.value = box.value.replace(/\s/g, "-");
            box.setSelectionRange(caret, caret);
          },
          onsubmit: async (event) => {
            event.preventDefault();
            const data = new FormData(event.target);
            const name = String(data.get("name")).trim();
            if (name === "") return;
            if (await createBranch(name, start, data.get("switch") === "on")) closeModal(event.target);
          },
        },
        [
          modalHeader([modalTitle("New branch"), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              p(["From ", code(commit?.shortHash ?? start), commit ? ` ${commit.subject}` : ""]),
              field({ label: "Name" }, (id) =>
                input({
                  id,
                  name: "name",
                  autofocus: true,
                  autocomplete: "off",
                  spellcheck: "false",
                  required: true,
                })
              ),
              checkbox({ label: "Switch to it", name: "switch", checked: true }),
            ])
          ),
          modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Make the branch")]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  dialog.querySelector("input[name=name]").focus();
}
