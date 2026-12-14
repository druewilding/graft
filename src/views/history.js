// Every commit, with the branch graph down the left

import { badge, code, div, p, raw, span } from "klods-js";

import { headCommit, selectCommit, state, switchBranch } from "../app.js";
import { drawRow, LANE_WIDTH } from "../graph/draw.js";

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
  branch: "Branch: double-click to switch to it",
  remote: "Remote branch: double-click to switch to a local copy",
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

function commitRow(commit, row) {
  const selected = commit.hash === state.selectedCommit;
  return div(
    {
      class: ["graft-commit", selected && "graft-commit--selected"],
      role: "row",
      "aria-selected": String(selected),
      "data-hash": commit.hash,
      onclick: () => selectCommit(commit.hash),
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
  return div(
    {
      class: "graft-history graft-scroll",
      role: "grid",
      "aria-label": "Commits",
      "data-scroll": "history",
      style: `--graft-graph-width: ${Math.max(1, state.graph.lanes) * LANE_WIDTH}px`,
    },
    state.commits.map((commit, i) => commitRow(commit, state.graph.rows[i]))
  );
}
