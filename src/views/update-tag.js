// Offered when you double-click a remote's tag that's somewhere other than
// yours: to move yours to the same commit

import {
  button,
  code,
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

import { moveTagTo, state } from "../app.js";
import { isAncestor } from "../graph/ancestry.js";
import { subjectView } from "./subject.js";

// Your tag with the same name as a remote's ("v1" for "origin/v1"), and the
// commit it's on, or null if you haven't got one
export function yourTag(remoteTag) {
  const name = remoteTag.slice(remoteTag.indexOf("/") + 1);
  const commit = state.commits.find((c) => c.refs.some((ref) => ref.type === "tag" && ref.name === name));
  return commit ? { name, commit } : null;
}

function describe(name, remoteTag, from, to) {
  if (isAncestor(state.commits, from.hash, to.hash)) return `Your ${name} is on an older commit than ${remoteTag}.`;
  if (isAncestor(state.commits, to.hash, from.hash))
    return `Your ${name} is on a newer commit than ${remoteTag}, so this moves it back.`;
  return `Your ${name} and ${remoteTag} are on commits that have gone different ways.`;
}

const commitLine = (label, commit) => p([`${label}: `, code(commit.shortHash), " ", subjectView(commit.subject)]);

export function openUpdateTag(remoteTag) {
  if (document.querySelector(".graft-update-tag")) return;
  const yours = yourTag(remoteTag);
  const to = state.commits.find((c) => c.refs.some((ref) => ref.type === "remote-tag" && ref.name === remoteTag));
  if (!yours || !to) return;
  const { name, commit: from } = yours;

  const dialog = modal({ class: "graft-update-tag", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: (event) => {
            event.preventDefault();
            event.target.closest("dialog").close();
            moveTagTo(remoteTag);
          },
        },
        [
          modalHeader([modalTitle(`Update ${name}`), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              p(describe(name, remoteTag, from, to)),
              commitLine("Now", from),
              commitLine("After", to),
            ])
          ),
          modalActions([
            modalDismiss("Cancel"),
            button({ variant: "primary", type: "submit" }, `Move ${name} to ${remoteTag}`),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  openModal(dialog);
  dialog.querySelector("button[type=submit]").focus();
}
