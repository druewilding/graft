// The fetch dialog: from every remote, or from the one chosen

import {
  button,
  checkbox,
  closeModal,
  field,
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
  option,
  select,
  stack,
} from "klods-js";

import { fetchFrom, remoteList, state } from "../app.js";
import { defaultRemote } from "../git/remotes.js";
import { openAddRemote } from "./add-remote.js";

export async function openFetch() {
  if (!state.repo || document.querySelector(".graft-fetch")) return;
  const remotes = await remoteList();
  if (remotes.length === 0) return openAddRemote("This repository has no remotes to fetch from yet.");
  const chosen = defaultRemote(remotes)?.name ?? remotes[0].name;

  const dialog = modal({ class: "graft-fetch", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          // The remote can only be chosen when not fetching them all
          onchange: (event) => {
            if (event.target.name === "all") event.currentTarget.elements.remote.disabled = event.target.checked;
          },
          onsubmit: (event) => {
            event.preventDefault();
            const { all, remote } = event.target.elements;
            closeModal(event.target);
            fetchFrom(all.checked ? "" : remote.value);
          },
        },
        [
          modalHeader([modalTitle("Fetch"), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              field({ label: "Remote" }, (id) =>
                select(
                  { id, name: "remote", disabled: true },
                  remotes.map(({ name }) => option({ value: name, selected: name === chosen }, name))
                )
              ),
              checkbox({ label: "Fetch every remote", name: "all", checked: true }),
            ])
          ),
          modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Fetch")]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  dialog.querySelector("button[type=submit]").focus();
}
