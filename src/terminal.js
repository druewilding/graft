// The words for setting up the `graft` command, from what the Rust
// `terminal_command` says: { system, app, installed, current, runs }

// Whether the command works, what to say about it, and whether it's stuck:
// installed, but where installing it again wouldn't help
export function terminalStatus({ system, installed, current, runs }) {
  if (!installed) {
    if (!runs) return { ok: false, text: null };
    // The .deb comes with one, which runs Graft without letting go of the terminal
    if (runs === "/usr/bin/graft") return { ok: false, text: null };
    return { ok: false, text: `Typing graft runs a different command at the moment, at ${runs}.` };
  }
  if (!runs) {
    return {
      ok: false,
      stuck: true,
      text: `The graft command is at ${installed}, but your terminal doesn't look in that folder. Set it up by hand instead.`,
    };
  }
  if (!samePath(system, installed, runs)) {
    return {
      ok: false,
      stuck: true,
      text: `The graft command is at ${installed}, but typing graft runs ${runs} instead, which comes first.`,
    };
  }
  if (!current) {
    return {
      ok: false,
      text: `The graft command at ${installed} is out of date, or opens a Graft that's somewhere else. Install it again to open this one.`,
    };
  }
  return { ok: true, text: `The graft command is installed, at ${installed}.` };
}

// Windows doesn't mind about capitals
function samePath(system, a, b) {
  return system === "windows" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

// How to do without the installed command: what to do, what to copy, and what
// to do after that
export function byHand({ system, app }) {
  if (system === "windows") {
    return {
      before:
        "Search for “environment variables” in the Start menu and choose “Edit environment variables for your account”. Then edit Path, and add this folder:",
      copy: app.slice(0, app.lastIndexOf("\\")),
      after:
        "In a new terminal, type graft . to open the folder you're in. The dot is needed when it's set up this way.",
    };
  }
  const mac = system === "macos";
  return {
    before: mac
      ? "Add this line to the end of ~/.zshrc (or ~/.bashrc, if you use Bash):"
      : "Add this line to the end of ~/.bashrc (or ~/.zshrc, if you use Zsh):",
    copy: mac
      ? 'graft() { open -a Graft "${1:-.}"; }'
      : // The whole path, since an AppImage starts in a folder of its own
        `graft() { (folder=$(CDPATH= cd -- "\${1:-.}" && pwd) && { nohup ${quoted(app)} "$folder" >/dev/null 2>&1 & }); }`,
    after: "Then open a new terminal.",
  };
}

function quoted(text) {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
