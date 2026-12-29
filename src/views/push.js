// The push dialog: which branch, to which remote, and whether to take every
// tag, force it, or open a pull request on GitHub (a merge request on GitLab)
// afterwards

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
  p,
  select,
  stack,
} from "klods-js";

import { branchChoices, push, upstreamOf } from "../app.js";
import { openAddRemote } from "./add-remote.js";

// The remote a branch goes to: the one it tracks a branch of its own name
// on, or else the usual one
const remoteFor = (branch, upstream, fallback) => (upstream?.branch === branch ? upstream.remote : fallback);

// branch: the one to push. force, request: tick those boxes to begin with.
export async function openPush(branch, { force = false, request = false } = {}) {
  if (!branch || document.querySelector(".graft-push")) return;
  const choices = await branchChoices(branch);
  if (!choices || document.querySelector(".graft-push")) return;
  const { remotes, branches, upstream, defaultRemote } = choices;
  if (remotes.length === 0) return openAddRemote("This repository has no remotes to push to yet.");

  const toOptions = (name, chosen) =>
    remotes.map((remote) => option({ value: remote.name, selected: remote.name === chosen }, `${remote.name}/${name}`));

  const dialog = modal({ class: "graft-push", onclose: (event) => event.target.remove() }, [
    modalPanel(
      form(
        {
          onchange: async (event) => {
            const { elements } = event.currentTarget;
            if (event.target.name === "branch") {
              // Each branch goes to its own remote, under its own name
              const name = event.target.value;
              const chosen = remoteFor(name, await upstreamOf(name), defaultRemote);
              elements.remote.replaceChildren(...toOptions(name, chosen).map((node) => node.render()));
            }
            if (event.target.name === "branch" || event.target.name === "remote") showRequest(elements.remote.value);
            if (event.target.name === "request") wanted = event.target.checked;
            if (event.target.name === "force") showForce(event.target.checked);
          },
          onsubmit: (event) => {
            event.preventDefault();
            const { elements } = event.target;
            closeModal(event.target);
            push(elements.branch.value, elements.remote.value, {
              force: elements.force.checked,
              tags: elements.tags.checked,
              // Asked for where Graft can't open one, push says why
              request: elements.request.disabled ? wanted : elements.request.checked,
            });
          },
        },
        [
          modalHeader([modalTitle("Push"), modalClose()]),
          modalBody(
            stack({ class: "graft-dialog" }, [
              field({ label: "Branch" }, (id) =>
                select(
                  { id, name: "branch" },
                  branches.local.map((name) => option({ value: name, selected: name === branch }, name))
                )
              ),
              field({ label: "To" }, (id) =>
                select({ id, name: "remote" }, toOptions(branch, remoteFor(branch, upstream, defaultRemote)))
              ),
              stack({ gap: 2 }, [
                checkbox({ label: "Push every tag too", name: "tags" }),
                checkbox({ label: "Force push", name: "force", checked: force }),
                p(
                  { class: "graft-push__note", hidden: !force },
                  "This replaces the branch there with yours, as you need to after amending or rebasing commits you've pushed. If someone has pushed to it since you last fetched, git stops, so their work isn't lost."
                ),
                // Its words depend on the remote (see showRequest)
                checkbox({ label: "", name: "request" }),
              ]),
            ])
          ),
          modalActions([
            modalDismiss("Cancel"),
            button(
              { variant: force ? "danger" : "primary", type: "submit", autofocus: true },
              force ? "Force push" : "Push"
            ),
          ]),
        ]
      )
    ),
  ]).render(document.body);
  const submit = dialog.querySelector("button[type=submit]");

  // A force push gets a warning, and a red button
  function showForce(on) {
    dialog.querySelector(".graft-push__note").hidden = !on;
    submit.textContent = on ? "Force push" : "Push";
    submit.classList.toggle("klods-button--danger", on);
    submit.classList.toggle("klods-button--primary", !on);
  }

  // A pull request on GitHub, a merge request on GitLab, and neither on a
  // site Graft doesn't know. Whether it's wanted is kept for when the remote
  // changes.
  let wanted = request;
  function showRequest(remote) {
    const forge = remotes.find((r) => r.name === remote)?.forge;
    const box = dialog.querySelector("input[name=request]");
    box.disabled = !forge;
    box.checked = Boolean(forge) && wanted;
    box.nextElementSibling.textContent = forge
      ? `Create a ${forge.request} on ${forge.name}`
      : `Create a pull request (Graft can't tell whether ${remote} is on GitHub or GitLab)`;
  }
  showRequest(dialog.querySelector("select[name=remote]").value);

  openModal(dialog);
}
