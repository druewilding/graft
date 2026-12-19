// What's changed in the working tree: unstaged and staged files, the selected
// file's diff, and the commit message

import {
  alert,
  badge,
  button,
  checkbox,
  div,
  el,
  h2,
  inputStack,
  p,
  showMenu,
  showToast,
  span,
  textarea,
} from "klods-js";

import {
  abortInProgress,
  amendingPushed,
  canCommit,
  changeList,
  chooseLine,
  clickFile,
  commit,
  commitBlocker,
  diffHunks,
  dragToLine,
  filesFor,
  isSelected,
  replaceMessage,
  setAmend,
  setMessage,
  stage,
  stageLines,
  state,
  toggleFiles,
  unstage,
} from "../app.js";
import { pasteIntoSubject } from "../git/message.js";
import { STATUS_NAMES } from "../git/status.js";
import { isMac, shortcutLabel } from "../keys.js";
import { fileDiff, pressOnly } from "./diff.js";
import { openDiscard, openDiscardLines } from "./discard.js";
import { openStash } from "./stash.js";

const statusVariants = {
  M: "info",
  T: "info",
  A: "success",
  "?": "success",
  D: "danger",
  R: "accent",
  C: "accent",
  U: "warning",
};

// Right-clicking a file acts on it, or on the whole selection if it's in it
async function fileMenu(event, file, staged) {
  event.preventDefault();
  const files = await filesFor(file.path, staged);
  const count = files.length === 1 ? "" : ` ${files.length} files`;
  // A conflicted file is fixed by the merge, not discarded. When some of the
  // files are, the count says how many of them are discarded.
  const discards = files.filter((f) => f.status !== "U");
  const discardCount =
    discards.length === files.length ? count && ` to${count}` : ` to ${discards.length} of the files`;
  showMenu(event, [
    {
      label: `${staged ? "Unstage" : "Stage"}${count}`,
      disabled: state.busy,
      run: () => toggleFiles(file.path, staged),
    },
    "-",
    { label: `Stash${count}…`, disabled: state.busy, run: () => openStash(files) },
    "-",
    {
      label: `Discard changes${discardCount}…`,
      disabled: state.busy || discards.length === 0,
      shortcut: shortcutLabel("Backspace", { mod: false }),
      run: () => openDiscard(discards, staged),
    },
  ]);
}

function fileRow(file, staged) {
  const selected = isSelected(file.path, staged);
  const current = selected && state.files.selection.cursor === file.path;
  const slash = file.path.lastIndexOf("/");
  // Stages or unstages every selected file, if this is one of them
  const toggle = () => toggleFiles(file.path, staged);
  return div(
    {
      class: ["graft-file", selected && "graft-file--selected", current && "graft-file--current"],
      title: file.origPath ? `${file.origPath} → ${file.path}` : file.path,
      onclick: (event) => clickFile(file, staged, event),
      ondblclick: toggle,
      oncontextmenu: (event) => fileMenu(event, file, staged),
    },
    [
      badge(
        { variant: statusVariants[file.status], class: "graft-file__status", title: STATUS_NAMES[file.status] },
        file.status === "?" ? "+" : file.status
      ),
      span({ class: "graft-file__path" }, [
        slash === -1 ? null : span({ class: "graft-file__dir" }, file.path.slice(0, slash + 1)),
        span({ class: "graft-file__name" }, file.path.slice(slash + 1)),
      ]),
      button(
        {
          variant: "ghost",
          class: "graft-file__action",
          disabled: state.busy,
          onclick: (event) => {
            event.stopPropagation();
            toggle();
          },
        },
        staged ? "Unstage" : "Stage"
      ),
    ]
  );
}

function fileList(title, files, staged) {
  const paths = files.map((file) => file.path);
  return div({ class: "graft-files" }, [
    div({ class: "graft-files__header" }, [
      h2({ class: "graft-files__title" }, `${title} (${files.length})`),
      button(
        {
          variant: "ghost",
          disabled: files.length === 0 || state.busy,
          onclick: () => (staged ? unstage(paths) : stage(paths)),
        },
        staged ? "Unstage all" : "Stage all"
      ),
    ]),
    div(
      { class: "graft-files__list graft-scroll", "data-scroll": `files-${staged}` },
      files.length === 0
        ? p({ class: "graft-files__empty" }, staged ? "Nothing staged yet." : "Nothing to stage.")
        : files.map((file) => fileRow(file, staged))
    ),
  ]);
}

// The commit button's shortcut, or why it can't be pressed yet
const commitTitle = () => commitBlocker() ?? shortcutLabel("Enter");

// Typing doesn't draw the window again, so only the button changes
function messageChanged() {
  const button = document.getElementById("graft-commit");
  button.disabled = !canCommit();
  button.title = commitTitle();
}

// A whole message pasted into the subject: its first line stays there, and
// the rest goes into the description, unless something's written there
function pasteIntoSubjectBox(event) {
  const box = event.target;
  const { selectionStart: start, selectionEnd: end } = box;
  const pasted = pasteIntoSubject(state.message, start, end, event.clipboardData.getData("text/plain"));
  if (!pasted) return;
  event.preventDefault();
  replaceMessage(pasted.message);
  document.getElementById("graft-description").value = pasted.message.description;
  // Typed in as the browser would, so ⌘Z takes the paste back out of the
  // subject; its input event keeps the message in step
  const line = pasted.message.subject.slice(start, pasted.cursor);
  if (!document.execCommand("insertText", false, line)) {
    box.value = pasted.message.subject;
    box.setSelectionRange(pasted.cursor, pasted.cursor);
  }
  messageChanged();
  if (pasted.leftOut) {
    showToast(
      { variant: "info", duration: 6000 },
      "Only the first line was pasted, since the description has something in it already."
    );
  }
}

// ↩ in the subject goes on to the description, as a new line would
function subjectKey(event) {
  // WebKit's ↩ that ends an input method's composing says isComposing is
  // false, but its keyCode is 229
  if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  document.getElementById("graft-description").focus();
}

// What the commit button does, with how many files it commits
function commitLabel() {
  if (state.amend) return "Amend";
  const count = state.inProgress ? 0 : changeList(true).length;
  return count === 0 ? "Commit" : `Commit ${count} ${count === 1 ? "file" : "files"}`;
}

// Under the diff, so the file lists have the whole side: the subject and
// description in one frame, as wide as the diff, then amending and the
// button on one line
function commitBox() {
  const { amend, status } = state;
  return div({ class: "graft-commit-box" }, [
    inputStack({ class: "graft-commit-box__message", "aria-label": "Commit message" }, [
      // klods' input() keeps oninput only for ranges and colours, so this is
      // made as it would make it
      el("input", {
        type: "text",
        id: "graft-subject",
        class: "klods-input graft-commit-box__subject",
        value: state.message.subject,
        placeholder: "Subject",
        "aria-label": "Commit subject",
        spellcheck: "true",
        oninput: (event) => {
          setMessage("subject", event.target.value);
          messageChanged();
        },
        onpaste: pasteIntoSubjectBox,
        onkeydown: subjectKey,
      }),
      textarea(
        {
          id: "graft-description",
          class: "graft-commit-box__description",
          rows: 3,
          placeholder: "Description (optional)",
          "aria-label": "Commit description",
          oninput: (event) => {
            setMessage("description", event.target.value);
            messageChanged();
          },
        },
        state.message.description
      ),
    ]),
    amend && amendingPushed()
      ? p(
          { class: "graft-commit-box__note" },
          `That commit is on ${status.branch.upstream} already, so you'll need to tick Force push when you push it.`
        )
      : null,
    div({ class: "graft-commit-box__actions" }, [
      checkbox({
        label: "Amend the last commit",
        checked: amend,
        // Before the first commit there's nothing to amend, and a merge or
        // cherry-pick makes a commit of its own
        disabled: !status?.branch.oid || Boolean(state.inProgress),
        class: "graft-commit-box__amend",
        onchange: (event) => setAmend(event.target.checked),
      }),
      button(
        {
          id: "graft-commit",
          variant: "primary",
          disabled: !canCommit(),
          onclick: commit,
          title: commitTitle(),
        },
        commitLabel()
      ),
    ]),
  ]);
}

// While a merge or cherry-pick waits for its conflicts to be fixed
function mergeBanner() {
  if (!state.inProgress) return null;
  const { kind } = state.inProgress;
  const conflicts = state.status.conflicted.length;
  const what =
    conflicts === 0
      ? `Every conflict is fixed. Commit to finish the ${kind}.`
      : `${conflicts === 1 ? "1 file has" : `${conflicts} files have`} conflicts. Fix them and stage the files, then commit to finish the ${kind}.`;
  const title = kind === "merge" ? "Merging. " : "Cherry-picking. ";
  return alert({ variant: "warning", class: "graft-merge-banner" }, [
    p({ class: "graft-merge-banner__text" }, [span({ class: "graft-merge-banner__title" }, title), what]),
    button({ onclick: abortInProgress, disabled: Boolean(state.busy) }, `Abort the ${kind}`),
  ]);
}

// Choosing lines in the diff. A plain click starts a drag, which chooses the
// lines dragged over once it's left the line it started on (so a click that
// lets go of a line isn't undone as the line's redrawn under the pointer).
// Any other press ends it, as does letting go, or leaving the window, where
// letting go goes unseen.
let dragging = null;
const stopDragging = () => (dragging = null);
document.addEventListener("mousedown", stopDragging, { capture: true });
document.addEventListener("mouseup", stopDragging);
window.addEventListener("blur", stopDragging);

function staging() {
  return {
    hunks: diffHunks(),
    staged: state.diff.staged,
    busy: Boolean(state.busy),
    choose: (i, event) => {
      const toggle = isMac ? event.metaKey : event.ctrlKey;
      dragging = event.shiftKey || toggle ? null : { from: i, moved: false };
      chooseLine(i, { shift: event.shiftKey, toggle });
    },
    drag: (i) => {
      if (!dragging) return;
      if (i !== dragging.from) dragging.moved = true;
      if (dragging.moved) dragToLine(i);
    },
    stage: (hunk) => stageLines(hunk),
    discard: (hunk) => openDiscardLines(hunk),
  };
}

// The file's name over its diff, and once lines are chosen, buttons to stage
// (or unstage) them all, from every hunk, or discard them
function diffBar() {
  const { diff } = state;
  if (!diff) return null;
  const n = diff.chosen?.length ?? 0;
  return div({ class: "graft-changes__path" }, [
    span({ class: "graft-changes__name" }, diff.path),
    n > 0
      ? span({ class: "graft-changes__chosen" }, [
          span({ class: "graft-changes__hint" }, `${shortcutLabel("Escape", { mod: false })} to let go`),
          diff.staged
            ? null
            : button(
                {
                  class: "graft-changes__stage",
                  variant: "ghost",
                  onclick: () => openDiscardLines(),
                  onkeydown: pressOnly,
                  disabled: Boolean(state.busy),
                },
                "Discard…"
              ),
          button(
            {
              class: "graft-changes__stage",
              variant: "primary",
              onclick: () => stageLines(),
              onkeydown: pressOnly,
              disabled: Boolean(state.busy),
            },
            `${diff.staged ? "Unstage" : "Stage"} ${n === 1 ? "1 line" : `${n} lines`}`
          ),
        ])
      : diff.partial
        ? span({ class: "graft-changes__hint" }, "Click line numbers to choose lines")
        : null,
  ]);
}

export function changesView() {
  const { status } = state;
  if (!status) return null;
  return div({ class: "graft-changes" }, [
    div({ class: ["graft-changes__side", state.inProgress && "graft-changes__side--merging"] }, [
      mergeBanner(),
      fileList("Unstaged", [...status.conflicted, ...status.unstaged], false),
      fileList("Staged", changeList(true), true),
    ]),
    div({ class: "graft-changes__diff" }, [
      diffBar(),
      fileDiff(state.diff, {
        scrollKey: "diff",
        empty: "Choose a file to see what's changed.",
        staging: state.diff?.partial ? staging() : null,
      }),
      commitBox(),
    ]),
  ]);
}

export function changeCount() {
  const { status } = state;
  if (!status) return 0;
  return new Set([...status.conflicted, ...status.unstaged, ...status.staged].map((file) => file.path)).size;
}
