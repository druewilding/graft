// The clone dialog: an address, the folder to put it in and the name of the
// new folder, which follows the address until it's typed in by hand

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
  row,
  spinner,
  stack,
} from "klods-js";

import { chooseCloneFolder, cloneFolder, cloneRepo, fail, isCloning } from "../app.js";
import { cloneName } from "../git/remotes.js";

export async function openClone() {
  if (document.querySelector(".graft-clone")) return;
  if (isCloning()) return fail("Wait until the clone that's on its way has finished");
  const parent = await cloneFolder();
  if (document.querySelector(".graft-clone")) return;
  // Until the name's typed in, it's the one git would choose
  let named = false;
  let working = false;

  const dialog = modal(
    {
      class: "graft-clone",
      onclose: (event) => event.target.remove(),
      // Escape doesn't close it while it's cloning, so the clone can't carry
      // on out of sight
      oncancel: (event) => working && event.preventDefault(),
    },
    [
      modalPanel(
        form(
          {
            onsubmit: async (event) => {
              event.preventDefault();
              const box = event.target;
              const { url, parent, name } = box.elements;
              const values = [url.value.trim(), parent.value.trim(), name.value.trim()];
              if (values.includes("")) return;
              for (const control of box.querySelectorAll("button, input")) control.disabled = true;
              // A big repository can take a while, so it shows it's working
              const label = submit.textContent;
              submit.replaceChildren(spinner().render(), "Cloning…");
              working = true;
              const cloned = await cloneRepo(...values);
              working = false;
              if (cloned) return closeModal(box);
              for (const control of box.querySelectorAll("button, input")) control.disabled = false;
              submit.textContent = label;
              url.focus();
            },
          },
          [
            modalHeader([modalTitle("Clone a repository"), modalClose()]),
            modalBody(
              stack({ class: "graft-dialog" }, [
                field({ label: "Address" }, (id) =>
                  input({
                    id,
                    name: "url",
                    autofocus: true,
                    oninput: (event) => {
                      const box = event.target;
                      if (!named) box.form.elements.name.value = cloneName(box.value);
                    },
                    placeholder: "git@github.com:owner/repository.git",
                    autocomplete: "off",
                    spellcheck: "false",
                    required: true,
                  })
                ),
                field({ label: "Into" }, (id) =>
                  row({ class: "graft-clone__folder" }, [
                    input({
                      id,
                      name: "parent",
                      value: parent,
                      autocomplete: "off",
                      spellcheck: "false",
                      required: true,
                    }),
                    button(
                      {
                        type: "button",
                        onclick: async () => {
                          const box = dialog.querySelector("input[name=parent]");
                          const chosen = await chooseCloneFolder(box.value.trim());
                          if (chosen) box.value = chosen;
                        },
                      },
                      "Choose…"
                    ),
                  ])
                ),
                field({ label: "Name", help: "A new folder, which the clone goes in" }, (id) =>
                  input({
                    id,
                    name: "name",
                    autocomplete: "off",
                    spellcheck: "false",
                    required: true,
                    oninput: (event) => {
                      named = event.target.value.trim() !== "";
                    },
                  })
                ),
              ])
            ),
            modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Clone")]),
          ]
        )
      ),
    ]
  ).render(document.body);
  const submit = dialog.querySelector("button[type=submit]");
  openModal(dialog);
}
