// The menu bar. On a Mac it's the menus at the top of the screen; on Windows
// and Linux, the window's menu bar. It's rebuilt when the tabs change, so the
// Window menu always lists them.
//
// The keyboard shortcuts are handled in the page (src/main.js), which sees
// them first; the menu shows them so they can be found, and catches them when
// the page doesn't, such as ⌘W while typing a commit message.

import { Menu, Submenu } from "@tauri-apps/api/menu";

import { recent } from "./activity.js";
import {
  chooseRepo,
  closeTab,
  currentBranch,
  moveTab,
  openInNewTab,
  refresh,
  requestName,
  setView,
  state,
  switchTab,
  tabList,
} from "./app.js";
import { isMac } from "./keys.js";
import { openAddRemote } from "./views/add-remote.js";
import { openClone } from "./views/clone.js";
import { openFetch } from "./views/fetch.js";
import { mergeSelected } from "./views/history.js";
import { openNewBranch } from "./views/new-branch.js";
import { openPull } from "./views/pull.js";
import { openPush } from "./views/push.js";
import { openSettings } from "./views/settings.js";
import { openActivity } from "./views/status-bar.js";

const separator = { item: "Separator" };

// A new one for each menu, since Tauri takes the action out of the item it's
// given: one shared item would only work in the first menu built
function settings() {
  return { text: "Settings…", accelerator: "CmdOrCtrl+,", action: () => openSettings() };
}

async function build() {
  const tabs = tabList();
  const repo = Boolean(state.repo);
  const branch = Boolean(currentBranch());

  const app = await Submenu.new({
    text: "Graft",
    items: [
      { item: { About: null } },
      separator,
      settings(),
      separator,
      { item: "Services" },
      separator,
      { item: "Hide" },
      { item: "HideOthers" },
      { item: "ShowAll" },
      separator,
      { item: "Quit" },
    ],
  });

  const file = await Submenu.new({
    text: "File",
    items: [
      { text: "New tab…", accelerator: "CmdOrCtrl+T", action: () => openInNewTab() },
      { text: "Open in this tab…", accelerator: "CmdOrCtrl+O", action: () => chooseRepo() },
      { text: "Clone a repository…", action: () => openClone() },
      separator,
      { text: "Close tab", accelerator: "CmdOrCtrl+W", action: () => closeTab() },
      // The Graft menu has Settings and Quit on a Mac; elsewhere they go here
      ...(isMac ? [] : [separator, settings(), separator, { item: "Quit" }]),
    ],
  });

  // Without these, copy and paste stop working in text boxes
  const edit = await Submenu.new({
    text: "Edit",
    items: [
      { item: "Undo" },
      { item: "Redo" },
      separator,
      { item: "Cut" },
      { item: "Copy" },
      { item: "Paste" },
      { item: "SelectAll" },
    ],
  });

  const view = await Submenu.new({
    text: "View",
    items: [
      { text: "History", accelerator: "CmdOrCtrl+1", enabled: repo, action: () => setView("history") },
      { text: "Changes", accelerator: "CmdOrCtrl+2", enabled: repo, action: () => setView("changes") },
      { text: "Rings", accelerator: "CmdOrCtrl+3", enabled: repo, action: () => setView("rings") },
      separator,
      {
        text: "Recent activity",
        accelerator: "CmdOrCtrl+Shift+A",
        enabled: repo && recent(state.activity).length > 0,
        action: () => openActivity(),
      },
      { text: "Refresh", accelerator: "CmdOrCtrl+R", enabled: repo, action: () => refresh() },
      separator,
      { item: "Fullscreen" },
    ],
  });

  const repository = await Submenu.new({
    text: "Repository",
    items: [
      { text: "New branch…", accelerator: "CmdOrCtrl+Shift+B", enabled: repo, action: () => openNewBranch() },
      separator,
      { text: "Fetch…", accelerator: "CmdOrCtrl+Shift+F", enabled: repo, action: () => openFetch() },
      { text: "Pull…", accelerator: "CmdOrCtrl+Shift+L", enabled: branch, action: () => openPull() },
      { text: "Push…", accelerator: "CmdOrCtrl+Shift+P", enabled: branch, action: () => openPush(currentBranch()) },
      {
        text: `Push and create a ${requestName()}…`,
        enabled: branch,
        action: () => openPush(currentBranch(), { request: true }),
      },
      { text: "Force push…", enabled: branch, action: () => openPush(currentBranch(), { force: true }) },
      separator,
      { text: "Add a remote…", enabled: repo, action: () => openAddRemote() },
      separator,
      {
        text: "Merge into the current branch…",
        accelerator: "CmdOrCtrl+Shift+M",
        enabled: branch,
        action: mergeSelected,
      },
    ],
  });

  const windowMenu = await Submenu.new({
    text: "Window",
    items: [
      { item: "Minimize" },
      { item: "Zoom" },
      separator,
      { text: "Next tab", accelerator: "Ctrl+Tab", enabled: tabs.length > 1, action: () => moveTab(1) },
      { text: "Previous tab", accelerator: "Ctrl+Shift+Tab", enabled: tabs.length > 1, action: () => moveTab(-1) },
      separator,
      ...tabs.map((tab, i) => ({ text: tab.name, checked: tab.active, action: () => switchTab(i) })),
      ...(isMac ? [separator, { item: "BringAllToFront" }] : []),
    ],
  });

  const menu = await Menu.new({
    items: [...(isMac ? [app] : []), file, edit, view, repository, windowMenu],
  });
  const previous = await menu.setAsAppMenu();
  // On a Mac, this is also where it lists the app's windows
  if (isMac) await windowMenu.setAsWindowsMenuForNSApp();
  await previous?.close();
}

// What the menu shows that can change. It's only rebuilt when this does.
function summary() {
  return JSON.stringify([
    tabList().map((tab) => [tab.name, tab.active]),
    Boolean(state.repo),
    Boolean(currentBranch()),
    recent(state.activity).length > 0,
    requestName(),
  ]);
}

let shown = null;
let building = Promise.resolve();

export function updateMenu() {
  const now = summary();
  if (now === shown) return;
  shown = now;
  // One at a time, so a quick run of changes can't build menus out of order
  building = building.then(build).catch((error) => console.error("Couldn't build the menu", error));
}
