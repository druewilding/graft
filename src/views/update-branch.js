// Offered when you double-click a remote branch you already have a local copy
// of: how to bring the local one up to date

import {
  button,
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

import { currentBranch, updateBranch } from "../app.js";

const plural = (count) => `${count} ${count === 1 ? "commit" : "commits"}`;

function describe({ local, remote, ahead, behind }) {
  if (ahead === 0 && behind === 0) return `${local} is the same as ${remote}.`;
  if (ahead === 0) return `${local} is ${plural(behind)} behind ${remote}, so it can be fast-forwarded.`;
  if (behind === 0) return `${local} is ${plural(ahead)} ahead of ${remote}, so there's nothing to bring in.`;
  return `${local} and ${remote} have gone different ways: ${local} has ${plural(ahead)} that ${remote} hasn't, and ${remote} has ${plural(behind)} that ${local} hasn't. Merge or rebase to bring them together.`;
}

export function openUpdateBranch(comparison) {
  if (document.querySelector(".graft-update-branch")) return;
  const { local, remote, ahead, behind } = comparison;
  const current = currentBranch() === local;
  const then = current ? "" : `Switch to ${local} and `;
  const capital = (text) => text[0].toUpperCase() + text.slice(1);

  const choices = [
    {
      how: "fast-forward",
      label: capital(`${then}fast-forward`),
      disabled: behind === 0 || ahead > 0,
      primary: ahead === 0,
    },
    { how: "merge", label: capital(`${then}merge ${remote} into ${local}`), disabled: behind === 0 },
    { how: "rebase", label: capital(`${then}rebase ${local} onto ${remote}`), disabled: behind === 0 },
  ];
  if (!current) {
    choices.push({ how: "switch", label: `Just switch to ${local}` });
  }

  const start = choices.find((choice) => !choice.disabled);

  const dialog = modal({ class: "graft-update-branch", onclose: (event) => event.target.remove() }, [
    modalPanel([
      modalHeader([modalTitle(remote), modalClose()]),
      modalBody([
        p(describe(comparison)),
        ...choices.map((choice) => {
          const { how, label, disabled, primary } = choice;
          return button(
            {
              variant: primary && !disabled ? "primary" : "default",
              class: "graft-update-branch__choice",
              disabled,
              autofocus: choice === start,
              onclick: async (event) => {
                event.target.closest("dialog").close();
                await updateBranch(local, remote, how);
              },
            },
            label
          );
        }),
      ]),
      modalActions(modalDismiss("Cancel")),
    ]),
  ]).render(document.body);
  openModal(dialog);
}
