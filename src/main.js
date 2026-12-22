import "klods-css";
import "./style.css";

import {
  badge,
  branchIcon,
  branchPlusIcon,
  button,
  buttonGroup,
  div,
  downloadIcon,
  fetchIcon,
  folderIcon,
  h1,
  h2,
  header,
  img,
  p,
  showMenu,
  span,
  toolbar,
  toolbarButton,
  toolbarGroup,
  uploadIcon,
} from "klods-js";

import iconUrl from "../assets/icon.svg";
import { nextExpiry } from "./activity.js";
import {
  canCommit,
  chooseRepo,
  clearChosenLines,
  closeTab,
  commit,
  currentBranch,
  moveCommitFile,
  moveFileCursor,
  moveSelection,
  moveTab,
  onChange,
  openAskedFor,
  openInNewTab,
  openRecent,
  prefs,
  recentRepos,
  refresh,
  requestName,
  restoreTabs,
  selectAllFiles,
  setHistoryFocus,
  setView,
  showTheme,
  stageLines,
  state,
  switchTab,
  tabList,
  toggleFiles,
} from "./app.js";
import { ROW_HEIGHT } from "./graph/draw.js";
import { listen, shortcutLabel } from "./keys.js";
import { updateMenu } from "./menu.js";
import { scrollQuietly } from "./scroll.js";
import { applyTheme } from "./theme.js";
import { openAddRemote } from "./views/add-remote.js";
import { changeCount, changesView } from "./views/changes.js";
import { openClone } from "./views/clone.js";
import { openDeleteBranch } from "./views/delete-branch.js";
import { openDiscard, openDiscardLines } from "./views/discard.js";
import { openDropStash } from "./views/drop-stash.js";
import { openFetch } from "./views/fetch.js";
import { historyView, mergeSelected, revealSelectedCommit, showRowsInView } from "./views/history.js";
import { openNewBranch } from "./views/new-branch.js";
import { drawPixelDiff } from "./views/pixel-diff.js";
import { openPull } from "./views/pull.js";
import { openPush } from "./views/push.js";
import { drawRings, ringsView } from "./views/rings.js";
import { openSettings } from "./views/settings.js";
import { openActivity, refreshActivity, statusBar } from "./views/status-bar.js";
import { checkForUpdates } from "./views/updates.js";

function branchInfo() {
  const branch = state.status?.branch;
  if (!branch) return null;
  return span(
    {
      class: "graft-branch",
      title: `${branch.head ?? "No branch"}\n${branch.upstream ? `Tracks ${branch.upstream}` : "Not tracking a remote branch"}`,
    },
    [branchIcon({ size: "small" }), span({ class: "graft-branch__name" }, branch.head ?? "No branch (detached HEAD)")]
  );
}

function viewButton(view, label, key) {
  const active = state.view === view;
  return button(
    {
      variant: active ? "primary" : "default",
      "aria-pressed": String(active),
      title: shortcutLabel(key),
      onclick: () => setView(view),
    },
    label
  );
}

function actions() {
  const branch = currentBranch();
  const busy = Boolean(state.busy);
  const { ahead = 0, behind = 0 } = state.status?.branch ?? {};
  return toolbar({ class: "graft-actions", "aria-label": "Actions" }, [
    toolbarGroup([
      toolbarButton({
        icon: branchPlusIcon(),
        id: "graft-action-branch",
        label: "Branch",
        title: `New branch, from the commit you're on (${shortcutLabel("B", { shift: true })})`,
        onclick: () => openNewBranch(),
        disabled: busy,
      }),
    ]),
    toolbarGroup([
      toolbarButton({
        icon: fetchIcon(),
        id: "graft-action-fetch",
        label: "Fetch",
        title: `Fetch (${shortcutLabel("F", { shift: true })})`,
        onclick: () => openFetch(),
        disabled: busy,
        menuLabel: "More about remotes",
        menu: [
          { label: "Fetch…", run: () => openFetch() },
          "-",
          { label: "Add a remote…", run: () => openAddRemote() },
        ],
      }),
      toolbarButton({
        icon: downloadIcon(),
        id: "graft-action-pull",
        label: "Pull",
        title: `Pull into ${branch ?? "the current branch"}, the way your git settings say (${shortcutLabel("L", { shift: true })})`,
        onclick: () => openPull(),
        disabled: !branch || busy,
        count: behind,
        countLabel: `${behind} ${behind === 1 ? "commit" : "commits"} to pull`,
        menuLabel: "More ways to pull",
        menu: [
          { label: "Pull…", run: () => openPull() },
          "-",
          { label: "Pull, fast-forward only…", run: () => openPull("ff-only") },
          { label: "Pull with rebase…", run: () => openPull("rebase") },
          { label: "Pull with a merge…", run: () => openPull("merge") },
        ],
      }),
      toolbarButton({
        icon: uploadIcon(),
        id: "graft-action-push",
        label: "Push",
        title: `Push ${branch ?? "the current branch"} (${shortcutLabel("P", { shift: true })})`,
        onclick: () => openPush(branch),
        disabled: !branch || busy,
        count: ahead,
        countLabel: `${ahead} ${ahead === 1 ? "commit" : "commits"} to push`,
        menuLabel: "More ways to push",
        menu: [
          { label: "Push…", run: () => openPush(branch) },
          {
            label: `Push and create a ${requestName()}…`,
            run: () => openPush(branch, { request: true }),
          },
          "-",
          { label: "Force push…", run: () => openPush(branch, { force: true }) },
        ],
      }),
    ]),
  ]);
}

function appHeader() {
  const { repo } = state;
  const changes = changeCount();
  return header({ class: "graft-header" }, [
    div({ class: "graft-header__repo" }, [
      div({ class: "graft-header__name" }, [
        h1({ class: "graft-title" }, repo.root.split(/[\\/]/).at(-1)),
        badge({ title: "The repository's object format" }, repo.objectFormat.toUpperCase().replace("SHA", "SHA-")),
      ]),
      branchInfo(),
    ]),
    buttonGroup({ class: "graft-header__views" }, [
      viewButton("history", "History", "1"),
      viewButton("changes", changes ? `Changes (${changes})` : "Changes", "2"),
      viewButton("rings", "Rings", "3"),
    ]),
    actions(),
  ]);
}

// One tab per open repository, and + to open another
function tabBar() {
  return div({ class: "graft-tabs", role: "tablist", "aria-label": "Repositories" }, [
    ...tabList().map((tab, i) =>
      div(
        {
          class: ["graft-tab", tab.active && "graft-tab--active"],
          role: "tab",
          "aria-selected": String(tab.active),
          title: tab.path ?? "",
          onclick: () => switchTab(i),
          // A middle click closes it, as in a browser
          onauxclick: (event) => event.button === 1 && closeTab(i),
        },
        [
          span({ class: "graft-tab__name" }, tab.name),
          tab.busy ? span({ class: "graft-tab__busy", title: tab.busy, "aria-label": tab.busy }) : null,
          button(
            {
              variant: "ghost",
              class: "graft-tab__close",
              "aria-label": `Close ${tab.name}`,
              title: tab.active ? `Close (${shortcutLabel("W")})` : "Close",
              onclick: (event) => {
                event.stopPropagation();
                closeTab(i);
              },
            },
            "×"
          ),
        ]
      )
    ),
    button(
      {
        variant: "ghost",
        class: "graft-tabs__new",
        "aria-label": "Open a repository in a new tab",
        title: `Open a repository in a new tab (${shortcutLabel("T")})`,
        onclick: openInNewTab,
      },
      "+"
    ),
  ]);
}

// An empty tab: what Graft is, a way to open a repository, and the ones
// opened recently
function welcome() {
  const open = new Set(tabList().map((tab) => tab.path));
  const recent = recentRepos().filter((path) => !open.has(path));
  return div({ class: "graft-welcome graft-scroll" }, [
    div({ class: "graft-welcome__inner" }, [
      img({ class: "graft-welcome__icon", src: iconUrl, alt: "" }),
      h1({ class: "graft-welcome__title" }, "Graft"),
      p({ class: "graft-welcome__lead" }, "Open a repository to see its branches, merges and tags."),
      div({ class: "graft-welcome__actions" }, [
        button({ variant: "primary", class: "graft-welcome__open", onclick: chooseRepo, title: shortcutLabel("O") }, [
          folderIcon(),
          "Open a repository…",
        ]),
        button({ class: "graft-welcome__open", onclick: () => openClone() }, [downloadIcon(), "Clone a repository…"]),
      ]),
      recent.length > 0
        ? div({ class: "graft-welcome__recent" }, [
            h2({ class: "graft-welcome__heading" }, "Recent"),
            ...recent.map((path) => {
              const parts = path.split(/[\\/]/);
              return button({ variant: "ghost", class: "graft-recent", title: path, onclick: () => openRecent(path) }, [
                span({ class: "graft-recent__name" }, parts.at(-1)),
                span({ class: "graft-recent__path" }, parts.slice(0, -1).join("/")),
              ]);
            }),
          ])
        : null,
    ]),
  ]);
}

function mainView() {
  if (!state.repo) return welcome();
  if (state.view === "changes") return changesView();
  return state.view === "rings" ? ringsView() : historyView();
}

// Every row in the history is this tall, in the CSS as well, since its
// scrolling counts on it
document.documentElement.style.setProperty("--graft-row-height", `${ROW_HEIGHT}px`);

// The scroll positions of the tab the window was last drawn for
let drawnScroll = null;
let expiring = null;

// Redraws the whole window, keeping where each list was scrolled to (in each
// tab) and which box had the focus
function render() {
  const app = document.getElementById("app");
  // Kept for the tab that was on screen, which may not be the one about to be
  if (drawnScroll) {
    for (const key of Object.keys(drawnScroll)) delete drawnScroll[key];
    for (const el of app.querySelectorAll("[data-scroll]")) drawnScroll[el.dataset.scroll] = el.scrollTop;
  }
  drawnScroll = state.scroll ?? null;
  const scroll = drawnScroll ?? {};
  // A toolbar's ▾ has no id of its own, so it's found again by its button's
  const active = document.activeElement;
  const focused = active?.id;
  const moreOf = active?.matches(".klods-toolbar__more") ? active.previousElementSibling?.id : null;
  app.replaceChildren();
  div({ class: ["graft-app", !state.repo && "graft-app--empty"] }, [
    tabBar(),
    state.repo ? appHeader() : null,
    div({ class: "graft-main" }, mainView()),
    state.repo ? statusBar() : null,
  ]).render(app);
  refreshActivity();
  updateMenu();
  // Once the oldest activity is a day old, it's taken out of the status bar,
  // its list and the menu
  clearTimeout(expiring);
  const wait = nextExpiry(state.activity);
  if (wait != null) expiring = setTimeout(render, wait);
  document.title = state.repo ? `${state.repo.root.split(/[\\/]/).at(-1)} · Graft` : "Graft";
  for (const el of app.querySelectorAll("[data-scroll]")) scrollQuietly(el, scroll[el.dataset.scroll] ?? 0);
  showRowsInView();
  drawRings();
  drawPixelDiff();
  if (moreOf) document.getElementById(moreOf)?.nextElementSibling?.focus();
  else if (focused) document.getElementById(focused)?.focus();
}

// Up and down move through the commits, or through the changed files
async function arrow(step, shift = false) {
  if (state.view === "history") {
    if (shift) return;
    if (state.historyFocus === "files" && state.selectedCommit) {
      await moveCommitFile(step);
      document.querySelector(".graft-details .graft-file--selected")?.scrollIntoView({ block: "nearest" });
    } else {
      moveSelection(step);
      revealSelectedCommit();
    }
  } else if (state.view === "changes") {
    await moveFileCursor(step, { shift });
    document.querySelector(".graft-file--current")?.scrollIntoView({ block: "nearest" });
  }
}

// ⌘⌫ offers to delete the selected commit's branch, local or remote. With
// more than one, a menu by the commit asks which. The branch you're on can't
// be deleted.
function deleteSelectedBranch() {
  if (state.view !== "history") return;
  const commit = state.commits.find((c) => c.hash === state.selectedCommit);
  if (commit?.stash) return openDropStash(commit);
  const refs = commit?.refs ?? [];
  // Your own branches first, since deleting a remote one is for everyone
  const branches = [
    ...refs.filter((ref) => ref.type === "branch" && !ref.current),
    ...refs.filter((ref) => ref.type === "remote"),
  ];
  if (branches.length === 1) return openDeleteBranch(branches[0]);
  if (branches.length === 0) return;
  revealSelectedCommit();
  const row = document.querySelector(".graft-commit--selected .graft-commit__subject")?.getBoundingClientRect();
  showMenu(
    { preventDefault() {}, type: "contextmenu", clientX: row?.left ?? 0, clientY: row?.bottom ?? 0 },
    branches.map((ref) => ({ label: `Delete ${ref.name}…`, run: () => openDeleteBranch(ref) }))
  );
  // Nothing opened it that klods could name it after
  [...document.querySelectorAll(".klods-menu--floating")].at(-1)?.setAttribute("aria-label", "Delete which branch?");
}

listen([
  { key: "o", run: chooseRepo },
  { key: "t", run: openInNewTab },
  { key: "w", run: () => closeTab() },
  { key: "Tab", ctrl: true, mod: false, run: () => moveTab(1) },
  { key: "Tab", ctrl: true, mod: false, shift: true, run: () => moveTab(-1) },
  { key: "[", code: "BracketLeft", shift: true, run: () => moveTab(-1) },
  { key: "]", code: "BracketRight", shift: true, run: () => moveTab(1) },
  { key: "r", run: () => refresh() },
  { key: ",", run: openSettings },
  { key: "1", run: () => setView("history") },
  { key: "2", run: () => setView("changes") },
  { key: "3", run: () => setView("rings") },
  { key: "b", shift: true, run: openNewBranch },
  { key: "p", shift: true, run: () => openPush(currentBranch()) },
  { key: "f", shift: true, run: openFetch },
  { key: "l", shift: true, run: () => openPull() },
  { key: "m", shift: true, run: mergeSelected },
  { key: "a", shift: true, run: openActivity },
  // In the history, ⌘⌫ deletes a branch; in the changes, ⌫ or ⌘⌫ discards
  // the selected files' changes, or the lines chosen in the diff, after asking
  { key: "Backspace", run: () => (state.view === "changes" ? discardChosen() : deleteSelectedBranch()) },
  { key: "Backspace", mod: false, run: () => state.view === "changes" && discardChosen() },
  {
    key: "Enter",
    inText: true,
    run: () => {
      if (state.view === "changes" && canCommit()) commit();
    },
  },
  { key: "ArrowDown", mod: false, run: () => arrow(1) },
  { key: "ArrowRight", mod: false, run: () => state.view === "history" && setHistoryFocus("files") },
  { key: "ArrowLeft", mod: false, run: () => state.view === "history" && setHistoryFocus("commits") },
  { key: "ArrowUp", mod: false, run: () => arrow(-1) },
  { key: "ArrowDown", mod: false, shift: true, run: () => arrow(1, true) },
  { key: "ArrowUp", mod: false, shift: true, run: () => arrow(-1, true) },
  { key: "a", run: () => state.view === "changes" && selectAllFiles() },
  // Space or ↩ stages or unstages the selected files, or the lines chosen in
  // the diff, and Escape lets go of those lines
  { key: " ", mod: false, run: () => state.view === "changes" && stageChosen() },
  { key: "Enter", mod: false, run: () => state.view === "changes" && stageChosen() },
  { key: "Escape", mod: false, run: () => state.view === "changes" && clearChosenLines() },
]);

// Lines chosen in the staged diff are unstaged before they're discarded
function discardChosen() {
  if (!state.diff?.chosen?.length) return openDiscard();
  if (!state.diff.staged) openDiscardLines();
}

function stageChosen() {
  return state.diff?.chosen?.length ? stageLines() : toggleFiles();
}

// Pick up what's changed in a terminal or editor whenever Graft comes back
// into focus, and the day's colour if it's a new day
window.addEventListener("focus", () => {
  applyTheme(prefs);
  refresh();
});

showTheme();
onChange(render);
render();
// The tabs from last time first, then any folder Graft was opened with
restoreTabs().then(openAskedFor);
// Looked for last, so it never holds up the repositories
if (prefs.checkForUpdates) checkForUpdates({ quiet: true });
