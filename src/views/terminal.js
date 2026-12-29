// The Terminal tab in Settings: installs the `graft` command, which opens a
// folder in Graft, and says how to set it up by hand

import { alert, button, code, copyIcon, details, div, p, pre, spinner, stack, summary } from "klods-js";

import { installTerminalCommand, terminalCommand } from "../app.js";
import { byHand, terminalStatus } from "../terminal.js";

// `command` is null in the page alone (npm run web:dev), with no app to ask
export function terminal(command, { error = null, note = null } = {}) {
  if (!command) return p("The graft command can only be set up from the app.");
  const { ok, text } = terminalStatus(command);
  // Installed, but it doesn't run: installing it again wouldn't help
  const stuck = Boolean(command.installed) && !ok;
  return stack({ class: "graft-dialog graft-terminal" }, [
    p([
      "Type ",
      code("graft"),
      " in a terminal to open the folder you're in, or ",
      code("graft some/folder"),
      " to open another one.",
    ]),
    // Always there, so a screen reader says what's put in it
    div({ role: "status" }, [
      error ? alert({ variant: "danger" }, error) : null,
      !error && text ? alert({ variant: ok ? "success" : "warning" }, text) : null,
      note ? p({ class: "graft-settings__note" }, note) : null,
    ]),
    button(
      { class: "graft-settings__check graft-terminal__install", onclick: install },
      command.installed ? "Install it again" : "Install the graft command"
    ),
    command.installed || command.system === "windows"
      ? null
      : p({ class: "graft-settings__note" }, "Your computer may ask for your password."),
    instructions(command, Boolean(error) || stuck),
  ]);
}

function instructions(command, open) {
  const { before, copy, after } = byHand(command);
  return details({ class: "graft-terminal__by-hand", open }, [
    summary("Set it up by hand"),
    stack({ class: "graft-dialog", gap: 2 }, [
      p(before),
      pre({ class: "graft-terminal__copy" }, code(copy)),
      button(
        {
          class: "graft-settings__check",
          onclick: async (event) => {
            const pressed = event.currentTarget;
            await navigator.clipboard.writeText(copy);
            pressed.lastChild.textContent = "Copied";
          },
        },
        [copyIcon({ size: "small" }), "Copy"]
      ),
      p(after),
    ]),
  ]);
}

async function install(event) {
  const pressed = event.currentTarget;
  const panel = pressed.closest(".graft-terminal");
  pressed.disabled = true;
  pressed.replaceChildren(spinner().render(), "Installing…");
  const outcome = await installTerminalCommand();
  const now = terminal(await terminalCommand(), outcome).render();
  panel.replaceWith(now);
  // Unless Settings was closed in the meantime
  now.querySelector(".graft-terminal__install")?.focus();
}
