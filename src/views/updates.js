// Checks for a newer Graft, and offers to install it and restart. Tauri's
// updater asks for latest.json on the newest release on GitHub (see
// plugins.updater in tauri.conf.json, and scripts/latest-json.js), and only
// installs an update signed with Graft's own key.

import { getVersion } from "@tauri-apps/api/app";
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
  stack,
} from "klods-js";

import { openLink } from "../app.js";
import { markdownView } from "./markdown.js";
import { spinner } from "./status-bar.js";

const RELEASES = "https://github.com/druewilding/graft/releases/latest";

// One dialog, whose insides change as it goes: checking, then what it found
export async function checkForUpdates() {
  if (document.querySelector(".graft-updates")) return;
  const body = stack({ class: "graft-dialog" }, [p({ class: "graft-updates__working" }, [spinner(), "Checking…"])]);
  const actions = modalActions([modalDismiss("Close")]);
  const dialog = modal({ class: "graft-updates", onclose: (event) => event.target.remove() }, [
    modalPanel([modalHeader([modalTitle("Check for updates"), modalClose()]), modalBody(body), actions]),
  ]).render(document.body);
  openModal(dialog);

  const show = (content, buttons = [modalDismiss("Close")]) => {
    const render = (part) => (part instanceof Node ? part : part.render());
    dialog.querySelector(".graft-dialog").replaceChildren(...content.map(render));
    dialog.querySelector(".klods-modal__actions").replaceChildren(...buttons.map(render));
    dialog.querySelector(".klods-modal__actions .klods-button:last-child")?.focus();
  };
  const downloadPage = () => button({ onclick: () => openLink(RELEASES) }, "Open the download page");

  let update;
  try {
    update = await check();
  } catch (error) {
    return show(
      [
        p("Graft couldn't check for updates."),
        // Right after a release, the apps take a few minutes to build
        p(
          { class: "graft-updates__note" },
          "If a new version came out in the last few minutes, it may still be on its way: try again soon."
        ),
        p({ class: "graft-updates__error" }, String(error)),
      ],
      [downloadPage(), modalDismiss("Close")]
    );
  }

  if (!update) {
    return show([p(`You have the newest Graft, version ${await getVersion()}.`)]);
  }

  show(
    [
      p(`Graft ${update.version} is out. You have ${update.currentVersion}.`),
      update.body ? markdownView(update.body, { class: "graft-updates__notes" }) : null,
    ].filter(Boolean),
    [modalDismiss("Not now"), button({ variant: "primary", onclick: () => install(update) }, "Update and restart")]
  );

  async function install(found) {
    const status = p({ class: "graft-updates__working" }, [spinner(), "Downloading…"]).render();
    // Nothing to press while it downloads and installs
    show([status], []);
    let size = 0;
    let done = 0;
    try {
      await found.downloadAndInstall((progress) => {
        if (progress.event === "Started") size = progress.data.contentLength ?? 0;
        if (progress.event === "Progress") {
          done += progress.data.chunkLength;
          if (size) status.lastChild.textContent = `Downloading… ${Math.round((done / size) * 100)}%`;
        }
        if (progress.event === "Finished") status.lastChild.textContent = "Installing…";
      });
    } catch (error) {
      return show(
        [
          p(`Graft couldn't install ${found.version}, so you still have ${found.currentVersion}.`),
          p({ class: "graft-updates__error" }, String(error)),
          // Like a Linux .deb, which can't replace itself
          p({ class: "graft-updates__note" }, "You can download it from GitHub instead."),
        ],
        [downloadPage(), modalDismiss("Close")]
      );
    }
    status.lastChild.textContent = "Restarting…";
    await relaunch();
  }
}
