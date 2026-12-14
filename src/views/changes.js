// What's changed in the working tree: unstaged and staged files, the selected
// file's diff, and the commit message

import { badge, button, div, h2, p, span, textarea } from "klods-js";

import { canCommit, commit, selectFile, setMessage, stage, state, unstage } from "../app.js";
import { STATUS_NAMES } from "../git/status.js";
import { shortcutLabel } from "../keys.js";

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

function fileRow(file, staged) {
  const selected = state.selectedFile?.path === file.path && state.selectedFile.staged === staged;
  const slash = file.path.lastIndexOf("/");
  const toggle = () => (staged ? unstage([file.path]) : stage([file.path]));
  return div(
    {
      class: ["graft-file", selected && "graft-file--selected"],
      title: file.origPath ? `${file.origPath} → ${file.path}` : file.path,
      onclick: () => selectFile(file, staged),
      ondblclick: toggle,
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

function commitBox() {
  return div({ class: "graft-commit-box" }, [
    textarea(
      {
        id: "graft-message",
        class: "graft-commit-box__message",
        rows: 4,
        placeholder: "Commit message",
        "aria-label": "Commit message",
        oninput: (event) => {
          setMessage(event.target.value);
          document.getElementById("graft-commit").disabled = !canCommit();
        },
      },
      state.message
    ),
    button(
      {
        id: "graft-commit",
        variant: "primary",
        disabled: !canCommit(),
        onclick: commit,
        title: shortcutLabel("Enter"),
      },
      "Commit"
    ),
  ]);
}

function diffView() {
  const { diff } = state;
  if (!diff) return p({ class: "graft-empty" }, "Choose a file to see what's changed.");
  if (diff.error) return p({ class: "graft-empty" }, diff.error);
  if (diff.binary) return p({ class: "graft-empty" }, "This is a binary file, so there's no text to compare.");
  if (diff.lines.length === 0)
    return p({ class: "graft-empty" }, "No changes to the text (perhaps only its permissions changed).");
  return div(
    { class: "graft-diff graft-scroll", "data-scroll": "diff" },
    diff.lines.map((line) =>
      div({ class: `graft-diff__line graft-diff__line--${line.type}` }, [
        span({ class: "graft-diff__number" }, line.oldLine ?? ""),
        span({ class: "graft-diff__number" }, line.newLine ?? ""),
        span({ class: "graft-diff__text" }, line.text),
      ])
    )
  );
}

export function changesView() {
  const { status } = state;
  if (!status) return null;
  return div({ class: "graft-changes" }, [
    div({ class: "graft-changes__side" }, [
      fileList("Unstaged", [...status.conflicted, ...status.unstaged], false),
      fileList("Staged", status.staged, true),
      commitBox(),
    ]),
    div({ class: "graft-changes__diff" }, [
      state.diff ? div({ class: "graft-changes__path" }, state.diff.path) : null,
      diffView(),
    ]),
  ]);
}

export function changeCount() {
  const { status } = state;
  if (!status) return 0;
  return new Set([...status.conflicted, ...status.unstaged, ...status.staged].map((file) => file.path)).size;
}
