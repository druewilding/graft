import "klods-css";
import "./style.css";

import { badge, button, buttonGroup, div, h1, header, p, span } from "klods-js";

import {
  canCommit,
  chooseRepo,
  commit,
  currentBranch,
  fetchAll,
  moveCommitFile,
  moveFileCursor,
  moveSelection,
  onChange,
  openLastRepo,
  pull,
  push,
  refresh,
  selectAllFiles,
  setHistoryFocus,
  setView,
  state,
  toggleFiles,
} from "./app.js";
import { listen, shortcutLabel } from "./keys.js";
import { changeCount, changesView } from "./views/changes.js";
import { historyView } from "./views/history.js";
import { showMenu } from "./views/menu.js";
import { openNewBranch } from "./views/new-branch.js";

function branchInfo() {
  const branch = state.status?.branch;
  if (!branch) return null;
  const sync = [branch.ahead ? `↑${branch.ahead}` : "", branch.behind ? `↓${branch.behind}` : ""]
    .filter(Boolean)
    .join(" ");
  return span(
    { class: "graft-branch", title: branch.upstream ? `Tracks ${branch.upstream}` : "Not tracking a remote branch" },
    [branch.head ?? "No branch (detached HEAD)", sync ? span({ class: "graft-branch__sync" }, ` ${sync}`) : null]
  );
}

// "Pull ↓2", or just "Pull" when there's nothing to bring in
function countLabel(label, arrow, count) {
  return count ? `${label} ${arrow}${count}` : label;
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

function appHeader() {
  const { repo } = state;
  const changes = changeCount();
  return header({ class: "graft-header" }, [
    div({ class: "graft-header__repo" }, [
      h1({ class: "graft-title" }, repo ? repo.root.split(/[\\/]/).at(-1) : "Graft"),
      repo ? badge({ title: "The repository's object format" }, repo.objectFormat.toUpperCase()) : null,
      branchInfo(),
    ]),
    repo
      ? buttonGroup([
          viewButton("history", "History", "1"),
          viewButton("changes", changes ? `Changes (${changes})` : "Changes", "2"),
        ])
      : null,
    div({ class: "graft-header__actions" }, [
      state.busy ? span({ class: "graft-busy", role: "status" }, state.busy) : null,
      repo ? button({ onclick: openNewBranch, title: shortcutLabel("B", { shift: true }) }, "New branch…") : null,
      repo
        ? button(
            {
              onclick: fetchAll,
              disabled: Boolean(state.busy),
              title: `Fetch from every remote (${shortcutLabel("F", { shift: true })})`,
            },
            "Fetch"
          )
        : null,
      repo
        ? button(
            {
              onclick: () => pull(),
              oncontextmenu: (event) =>
                showMenu(event, [
                  { label: "Pull", run: () => pull() },
                  "-",
                  { label: "Pull, fast-forward only", run: () => pull("ff-only") },
                  { label: "Pull with rebase", run: () => pull("rebase") },
                  { label: "Pull with a merge", run: () => pull("merge") },
                ]),
              disabled: !currentBranch() || Boolean(state.busy),
              title: `Pull into ${currentBranch() ?? ""}, the way your git settings say (${shortcutLabel("L", { shift: true })}). Right-click to choose fast-forward only, rebase or merge.`,
            },
            countLabel("Pull", "↓", state.status?.branch.behind)
          )
        : null,
      repo
        ? button(
            {
              onclick: () => push(currentBranch()),
              oncontextmenu: (event) =>
                showMenu(event, [
                  { label: "Push", run: () => push(currentBranch()) },
                  { label: "Push and create a pull request", run: () => push(currentBranch(), { pullRequest: true }) },
                ]),
              disabled: !currentBranch() || Boolean(state.busy),
              title: `Push ${currentBranch() ?? ""} (${shortcutLabel("P", { shift: true })}). Right-click to create a pull request too.`,
            },
            countLabel("Push", "↑", state.status?.branch.ahead)
          )
        : null,
      button({ onclick: chooseRepo, title: shortcutLabel("O") }, "Open a repository…"),
    ]),
  ]);
}

function mainView() {
  if (!state.repo) return p({ class: "graft-empty" }, "Open a repository to see its history.");
  return state.view === "changes" ? changesView() : historyView();
}

// Redraws the whole window, keeping where each list was scrolled to and which
// box had the focus
function render() {
  const app = document.getElementById("app");
  const scroll = Object.fromEntries(
    [...app.querySelectorAll("[data-scroll]")].map((el) => [el.dataset.scroll, el.scrollTop])
  );
  const focused = document.activeElement?.id;
  app.replaceChildren();
  div({ class: "graft-app" }, [appHeader(), div({ class: "graft-main" }, mainView())]).render(app);
  for (const el of app.querySelectorAll("[data-scroll]")) el.scrollTop = scroll[el.dataset.scroll] ?? 0;
  if (focused) document.getElementById(focused)?.focus();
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
      document.querySelector(".graft-commit--selected")?.scrollIntoView({ block: "nearest" });
    }
  } else {
    await moveFileCursor(step, { shift });
    document.querySelector(".graft-file--current")?.scrollIntoView({ block: "nearest" });
  }
}

listen([
  { key: "o", run: chooseRepo },
  { key: "r", run: refresh },
  { key: "1", run: () => setView("history") },
  { key: "2", run: () => setView("changes") },
  { key: "b", shift: true, run: openNewBranch },
  { key: "p", shift: true, run: () => push(currentBranch()) },
  { key: "f", shift: true, run: fetchAll },
  { key: "l", shift: true, run: () => pull() },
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
  { key: " ", mod: false, run: () => state.view === "changes" && toggleFiles() },
  { key: "Enter", mod: false, run: () => state.view === "changes" && toggleFiles() },
]);

// Pick up what's changed in a terminal or editor whenever Graft comes back
// into focus
window.addEventListener("focus", () => refresh());

onChange(render);
render();
openLastRepo();
