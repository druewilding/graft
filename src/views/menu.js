// A right-click menu. klods doesn't have one yet, so this could move there.
//
// items: { label, run, disabled, shortcut } or "-" for a line between groups.
// An item with `items` instead of `run` opens a submenu of its own, on hover,
// a click, → or ↩; ← or Escape goes back.

import { button, div, span } from "klods-js";

let closeOpenMenu = null;

function itemNode(item) {
  return button(
    {
      variant: "ghost",
      class: ["graft-menu__item", item.items && "graft-menu__item--sub"],
      role: "menuitem",
      disabled: item.disabled,
      "aria-haspopup": item.items ? "menu" : undefined,
    },
    [
      span({ class: "graft-menu__label" }, item.label),
      item.shortcut ? span({ class: "graft-menu__shortcut" }, item.shortcut) : null,
      item.items ? span({ class: "graft-menu__arrow", "aria-hidden": "true" }, "›") : null,
    ]
  );
}

// Puts a menu at x, y, or at altX if it would go off the right, and always
// inside the window
function place(el, x, y, altX = x) {
  const { innerWidth, innerHeight } = window;
  const { width, height } = el.getBoundingClientRect();
  const left = x + width > innerWidth - 4 ? altX : x;
  el.style.left = `${Math.max(4, Math.min(left, innerWidth - width - 4))}px`;
  el.style.top = `${Math.max(4, Math.min(y, innerHeight - height - 4))}px`;
}

const entries = (el) => [...el.querySelectorAll(":scope > .graft-menu__item:not(:disabled)")];

export function showMenu(event, items) {
  event.preventDefault();
  closeOpenMenu?.();

  // The open menus, the first one and then each submenu: { el, opener }
  const panels = [];
  const submenus = new WeakMap();

  function closeFrom(level) {
    while (panels.length > level) {
      const { el, opener } = panels.pop();
      el.remove();
      opener?.classList.remove("graft-menu__item--open");
    }
  }

  function openPanel(list, level, opener) {
    closeFrom(level);
    const el = div(
      { class: "graft-menu", role: "menu" },
      list.map((item) => (item === "-" ? div({ class: "graft-menu__separator", role: "separator" }) : itemNode(item)))
    ).render(document.body);
    const buttons = [...el.querySelectorAll(".graft-menu__item")];
    list
      .filter((item) => item !== "-")
      .forEach((item, i) => {
        const b = buttons[i];
        b.addEventListener("pointerenter", () => {
          if (b.disabled) return;
          b.focus();
          if (item.items) openSub(b, level);
          else closeFrom(level + 1);
        });
        if (item.items) {
          submenus.set(b, item.items);
          b.addEventListener("click", () => openSub(b, level, true));
        } else {
          b.addEventListener("click", () => {
            close();
            item.run();
          });
        }
      });
    panels[level] = { el, opener };
    return el;
  }

  function openSub(opener, level, focus = false) {
    if (panels[level + 1]?.opener !== opener) {
      const el = openPanel(submenus.get(opener), level + 1, opener);
      const rect = opener.getBoundingClientRect();
      const width = el.getBoundingClientRect().width;
      place(el, rect.right + 2, rect.top - 4, rect.left - width - 2);
      opener.classList.add("graft-menu__item--open");
    }
    if (focus) entries(panels[level + 1].el)[0]?.focus();
  }

  const root = openPanel(items, 0, null);
  // Under the button that opened it, or where the right-click was
  if (event.type === "contextmenu" || !event.currentTarget) {
    place(root, event.clientX, event.clientY);
  } else {
    const opener = event.currentTarget.closest(".graft-toolbar__split") ?? event.currentTarget;
    const rect = opener.getBoundingClientRect();
    place(root, rect.left, rect.bottom + 4);
  }
  entries(root)[0]?.focus();

  const levelOf = (el) => panels.findIndex((panel) => panel.el.contains(el));

  function onKey(keyEvent) {
    const level = Math.max(0, levelOf(document.activeElement));
    const { key } = keyEvent;
    if (!["Escape", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(key)) return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    if (key === "Escape" || key === "ArrowLeft") {
      if (level === 0) return key === "Escape" ? close() : undefined;
      const { opener } = panels[level];
      closeFrom(level);
      opener.focus();
    } else if (key === "ArrowRight") {
      if (submenus.has(document.activeElement)) openSub(document.activeElement, level, true);
    } else {
      const all = entries(panels[level].el);
      const step = key === "ArrowDown" ? 1 : -1;
      all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
    }
  }
  function onPointer(pointerEvent) {
    if (levelOf(pointerEvent.target) === -1) close();
  }
  function close() {
    closeFrom(0);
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
