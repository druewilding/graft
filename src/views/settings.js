// Settings (⌘, or Ctrl+,), for every tab, in tabs of their own: Appearance
// (light or dark, and the colours), Terminal (the `graft` command, in
// terminal.js) and Updates (which Graft this is, and checking for a newer
// one). Each setting is kept, and shown, as soon as it
// changes.

import { getVersion } from "@tauri-apps/api/app";
import {
  a,
  button,
  checkbox,
  closeModal,
  code,
  div,
  field,
  input,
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
  segmented,
  span,
  stack,
  tabPanel,
  tabs,
} from "klods-js";

import { openLink, prefs, setCheckForUpdates, setMode, setOwnColour, setPalette, terminalCommand } from "../app.js";
import { MODES, paletteColour, PALETTES } from "../theme.js";
import { terminal } from "./terminal.js";
import { checkForUpdates } from "./updates.js";

const DAILY_COLOR = "https://www.druewilding.com/daily-color/";

// What each control changes, by its name
const SETTERS = {
  checkForUpdates: (input) => setCheckForUpdates(input.checked),
  mode: (input) => setMode(input.value),
  palette: (input) => setPalette(input.value),
};

// Your own colour changes the page as it's picked, and chooses its palette
function pickOwnColour(event) {
  const colour = event.target.value;
  setOwnColour(colour);
  const dialog = event.target.closest(".graft-settings");
  dialog.querySelector('[name="palette"][value="own"]').checked = true;
  dialog.querySelector(".graft-settings__swatch--own").style.background = colour;
}

export async function openSettings() {
  if (document.querySelector(".graft-settings")) return;
  // In the page alone (npm run web:dev) there's no app to ask
  const [version, command] = await Promise.all([getVersion().catch(() => null), terminalCommand()]);
  if (document.querySelector(".graft-settings")) return;

  const dialog = modal(
    {
      class: "graft-settings",
      onclose: (event) => event.target.remove(),
      onchange: (event) => SETTERS[event.target.name]?.(event.target),
    },
    [
      modalPanel([
        modalHeader([modalTitle("Settings"), modalClose()]),
        modalBody(
          tabs({ class: "graft-settings__tabs" }, [
            tabPanel({ label: "Appearance" }, appearance()),
            tabPanel({ label: "Terminal" }, terminal(command)),
            tabPanel({ label: "Updates" }, updates(version)),
          ])
        ),
        modalActions([modalDismiss("Close")]),
      ]),
    ]
  ).render(document.body);
  openModal(dialog);
}

function appearance() {
  const today = paletteColour("daily");
  return stack({ class: "graft-dialog" }, [
    div({ class: "klods-field" }, [
      p({ class: "klods-label" }, "Mode"),
      segmented({ name: "mode", label: "Mode", value: prefs.mode, options: MODES }),
    ]),
    radioGroup(
      {
        legend: "Colours",
        class: "graft-settings__palettes",
        // Two columns, filled downwards, so Today's colour is under Graft's
        style: `--graft-palette-rows: ${Math.ceil(PALETTES.length / 2)}`,
      },
      PALETTES.map(({ value, label, colour }) =>
        radio({
          name: "palette",
          value,
          checked: prefs.palette === value,
          class: "graft-settings__palette",
          label: [
            span({
              class: ["graft-settings__swatch", value === "own" && "graft-settings__swatch--own"],
              style: `background: ${swatch(value, colour, today)}`,
              "aria-hidden": "true",
            }),
            label,
          ],
        })
      )
    ),
    field({ label: "Custom colour" }, (id) =>
      input({ type: "color", id, name: "ownColour", value: prefs.ownColour, oninput: pickOwnColour })
    ),
    p({ class: "graft-settings__note" }, [
      "Today's colour is ",
      code(today),
      ", from ",
      a(
        {
          href: DAILY_COLOR,
          onclick: (event) => {
            event.preventDefault();
            openLink(DAILY_COLOR);
          },
        },
        "daily-color"
      ),
      ". It changes at midnight.",
    ]),
  ]);
}

// The colour by each palette's name
function swatch(value, colour, today) {
  // Iris is klods' own accent, which every other palette replaces
  if (value === "iris") return "light-dark(#5b5bd6, #8a8aff)";
  if (value === "daily") return today;
  if (value === "own") return prefs.ownColour;
  return colour;
}

function updates(version) {
  return stack({ class: "graft-dialog" }, [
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
  ]);
}
