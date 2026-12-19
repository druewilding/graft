// Keyboard shortcuts. ⌘ on a Mac is Ctrl on Windows and Linux.

export const isMac = /Mac/.test(navigator.platform);

// With mod: false, the key on its own, or with just ⇧
export function shortcutLabel(key, { shift = false, mod = true } = {}) {
  const names = { Enter: isMac ? "↩" : "Enter", Backspace: isMac ? "⌫" : "Backspace", Escape: "Esc" };
  const name = names[key] ?? key.toUpperCase();
  if (isMac) return `${shift ? "⇧" : ""}${mod ? "⌘" : ""}${name}`;
  return `${mod ? "Ctrl+" : ""}${shift ? "Shift+" : ""}${name}`;
}

// shortcuts: [{ key, shift, run, inText, ctrl, code }]. A shortcut only fires
// while typing in a text box if it says inText. `ctrl` means the Control key
// on every system (for ⌃Tab), and `code` matches the key's place on the
// keyboard rather than what it types (for ⇧⌘[, which is ⌥ on some layouts).
export function listen(shortcuts) {
  document.addEventListener("keydown", (event) => {
    const mod = isMac ? event.metaKey : event.ctrlKey;
    // An open dialog or right-click menu has its own keys: ↩ presses its
    // focused button
    if (event.target.closest("dialog[open], .klods-menu")) return;
    // So is a key something on the page has used already, like ← and → in
    // the toolbar
    if (event.defaultPrevented) return;
    // Space and ↩ on a focused button, link or tab press it, rather than
    // doing what they do elsewhere (staging the selected files)
    if (
      !mod &&
      !event.ctrlKey &&
      [" ", "Enter"].includes(event.key) &&
      event.target.closest("button, a[href], [role=tab]")
    )
      return;
    const typing = event.target.closest("input, textarea, select, [contenteditable]");
    for (const shortcut of shortcuts) {
      if (shortcut.ctrl ? !event.ctrlKey || (isMac && event.metaKey) : (shortcut.mod ?? true) !== mod) continue;
      if (Boolean(shortcut.shift) !== event.shiftKey) continue;
      if (shortcut.code ? event.code !== shortcut.code : event.key.toLowerCase() !== shortcut.key.toLowerCase())
        continue;
      if (typing && !shortcut.inText) continue;
      event.preventDefault();
      shortcut.run(event);
      return;
    }
  });
}
