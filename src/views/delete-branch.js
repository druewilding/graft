// Asks before deleting a branch: a local one, or one on a remote. A local
// branch that tracks a remote one offers to delete that too. One that git says
// isn't fully merged is asked about again, with an explanation.

import {
  button,
  checkbox,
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
  spinner,
  stack,
} from "klods-js";

import { deleteBranch, deleteRemoteBranch, upstreamOf } from "../app.js";

const splitRemote = (name) => {
  const slash = name.indexOf("/");
  return { remote: name.slice(0, slash), branch: name.slice(slash + 1) };
};

// ref: { name, type }, with type "branch" (local) or "remote"
export async function openDeleteBranch(ref) {
  if (!ref || document.querySelector(".graft-delete-branch")) return;
  const remote = ref.type === "remote";
  const upstream = remote ? null : await upstreamOf(ref.name);
  if (document.querySelector(".graft-delete-branch")) return;
  let force = false;

  const text = remote
    ? `This deletes ${splitRemote(ref.name).branch} from ${splitRemote(ref.name).remote}, for everyone who uses it. A branch of your own with the same name stays.`
    : `This deletes ${ref.name} from this computer.`;

  const dialog = modal({ class: "graft-delete-branch", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            const alsoRemote = upstream && box.elements.remote?.checked;
            for (const control of box.querySelectorAll("button, input")) control.disabled = true;
            // Deleting from a remote can take a while, so it shows it's working
            const label = submit.textContent;
            submit.replaceChildren(spinner().render(), "Deleting…");
            if (remote) {
              await deleteRemoteBranch(splitRemote(ref.name).remote, splitRemote(ref.name).branch);
            } else {
              const result = await deleteBranch(ref.name, force);
              if (result === "not-merged") {
                submit.textContent = label;
                return askAgain(box);
              }
              if (result === "deleted" && alsoRemote) await deleteRemoteBranch(upstream.remote, upstream.branch);
            }
            box.closest("dialog")?.close();
          },
        },
        [
          modalHeader([modalTitle(`Delete ${ref.name}?`), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              p({ class: "graft-delete-branch__note" }, text),
              upstream
                ? checkbox({
                    label: `Also delete ${upstream.branch} from ${upstream.remote}, for everyone`,
                    name: "remote",
                  })
                : null,
            ])
          ),
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "danger", type: "submit", autofocus: true }, "Delete"),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  const submit = dialog.querySelector("button[type=submit]");

  // The tick box stays as it was, so "Delete anyway" deletes both if asked
  function askAgain(box) {
    force = true;
    for (const control of box.querySelectorAll("button, input")) control.disabled = false;
    dialog
      .querySelector(".graft-delete-branch__note")
      .replaceWith(
        p(
          `Git says ${ref.name} isn't fully merged: it has commits that aren't on the branch it tracks, or on the one you're on.`
        ).render(),
        p(
          "After a squash merge that's normal, because the squashed commit is a new one. Otherwise, those commits will only be on this branch."
        ).render()
      );
    submit.textContent = "Delete anyway";
    submit.focus();
  }

  openModal(dialog);
}
