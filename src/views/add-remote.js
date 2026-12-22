// The dialog for adding a remote: its name (origin, when it's the first) and
// address, and whether to fetch from it straight away

import {
  button,
  checkbox,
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
  spinner,
  stack,
} from "klods-js";

import { addRemote, remoteList, state } from "../app.js";

// note: why it's being asked for, such as a push with nowhere to go
export async function openAddRemote(note = null) {
  if (!state.repo || document.querySelector(".graft-add-remote")) return;
  const remotes = await remoteList();
  if (document.querySelector(".graft-add-remote")) return;
  const first = remotes.length === 0;
  let working = false;

  const dialog = modal(
    {
      class: "graft-add-remote",
      onclose: (event) => event.target.remove(),
      // Escape doesn't close it while it's adding or fetching
      oncancel: (event) => working && event.preventDefault(),
    },
    [
      modalPanel(
        form(
          {
            // Remote names can't have spaces, so they're typed as hyphens, as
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
              const box = event.target;
              const { name, url, fetch } = box.elements;
              if (name.value.trim() === "" || url.value.trim() === "") return;
              for (const control of box.querySelectorAll("button, input")) control.disabled = true;
              // Fetching can take a while, so it shows it's working
              const label = submit.textContent;
              if (fetch.checked) submit.replaceChildren(spinner().render(), "Fetching…");
              working = true;
              const added = await addRemote(name.value.trim(), url.value.trim(), fetch.checked);
              working = false;
              if (added) return closeModal(box);
              for (const control of box.querySelectorAll("button, input")) control.disabled = false;
              submit.textContent = label;
            },
          },
          [
            modalHeader([modalTitle("Add a remote"), modalClose()]),
            modalBody(
              stack({ class: "graft-dialog" }, [
                note ? p({ class: "graft-add-remote__note" }, note) : null,
                field({ label: "Name" }, (id) =>
                  input({
                    id,
                    name: "name",
                    value: first ? "origin" : "",
                    autocomplete: "off",
                    spellcheck: "false",
                    required: true,
                  })
                ),
                field({ label: "Address" }, (id) =>
                  input({
                    id,
                    name: "url",
                    placeholder: "git@github.com:owner/repository.git",
                    autocomplete: "off",
                    spellcheck: "false",
                    required: true,
                  })
                ),
                checkbox({ label: "Fetch from it now", name: "fetch", checked: true }),
              ])
            ),
            modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Add the remote")]),
          ]
        )
      ),
    ]
  ).render(document.body);
  const submit = dialog.querySelector("button[type=submit]");
  openModal(dialog);
  // origin's filled in already, so it starts at the address
  dialog.querySelector(first ? "input[name=url]" : "input[name=name]").focus();
}
