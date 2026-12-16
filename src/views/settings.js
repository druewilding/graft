// Settings (⌘, or Ctrl+,), for every tab: which Graft this is, and checking
// for a newer one. Each setting is kept as soon as it changes.

import { getVersion } from "@tauri-apps/api/app";
import {
  button,
  checkbox,
  closeModal,
  h3,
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

import { prefs, setCheckForUpdates } from "../app.js";
import { checkForUpdates } from "./updates.js";

export async function openSettings() {
  if (document.querySelector(".graft-settings")) return;
  // In the page alone (npm run web:dev) there's no app to ask
  const version = await getVersion().catch(() => null);

  const dialog = modal({ class: "graft-settings", onclose: (event) => event.target.remove() }, [
    modalPanel([
      modalHeader([modalTitle("Settings"), modalClose()]),
      modalBody(
        stack(
          {
            class: "graft-dialog",
            onchange: (event) => {
              if (event.target.name === "checkForUpdates") setCheckForUpdates(event.target.checked);
            },
          },
          [
            h3({ class: "graft-settings__heading" }, "Updates"),
            version ? p(`You have Graft ${version}.`) : null,
            checkbox({
              label: "Check for updates when Graft opens",
              name: "checkForUpdates",
              checked: prefs.checkForUpdates,
            }),
            button(
              {
                class: "graft-settings__check",
                onclick: (event) => {
                  closeModal(event.target);
                  checkForUpdates();
                },
              },
              "Check for updates now…"
            ),
          ]
        )
      ),
      modalActions([modalDismiss("Close")]),
    ]),
  ]).render(document.body);
  openModal(dialog);
}
