// The merge dialog: what to merge into the current branch, and how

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

import { branchChoices, currentBranch, merge } from "../app.js";

const MODES = [
  ["default", "As your git settings say"],
  ["no-ff", "Always make a merge commit"],
  ["ff-only", "Fast-forward only"],
];

// what: the branch, remote branch ("origin/main"), tag or commit to start
// with, and label: how to show it, if it isn't a branch (a commit's subject)
export async function openMerge(what = null, { label } = {}) {
  const into = currentBranch();
  if (!into || document.querySelector(".graft-merge")) return;
  const choices = await branchChoices(into);
  if (!choices || document.querySelector(".graft-merge")) return;
  const { branches, defaultRemote } = choices;

  const names = [
    ...branches.local.filter((name) => name !== into),
    ...Object.entries(branches.remote).flatMap(([remote, list]) => list.map((name) => `${remote}/${name}`)),
  ];
  const items = names.map((name) => ({ value: name, text: name }));
  // A tag or a commit isn't among the branches
  if (what && !names.includes(what)) items.unshift({ value: what, text: label ?? what });
  const usual = [`${defaultRemote}/main`, `${defaultRemote}/master`, "main", "master"];
  const chosen = what ?? usual.find((name) => names.includes(name)) ?? items[0]?.value;
  const labelOf = (value) => items.find((item) => item.value === value)?.text ?? value;

  const dialog = modal({ class: "graft-merge", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: (event) => {
            event.preventDefault();
            const { elements } = event.target;
            if (!elements.what.value) return;
            closeModal(event.target);
            merge(elements.what.value, labelOf(elements.what.value), elements.mode.value);
          },
        },
        [
          modalHeader([modalTitle(`Merge into ${into}`), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              field({ label: "Merge" }, (id) =>
                select(
                  { id, name: "what" },
                  items.map(({ value, text }) => option({ value, selected: value === chosen }, text))
                )
              ),
              field({ label: "How" }, (id) =>
                select(
                  { id, name: "mode" },
                  MODES.map(([value, text]) => option({ value, selected: value === "default" }, text))
                )
              ),
              p(
                { class: "graft-merge__note" },
                "Any changes you haven't committed are put aside while merging, and brought back after. If there are conflicts, Graft shows them in Changes for you to fix, and committing finishes the merge."
              ),
            ])
          ),
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "primary", type: "submit", disabled: items.length === 0 }, "Merge"),
          ]),
        ]
      )
    ),
  ]).render(document.body);

  openModal(dialog);
  dialog.querySelector("button[type=submit]").focus();
}
