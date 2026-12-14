// Asks before deleting a branch: a local one, or one on a remote. Given more
// than one, as ⌘⌫ is on a commit with several, it asks which. A local branch
// that git says isn't fully merged is asked about again, with an explanation.

import {
  button,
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
  radio,
  radioGroup,
} from "klods-js";

import { deleteBranch, deleteRemoteBranch } from "../app.js";

function explain(ref) {
  if (ref.type === "remote") {
    const slash = ref.name.indexOf("/");
    return `This deletes ${ref.name.slice(slash + 1)} from ${ref.name.slice(0, slash)}, for everyone who uses it. A branch of your own with the same name stays.`;
  }
  return `This deletes ${ref.name} from this computer, but not from any remote.`;
}

// refs: the branches to choose from, local ("branch") or remote ("remote")
export function openDeleteBranch(refs) {
  if (refs.length === 0 || document.querySelector(".graft-delete-branch")) return;
  let chosen = refs[0];

  const dialog = modal({ class: "graft-delete-branch", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onchange: (event) => {
            if (event.target.name !== "branch") return;
            chosen = refs[Number(event.target.value)];
            title.textContent = `Delete ${chosen.name}?`;
            note.textContent = explain(chosen);
          },
          // ↩ on a choice deletes it
          onkeydown: (event) => {
            if (event.key === "Enter" && event.target.type === "radio") {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          },
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            for (const b of box.querySelectorAll("button, input")) b.disabled = true;
            if (chosen.type === "remote") {
              await deleteRemoteBranch(chosen.name);
            } else if ((await deleteBranch(chosen.name, force)) === "not-merged") {
              return askAgain();
            }
            box.closest("dialog")?.close();
          },
        },
        [
          modalHeader([modalTitle(`Delete ${chosen.name}?`), modalClose()]),
          modalBody([
            refs.length > 1
              ? radioGroup(
                  { legend: "Which branch" },
                  refs.map((ref, i) => radio({ label: ref.name, name: "branch", value: String(i), checked: i === 0 }))
                )
              : null,
            p({ class: "graft-delete-branch__note" }, explain(chosen)),
          ]),
          modalActions([modalDismiss("Cancel"), button({ variant: "danger", type: "submit" }, "Delete")]),
        ]
      )
    ),
  ]).render(document.body);
  const title = dialog.querySelector(".klods-modal__title");
  const note = dialog.querySelector(".graft-delete-branch__note");
  const submit = dialog.querySelector("button[type=submit]");
  let force = false;

  function askAgain() {
    force = true;
    for (const b of dialog.querySelectorAll("button, input")) b.disabled = false;
    dialog.querySelector(".klods-field")?.remove();
    note.replaceWith(
      p(
        `Git says ${chosen.name} isn't fully merged: it has commits that aren't on the branch it tracks, or on the one you're on.`
      ).render(),
      p(
        "After a squash merge that's normal, because the squashed commit is a new one. Otherwise, those commits will only be on this branch."
      ).render()
    );
    submit.textContent = "Delete anyway";
    submit.focus();
  }

  openModal(dialog);
  // With a choice to make, the arrow keys move through it
  (dialog.querySelector("input[name=branch]:checked") ?? submit).focus();
}
