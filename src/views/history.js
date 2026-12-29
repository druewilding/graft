// Every commit, with the branch graph down the left. Only the rows in view
// are drawn (and some either side), in a spacer as tall as all of them, so a
// big repository's history draws as fast as a small one's.

import { badge, code, div, p, raw, showMenu, span } from "klods-js";

import {
  applyStash,
  currentBranch,
  headCommit,
  requestName,
  selectCommit,
  setHistoryFocus,
  state,
  switchBranch,
} from "../app.js";
import { friendlyDate, fullDate } from "../dates.js";
import { LOG_LIMIT } from "../git/log.js";
import { isAncestor } from "../graph/ancestry.js";
import { drawRow, LANE_WIDTH, ROW_HEIGHT } from "../graph/draw.js";
import { shortcutLabel } from "../keys.js";
import { scrollQuietly } from "../scroll.js";
import { openCherryPick } from "./cherry-pick.js";
import { openDeleteBranch } from "./delete-branch.js";
import { branchColour, commitDetails } from "./details.js";
import { openDropStash } from "./drop-stash.js";
import { openMerge } from "./merge.js";
import { openNewBranch } from "./new-branch.js";
import { openPush } from "./push.js";
import { openRenameBranch } from "./rename-branch.js";
import { subjectView } from "./subject.js";
import { openUpdateTag, yourTag } from "./update-tag.js";

const refVariants = {
  branch: "accent",
  remote: "info",
  tag: "warning",
  "remote-tag": "warning",
  head: "danger",
  stash: "default",
  other: "default",
};
const refTitles = {
  branch: "Branch: double-click to switch to it, or right-click to push it",
  remote: "Remote branch: double-click to switch to a local copy, or bring yours up to date",
  tag: "Tag on this computer",
  "remote-tag": "Tag on the remote, which you haven't got",
  head: "HEAD, with no branch",
  stash: "Stash",
  other: "",
};

// lane: the colour of the commit's line in the graph, which a local branch
// takes too (branchColour in src/views/details.js)
function refBadge(ref, lane = null) {
  const switchable = ref.type === "branch" || ref.type === "remote";
  const movable = ref.type === "remote-tag" && yourTag(ref.name);
  let about = refTitles[ref.type];
  if (ref.current) about = "The current branch";
  else if (ref.remotes) about = `Tag, the same on ${ref.remotes.join(" and ")}`;
  else if (movable) about = `Tag on the remote: double-click to move your ${movable.name} here`;
  let ondblclick;
  if (switchable) ondblclick = () => switchBranch(ref);
  else if (movable) ondblclick = () => openUpdateTag(ref.name);
  return badge(
    {
      variant: refVariants[ref.type],
      // Short names like main stay whole, so the long ones shrink instead
      class: [
        "graft-ref",
        ref.current && "graft-ref--current",
        ref.name.length <= 16 && "graft-ref--short",
        ref.type === "branch" && branchColour(lane),
      ],
      // A long name is cut short, so it's in full here
      title: about ? `${ref.name}\n${about}` : ref.name,
      ondblclick,
    },
    span({ class: "graft-ref__name" }, ref.name)
  );
}

// More tags than this on one commit, as a monorepo might release together,
// become one badge, in place of the first
const MANY_TAGS = 3;
const TAGS_LISTED = 20;

const isTag = (ref) => ref.type === "tag" || ref.type === "remote-tag";

function tagsBadge(tags) {
  const names = tags.slice(0, TAGS_LISTED).map((tag) => tag.name);
  if (tags.length > TAGS_LISTED) names.push(`and ${tags.length - TAGS_LISTED} more`);
  return badge(
    { variant: refVariants.tag, class: ["graft-ref", "graft-ref--short"], title: names.join("\n") },
    span({ class: "graft-ref__name" }, `${tags.length} tags`)
  );
}

export function refBadges(refs, lane = null) {
  const tags = refs.filter(isTag);
  if (tags.length < MANY_TAGS) return refs.map((ref) => refBadge(ref, lane));
  return refs.flatMap((ref) => {
    if (!isTag(ref)) return [refBadge(ref, lane)];
    return ref === tags[0] ? [tagsBadge(tags)] : [];
  });
}

// What merging a commit means: merging a branch on it, if it has one other
// than the one you're on, as Fork does, or else a tag, or else the commit
function mergeChoice(commit) {
  const ref =
    commit.refs.find((r) => r.type === "branch" && !r.current) ??
    commit.refs.find((r) => r.type === "remote") ??
    commit.refs.find((r) => r.type === "tag");
  return ref ? [ref.name] : [commit.hash, { label: `${commit.shortHash} ${commit.subject}` }];
}

// Opens the merge dialog, starting with the selected commit, if there is one
// and it isn't the one you're on
export function mergeSelected() {
  const commit = state.commits.find((c) => c.hash === state.selectedCommit);
  if (commit && commit.hash !== headCommit()) openMerge(...mergeChoice(commit));
  else openMerge();
}

// What can be done with one branch or tag, as a submenu
function refItems(ref) {
  const into = currentBranch();
  const mergeIt = {
    label: `Merge ${ref.name} into ${into ?? "the current branch"}…`,
    disabled: !into || ref.current,
    run: () => openMerge(ref.name),
  };
  const remove = {
    label: `Delete ${ref.name}…`,
    shortcut: shortcutLabel("Backspace"),
    run: () => openDeleteBranch(ref),
  };
  if (ref.type === "branch") {
    return [
      { label: `Switch to ${ref.name}`, disabled: ref.current, run: () => switchBranch(ref) },
      mergeIt,
      "-",
      { label: `Push ${ref.name}…`, run: () => openPush(ref.name) },
      {
        label: `Push ${ref.name} and create a ${requestName()}…`,
        run: () => openPush(ref.name, { request: true }),
      },
      { label: `Force push ${ref.name}…`, run: () => openPush(ref.name, { force: true }) },
      "-",
      { label: `Rename ${ref.name}…`, run: () => openRenameBranch(ref.name) },
      { ...remove, disabled: ref.current },
      "-",
      { label: "Copy the branch's name", run: () => navigator.clipboard.writeText(ref.name) },
    ];
  }
  if (ref.type === "remote") {
    return [
      { label: `Switch to, or update from, ${ref.name}…`, run: () => switchBranch(ref) },
      mergeIt,
      "-",
      remove,
      "-",
      { label: "Copy the branch's name", run: () => navigator.clipboard.writeText(ref.name) },
    ];
  }
  if (ref.type === "tag") {
    return [mergeIt, "-", { label: "Copy the tag's name", run: () => navigator.clipboard.writeText(ref.name) }];
  }
  if (ref.type === "remote-tag") {
    const yours = yourTag(ref.name);
    return [
      ...(yours
        ? [
            {
              label: `Move your ${yours.name} here…`,
              disabled: Boolean(state.busy),
              run: () => openUpdateTag(ref.name),
            },
            "-",
          ]
        : []),
      { label: "Copy the tag's name", run: () => navigator.clipboard.writeText(ref.name) },
    ];
  }
  return null;
}

// Like Fork: each branch and tag on the commit has a submenu, and then
// what can be done with the commit itself
function commitMenu(event, commit) {
  selectCommit(commit.hash);
  // A stash isn't a commit to merge or build on, only to keep or delete
  if (commit.stash) {
    return showMenu(event, [
      { label: "Apply the stash", disabled: Boolean(state.busy), run: () => applyStash(commit) },
      {
        label: "Pop the stash (apply it, then delete it)",
        disabled: Boolean(state.busy),
        run: () => applyStash(commit, true),
      },
      "-",
      { label: "Delete the stash…", shortcut: shortcutLabel("Backspace"), run: () => openDropStash(commit) },
      "-",
      { label: "Copy the commit's hash", run: () => navigator.clipboard.writeText(commit.hash) },
    ]);
  }
  const refs = commit.refs.flatMap((ref) => {
    const items = refItems(ref);
    return items ? [{ label: ref.name, items }] : [];
  });
  const into = currentBranch();
  showMenu(event, [
    ...refs,
    "-",
    {
      label: `Merge into ${into ?? "the current branch"}…`,
      shortcut: shortcutLabel("M", { shift: true }),
      disabled: !into || commit.hash === headCommit(),
      run: () => openMerge(...mergeChoice(commit)),
    },
    {
      label: `Cherry-pick onto ${into ?? "the current branch"}…`,
      // A merge commit has two sets of changes to choose from, one already
      // in the branch's history has nothing to copy, and git does one merge
      // or cherry-pick at a time
      disabled:
        !into ||
        Boolean(state.busy || state.inProgress) ||
        commit.parents.length > 1 ||
        !headCommit() ||
        isAncestor(state.commits, commit.hash, headCommit()),
      run: () => openCherryPick(commit),
    },
    { label: "New branch from here…", run: () => openNewBranch(commit.hash) },
    "-",
    { label: "Copy the commit's hash", run: () => navigator.clipboard.writeText(commit.hash) },
  ]);
}

function commitRow(commit, row, index) {
  const selected = commit.hash === state.selectedCommit;
  return div(
    {
      class: ["graft-commit", selected && "graft-commit--selected"],
      role: "row",
      "aria-rowindex": index + 1,
      "aria-selected": String(selected),
      "data-hash": commit.hash,
      // Each row's graph is only as wide as its own lanes, so the message
      // starts right after them
      style: `--graft-graph-width: ${row.width * LANE_WIDTH}px`,
      onclick: () => {
        setHistoryFocus("commits");
        selectCommit(commit.hash);
      },
      oncontextmenu: (event) => commitMenu(event, commit),
    },
    [
      div(
        { class: "graft-commit__graph" },
        raw(drawRow(row, row.width, { current: commit.hash === headCommit(), merge: commit.parents.length > 1 }))
      ),
      div({ class: "graft-commit__subject" }, [
        commit.refs.length > 0 ? span({ class: "graft-commit__refs" }, refBadges(commit.refs, row.color)) : null,
        span({ class: "graft-commit__message" }, subjectView(commit.subject)),
      ]),
      div({ class: "graft-commit__author", title: commit.email }, commit.author),
      div({ class: "graft-commit__date", title: fullDate(commit.date) }, friendlyDate(commit.date)),
      div({ class: "graft-commit__hash" }, code({ title: commit.hash }, commit.shortHash)),
    ]
  );
}

// Rows drawn beyond each edge of the view, so scrolling a little doesn't
// need any more
const EXTRA_ROWS = 20;

// Which rows are drawn
let drawn = null;

// The list draws more rows when it's made taller, as by a bigger window
const resized = new ResizeObserver(() => showRowsInView());
let observed = null;

// The rows from first up to (not including) last, moved down to where they go
function rowsView(first, last) {
  drawn = { first, last };
  return div(
    { class: "graft-history__rows", style: `transform: translateY(${first * ROW_HEIGHT}px)` },
    state.commits.slice(first, last).map((commit, k) => commitRow(commit, state.graph.rows[first + k], first + k))
  );
}

// The rows in view, between top and top + height
function inView(top, height) {
  const first = Math.max(0, Math.floor(top / ROW_HEIGHT));
  return { first, last: Math.min(state.commits.length, Math.ceil((top + height) / ROW_HEIGHT)) };
}

function rowsAround(top, height) {
  const { first, last } = inView(top, height);
  return rowsView(Math.max(0, first - EXTRA_ROWS), Math.min(state.commits.length, last + EXTRA_ROWS));
}

// Draws the rows that have come into view since they were last drawn. Runs
// as the list scrolls, and after each redraw, once the list's been scrolled
// back to where it was.
export function showRowsInView() {
  const list = document.querySelector(".graft-history");
  if (!list) return;
  if (list !== observed) {
    resized.disconnect();
    resized.observe(list);
    observed = list;
  }
  const { first, last } = inView(list.scrollTop, list.clientHeight);
  if (drawn && first >= drawn.first && last <= drawn.last) return;
  list.querySelector(".graft-history__rows").replaceWith(rowsAround(list.scrollTop, list.clientHeight).render());
}

// Scrolls the selected commit into view, if it isn't. Its row may not have
// been drawn, so it goes by where the row would be.
export function revealSelectedCommit() {
  const list = document.querySelector(".graft-history");
  const index = state.commits.findIndex((commit) => commit.hash === state.selectedCommit);
  if (!list || index === -1) return;
  const top = index * ROW_HEIGHT;
  if (top < list.scrollTop) scrollQuietly(list, top);
  else if (top + ROW_HEIGHT > list.scrollTop + list.clientHeight)
    scrollQuietly(list, top + ROW_HEIGHT - list.clientHeight);
  showRowsInView();
}

export function historyView() {
  if (state.commits.length === 0) return p({ class: "graft-empty" }, "There are no commits yet.");
  // The list isn't on the page yet, so it's drawn for where this tab's was
  // scrolled to, as high as the window, which it can't be taller than
  const list = div(
    {
      class: "graft-history graft-scroll",
      role: "grid",
      "aria-label": "Commits",
      "aria-rowcount": state.commits.length,
      "data-scroll": "history",
      onscroll: showRowsInView,
    },
    [
      div(
        { class: "graft-history__spacer", style: `height: ${state.commits.length * ROW_HEIGHT}px` },
        rowsAround(state.scroll.history ?? 0, window.innerHeight)
      ),
      // Older commits than these aren't loaded
      state.commits.length >= LOG_LIMIT
        ? p({ class: "graft-history__more" }, `Showing the newest ${LOG_LIMIT.toLocaleString()} commits`)
        : null,
    ]
  );
  if (!state.selectedCommit) return list;
  return div({ class: ["graft-history-split", `graft-history-split--${state.historyFocus}`] }, [list, commitDetails()]);
}
