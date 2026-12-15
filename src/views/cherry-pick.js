// Asks before copying a commit onto the current branch, saying what that means

import {
  button,
  closeModal,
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
  stack,
} from "klods-js";

import { cherryPick, currentBranch } from "../app.js";

export function openCherryPick(commit) {
  const onto = currentBranch();
  if (!onto || document.querySelector(".graft-cherry-pick")) return;

  const dialog = modal({ class: "graft-cherry-pick", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: async (event) => {
            event.preventDefault();
            const box = event.target;
            for (const b of box.querySelectorAll("button")) b.disabled = true;
            closeModal(box);
            await cherryPick(commit);
          },
        },
        [
          modalHeader([modalTitle(`Cherry-pick onto ${onto}`), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              p({ class: "graft-cherry-pick__commit" }, `${commit.shortHash} ${commit.subject}`),
              p(
                `This copies the commit onto ${onto}, as a new commit with the same changes, message and author. The original stays where it is.`
              ),
              p(
                { class: "graft-cherry-pick__note" },
                "If there are conflicts, Graft shows them in Changes for you to fix, and committing finishes the cherry-pick. If the commit changes files you haven't committed yet, git won't start, so commit or stash them first."
              ),
            ])
          ),
          modalActions([modalDismiss("Cancel"), button({ variant: "primary", type: "submit" }, "Cherry-pick")]),
        ]
      )
    ),
  ]).render(document.body);

  openModal(dialog);
  dialog.querySelector("button[type=submit]").focus();
}
