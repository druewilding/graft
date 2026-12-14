// Keyboard shortcuts. ⌘ on a Mac is Ctrl on Windows and Linux.

export const isMac = /Mac/.test(navigator.platform);

export function shortcutLabel(key, { shift = false } = {}) {
  const names = { Enter: isMac ? "↩" : "Enter" };
  const name = names[key] ?? key.toUpperCase();
  if (isMac) return `${shift ? "⇧" : ""}⌘${name}`;
  return `Ctrl+${shift ? "Shift+" : ""}${name}`;
}

// shortcuts: [{ key, shift, run, inText }]. A shortcut only fires while typing
// in a text box if it says inText.
export function listen(shortcuts) {
  document.addEventListener("keydown", (event) => {
    const mod = isMac ? event.metaKey : event.ctrlKey;
    const typing = event.target.closest("input, textarea, select, [contenteditable]");
    for (const shortcut of shortcuts) {
      if ((shortcut.mod ?? true) !== mod) continue;
      if (Boolean(shortcut.shift) !== event.shiftKey) continue;
      if (event.key.toLowerCase() !== shortcut.key.toLowerCase()) continue;
      if (typing && !shortcut.inText) continue;
      event.preventDefault();
      shortcut.run(event);
      return;
    }
  });
}
