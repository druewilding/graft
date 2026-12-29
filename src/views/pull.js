// The pull dialog: which remote branch to pull into the current one, and how

import {
  button,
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
  p,
  select,
  stack,
} from "klods-js";

import { branchChoices, currentBranch, pull } from "../app.js";
import { openAddRemote } from "./add-remote.js";

const MODES = [
  ["default", "As your git settings say"],
  ["ff-only", "Fast-forward only"],
  ["rebase", "Rebase"],
  ["merge", "Merge"],
];

// mode: which way of pulling to choose to begin with
export async function openPull(mode = "default") {
  const into = currentBranch();
  if (!into || document.querySelector(".graft-pull")) return;
  const choices = await branchChoices(into);
  if (!choices || document.querySelector(".graft-pull")) return;
  const { remotes, branches, upstream, defaultRemote } = choices;
  if (remotes.length === 0) return openAddRemote("This repository has no remotes to pull from yet.");

  // The branch it tracks, or else one of the same name, or else the first
  const branchIn = (remote) => {
    const names = branches.remote[remote];
    if (upstream?.remote === remote && names.includes(upstream.branch)) return upstream.branch;
    return names.includes(into) ? into : names[0];
  };
  const branchOptions = (remote) =>
    branches.remote[remote].map((name) => option({ value: name, selected: name === branchIn(remote) }, name));
  const startRemote = upstream?.remote ?? defaultRemote;

  const dialog = modal({ class: "graft-pull", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onchange: (event) => {
            if (event.target.name !== "remote") return;
            const remote = event.target.value;
            event.currentTarget.elements.branch.replaceChildren(...branchOptions(remote).map((node) => node.render()));
            canPull();
          },
          onsubmit: (event) => {
            event.preventDefault();
            const { elements } = event.target;
            if (!elements.branch.value) return;
            closeModal(event.target);
            pull(elements.remote.value, elements.branch.value, elements.mode.value);
          },
        },
        [
          modalHeader([modalTitle(`Pull into ${into}`), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              field({ label: "Remote" }, (id) =>
                select(
                  { id, name: "remote" },
                  remotes.map(({ name }) => option({ value: name, selected: name === startRemote }, name))
                )
              ),
              field({ label: "Branch" }, (id) => select({ id, name: "branch" }, branchOptions(startRemote))),
              field({ label: "How" }, (id) =>
                select(
                  { id, name: "mode" },
                  MODES.map(([value, label]) => option({ value, selected: value === mode }, label))
                )
              ),
              p(
                { class: "graft-pull__note" },
                "Any changes you haven't committed are put aside while pulling, and brought back after."
              ),
            ])
          ),
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "primary", type: "submit", autofocus: true }, "Pull"),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  const submit = dialog.querySelector("button[type=submit]");

  // A remote with no branches fetched has nothing to pull
  function canPull() {
    submit.disabled = !dialog.querySelector("select[name=branch]").value;
  }

  canPull();
  openModal(dialog);
}
