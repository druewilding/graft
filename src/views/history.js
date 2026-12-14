// Every commit, with the branch graph down the left

import { badge, code, div, p, raw, span } from "klods-js";

import { headCommit, push, selectCommit, setHistoryFocus, state, switchBranch } from "../app.js";
import { drawRow, LANE_WIDTH } from "../graph/draw.js";
import { openDeleteBranch } from "./delete-branch.js";
import { commitDetails } from "./details.js";
import { showMenu } from "./menu.js";
import { openNewBranch } from "./new-branch.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const refVariants = {
  branch: "accent",
  remote: "info",
  tag: "warning",
  head: "danger",
  stash: "default",
  other: "default",
};
const refTitles = {
  branch: "Branch: double-click to switch to it, or right-click to push it",
  remote: "Remote branch: double-click to switch to a local copy, or bring yours up to date",
  tag: "Tag",
  head: "HEAD, with no branch",
  stash: "Stash",
  other: "",
};

function refBadge(ref) {
  const switchable = ref.type === "branch" || ref.type === "remote";
  return badge(
    {
      variant: refVariants[ref.type],
      class: ["graft-ref", ref.current && "graft-ref--current"],
      title: ref.current ? "The current branch" : refTitles[ref.type],
      ondblclick: switchable ? () => switchBranch(ref) : undefined,
    },
    ref.name
  );
}

function commitMenu(event, commit) {
  selectCommit(commit.hash);
  const items = [{ label: "New branch from here…", run: () => openNewBranch(commit.hash) }];
  for (const ref of commit.refs) {
    if (ref.type === "branch") {
      items.push(
        "-",
        { label: `Switch to ${ref.name}`, disabled: ref.current, run: () => switchBranch(ref) },
        { label: `Push ${ref.name}`, run: () => push(ref.name) },
        { label: `Push ${ref.name} and create a pull request`, run: () => push(ref.name, { pullRequest: true }) },
        { label: `Delete ${ref.name}…`, disabled: ref.current, run: () => openDeleteBranch(ref.name) }
      );
    } else if (ref.type === "remote") {
      items.push("-", { label: `Switch to, or update from, ${ref.name}…`, run: () => switchBranch(ref) });
    }
  }
  items.push("-", { label: "Copy the commit's hash", run: () => navigator.clipboard.writeText(commit.hash) });
  showMenu(event, items);
}

function commitRow(commit, row) {
  const selected = commit.hash === state.selectedCommit;
  return div(
    {
      class: ["graft-commit", selected && "graft-commit--selected"],
      role: "row",
      "aria-selected": String(selected),
      "data-hash": commit.hash,
      onclick: () => {
        setHistoryFocus("commits");
        selectCommit(commit.hash);
      },
      oncontextmenu: (event) => commitMenu(event, commit),
    },
    [
      div(
        { class: "graft-commit__graph" },
        raw(
          drawRow(row, state.graph.lanes, { current: commit.hash === headCommit(), merge: commit.parents.length > 1 })
        )
      ),
      div({ class: "graft-commit__subject" }, [...commit.refs.map(refBadge), span(commit.subject)]),
      div({ class: "graft-commit__author", title: commit.email }, commit.author),
      div({ class: "graft-commit__date" }, dateFormat.format(commit.date)),
      div({ class: "graft-commit__hash" }, code({ title: commit.hash }, commit.shortHash)),
    ]
  );
}

export function historyView() {
  if (state.commits.length === 0) return p({ class: "graft-empty" }, "There are no commits yet.");
  const list = div(
    {
      class: "graft-history graft-scroll",
      role: "grid",
      "aria-label": "Commits",
      "data-scroll": "history",
      style: `--graft-graph-width: ${Math.max(1, state.graph.lanes) * LANE_WIDTH}px`,
    },
    state.commits.map((commit, i) => commitRow(commit, state.graph.rows[i]))
  );
  if (!state.selectedCommit) return list;
  return div({ class: ["graft-history-split", `graft-history-split--${state.historyFocus}`] }, [list, commitDetails()]);
}
