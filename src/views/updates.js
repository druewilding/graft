// Checks for a newer Graft, and offers to install it and restart. Tauri's
// updater asks for latest.json on the newest release on GitHub (see
// plugins.updater in tauri.conf.json, and scripts/latest-json.js), and only
// installs an update signed with Graft's own key.

import { getBundleType, getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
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
  spinner,
  stack,
} from "klods-js";

import { openLink, sayUpdating } from "../app.js";
import { forgeOf } from "../git/remotes.js";
import { canInstall } from "../update-check.js";
import { markdownView } from "./markdown.js";

const GRAFT = "https://github.com/druewilding/graft";
const RELEASES = `${GRAFT}/releases/latest`;

// One dialog, whose insides change as it goes: checking, then what it found.
// A quiet check (when Graft opens) only shows the dialog if there's an update,
// and says nothing when it can't check, such as when offline.
export async function checkForUpdates({ quiet = false } = {}) {
  if (document.querySelector(".graft-updates")) return;
  let found;
  if (quiet) {
    try {
      found = await check();
    } catch {
      return;
    }
    if (!found || document.querySelector(".graft-updates")) return;
  }
  // While an update installs, the dialog can't be closed, since Graft
  // restarts when it's done
  let installing = false;
  const dialog = modal(
    {
      class: "graft-updates",
      // Some browsers close a dialog on a second Escape whatever it says
      onclose: (event) => (installing ? event.target.showModal() : event.target.remove()),
      oncancel: (event) => installing && event.preventDefault(),
    },
    [
      modalPanel([
        modalHeader([modalTitle("Check for updates"), modalClose()]),
        modalBody(stack({ class: "graft-dialog" }, [working("Checking…")])),
        modalActions([modalDismiss("Close")]),
      ]),
    ]
  ).render(document.body);
  openModal(dialog);

  const show = (content, buttons = [modalDismiss("Close")]) => {
    const render = (part) => (part instanceof Node ? part : part.render());
    dialog.querySelector(".graft-dialog").replaceChildren(...content.filter(Boolean).map(render));
    dialog.querySelector(".klods-modal__actions").replaceChildren(...buttons.map(render));
    dialog.querySelector(".klods-modal__actions .klods-button:last-child")?.focus();
  };
  const downloadPage = (variant) => button({ variant, onclick: () => openLink(RELEASES) }, "Open the download page");
  const problem = (lead, error, note) =>
    show(
      [
        p(lead),
        note ? p({ class: "graft-updates__note" }, note) : null,
        p({ class: "graft-updates__error" }, String(error)),
      ],
      [downloadPage(), modalDismiss("Close")]
    );

  let update = found;
  if (!quiet) {
    try {
      update = await check();
    } catch (error) {
      // Right after a release, the apps take a few minutes to build
      return problem(
        "Graft couldn't check for updates.",
        error,
        "If a new version came out in the last few minutes, it may still be on its way: try again soon."
      );
    }
  }

  try {
    if (!update) return show([p(`You have the newest Graft, version ${await getVersion()}.`)]);

    const notes = update.body
      ? markdownView(update.body, { class: "graft-updates__notes" }, { forge: forgeOf(GRAFT) })
      : null;
    // An .msi or .deb only installs an update of its own kind
    if (!canInstall(await getBundleType(), update.rawJson?.platforms)) {
      return show(
        [
          p(`Graft ${update.version} is out. You have ${update.currentVersion}.`),
          notes,
          p(
            { class: "graft-updates__note" },
            "The way Graft is installed here can't update itself, so download the new version from GitHub."
          ),
        ],
        [modalDismiss("Not now"), downloadPage("primary")]
      );
    }
    show(
      [p(`Graft ${update.version} is out. You have ${update.currentVersion}.`), notes],
      [modalDismiss("Not now"), button({ variant: "primary", onclick: () => install(update) }, "Update and restart")]
    );
  } catch (error) {
    problem("Graft found an update, but couldn't show it.", error);
  }

  async function install(found) {
    const status = working("Downloading…").render();
    const say = (text) => (status.lastChild.textContent = text);
    installing = true;
    dialog.querySelector(".klods-modal__close").disabled = true;
    show([status], []);
    let size = 0;
    let done = 0;
    try {
      await found.download((progress) => {
        if (progress.event === "Started") size = progress.data.contentLength ?? 0;
        if (progress.event === "Progress") {
          done += progress.data.chunkLength;
          if (size) say(`Downloading… ${Math.round((done / size) * 100)}%`);
        }
      });
      say("Installing…");
      // First, since on Windows installing closes Graft
      await sayUpdating(true);
      await found.install();
      say("Restarting…");
      await relaunch();
    } catch (error) {
      await sayUpdating(false);
      installing = false;
      dialog.querySelector(".klods-modal__close").disabled = false;
      problem(`Graft couldn't install ${found.version}, so you still have ${found.currentVersion}.`, error);
    }
  }
}

function working(text) {
  return p({ class: "graft-updates__working" }, [spinner(), text]);
}
