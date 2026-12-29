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

// The commit your tag is on, for a remote's tag of the same name (its ref from
// the history), or null if you haven't got one
export function yourTag(ref) {
  return state.commits.find((c) => c.refs.some((r) => r.type === "tag" && r.name === ref.tag)) ?? null;
}

function describe(name, remoteTag, from, to) {
  if (isAncestor(state.commits, from.hash, to.hash)) return `Your ${name} is on an older commit than ${remoteTag}.`;
  if (isAncestor(state.commits, to.hash, from.hash))
    return `Your ${name} is on a newer commit than ${remoteTag}, so this moves it back.`;
  return `Your ${name} and ${remoteTag} are on commits that have gone different ways.`;
}

const commitLine = (label, commit) => p([`${label}: `, code(commit.shortHash), " ", subjectView(commit.subject)]);

// ref: the remote's tag, from the history
export function openUpdateTag(ref) {
  if (document.querySelector(".graft-update-tag")) return;
  const { name: remoteTag, tag: name } = ref;
  const from = yourTag(ref);
  const to = state.commits.find((c) => c.refs.some((r) => r.type === "remote-tag" && r.name === remoteTag));
  if (!from || !to) return;

  const dialog = modal({ class: "graft-update-tag", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onsubmit: (event) => {
            event.preventDefault();
            event.target.closest("dialog").close();
            moveTagTo(ref);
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
