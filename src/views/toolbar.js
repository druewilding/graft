// A toolbar: icon buttons with a short label underneath, an optional count
// badge, and an optional ▾ for more choices. Written the way a klods component
// would be (BEM classes, a builder each), so it could move into klods.

import { button, div, span } from "klods-js";

import { chevronIcon } from "../icons.js";
import { showMenu } from "./menu.js";

export function toolbar(children) {
  return div({ class: "graft-toolbar", role: "toolbar" }, children);
}

export function toolbarGroup(children) {
  return div({ class: "graft-toolbar__group" }, children);
}

// { icon, label, onclick, title, disabled, count, menu }. With a menu, the ▾
// opens it, and so does right-clicking the button.
export function toolbarButton({ icon, label, onclick, title, disabled = false, count = 0, menu = null }) {
  const main = button(
    {
      variant: "ghost",
      class: "graft-toolbar__button",
      title,
      disabled,
      onclick,
      oncontextmenu: menu && !disabled ? (event) => showMenu(event, menu) : undefined,
    },
    [
      span({ class: "graft-toolbar__icon" }, [
        icon(),
        count
          ? span(
              { class: "graft-toolbar__count", "aria-label": `${count} commits` },
              count > 99 ? "99+" : String(count)
            )
          : null,
      ]),
      span({ class: "graft-toolbar__label" }, label),
    ]
  );
  if (!menu) return main;
  return div({ class: "graft-toolbar__split" }, [
    main,
    button(
      {
        variant: "ghost",
        class: "graft-toolbar__more",
        "aria-label": `More ways to ${label.toLowerCase()}`,
        "aria-haspopup": "menu",
        disabled,
        onclick: (event) => showMenu(event, menu),
      },
      chevronIcon({ size: 12 })
    ),
  ]);
}
