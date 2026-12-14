// A right-click menu. klods doesn't have one yet, so this could move there.
//
// items: { label, run, disabled } or "-" for a line between groups

import { button, div } from "klods-js";

let closeOpenMenu = null;

export function showMenu(event, items) {
  event.preventDefault();
  closeOpenMenu?.();

  const menu = div(
    { class: "graft-menu", role: "menu" },
    items.map((item) =>
      item === "-"
        ? div({ class: "graft-menu__separator", role: "separator" })
        : button(
            {
              variant: "ghost",
              class: "graft-menu__item",
              role: "menuitem",
              disabled: item.disabled,
              onclick: () => {
                close();
                item.run();
              },
            },
            item.label
          )
    )
  ).render(document.body);

  // Keep it inside the window
  const { innerWidth, innerHeight } = window;
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(event.clientX, innerWidth - width - 4)}px`;
  menu.style.top = `${Math.min(event.clientY, innerHeight - height - 4)}px`;

  const entries = () => [...menu.querySelectorAll(".graft-menu__item:not(:disabled)")];
  entries()[0]?.focus();

  function onKey(keyEvent) {
    if (keyEvent.key === "Escape") return close();
    if (keyEvent.key !== "ArrowDown" && keyEvent.key !== "ArrowUp") return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    const all = entries();
    const step = keyEvent.key === "ArrowDown" ? 1 : -1;
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
  }
  function onPointer(pointerEvent) {
    if (!menu.contains(pointerEvent.target)) close();
  }
  function close() {
    menu.remove();
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("pointerdown", onPointer, true);
    window.removeEventListener("blur", close);
    closeOpenMenu = null;
  }

  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onPointer, true);
  window.addEventListener("blur", close);
  closeOpenMenu = close;
}
