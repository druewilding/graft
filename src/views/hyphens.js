// Branch and remote names can't have spaces, so they're typed as hyphens. For
// a text box's oninput.
export function hyphenate(event) {
  const box = event.target;
  if (!/\s/.test(box.value)) return;
  const caret = box.selectionStart;
  box.value = box.value.replace(/\s/g, "-");
  box.setSelectionRange(caret, caret);
}
