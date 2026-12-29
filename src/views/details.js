// The selected commit: its message, who made it and when, its parents, the
// files it changed, and the selected file's diff

import { badge, code, div, p, span } from "klods-js";

import { selectCommit, selectCommitFile, setHistoryFocus, state } from "../app.js";
import { friendlyDate, fullDate } from "../dates.js";
import { STATUS_NAMES } from "../git/status.js";
import { fileDiff } from "./diff.js";
import { markdownView } from "./markdown.js";
import { subjectView } from "./subject.js";

const statusVariants = { M: "info", T: "info", A: "success", D: "danger", R: "accent", C: "accent" };

function shortHash(hash) {
  return state.commits.find((c) => c.hash === hash)?.shortHash ?? hash;
}

function person(name, email, date) {
  return span([
    span({ class: "graft-details__name", title: email }, name),
    " · ",
    span({ title: fullDate(date) }, friendlyDate(date, { long: true })),
  ]);
}

// What makes a local branch's badge an outline in the colour of its line in
// the graph, where lane is its commit's colour (src/graph/layout.js). The
// history's badges use it too.
export function branchOutline(lane) {
  return lane == null
    ? {}
    : { outline: true, class: `graft-lane-${lane}`, style: "--klods-badge-color: var(--graft-lane)" };
}

function refList(refs, variant, lane = null) {
  return span(
    { class: "graft-details__refs" },
    refs.map((ref) =>
      badge(
        {
          variant: ref.type === "remote" ? "info" : variant,
          ...(ref.type === "branch" && branchOutline(lane)),
        },
        ref.name
      )
    )
  );
}

function meta({ info }) {
  const rows = [["Author", person(info.author, info.email, info.authorDate)]];
  if (info.committer !== info.author || info.commitTime !== info.authorTime) {
    rows.push(["Committer", person(info.committer, info.committerEmail, info.commitDate)]);
  }
  // Every branch and tag in full, which the history may have cut short or
  // folded together
  const index = state.commits.findIndex((c) => c.hash === info.hash);
  const refs = state.commits[index]?.refs ?? [];
  const branches = refs.filter((ref) => ref.type === "branch" || ref.type === "remote");
  const tags = refs.filter((ref) => ref.type === "tag" || ref.type === "remote-tag");
  if (branches.length > 0) {
    rows.push([
      branches.length === 1 ? "Branch" : "Branches",
      refList(branches, "accent", state.graph.rows[index]?.color),
    ]);
  }
  if (tags.length > 0) rows.push([tags.length === 1 ? "Tag" : "Tags", refList(tags, "warning")]);
  rows.push(["Commit", code({ class: "graft-details__hash" }, info.hash)]);
  if (info.parents.length > 0) {
    rows.push([
      info.parents.length === 1 ? "Parent" : "Parents",
      span(
        { class: "graft-details__parents" },
        info.parents.map((parent) =>
          code(
            { class: "graft-details__parent", title: "Go to this commit", onclick: () => selectCommit(parent) },
            shortHash(parent)
          )
        )
      ),
    ]);
  }
  return div(
    { class: "graft-details__meta" },
    rows.flatMap(([label, value]) => [span({ class: "graft-details__label" }, label), value])
  );
}

function fileRow(file, selected) {
  const slash = file.path.lastIndexOf("/");
  return div(
    {
      class: ["graft-file", selected && "graft-file--selected"],
      title: file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
      onclick: () => {
        setHistoryFocus("files");
        selectCommitFile(file);
      },
    },
    [
      badge(
        { variant: statusVariants[file.status], class: "graft-file__status", title: STATUS_NAMES[file.status] },
        file.status
      ),
      span({ class: "graft-file__path" }, [
        slash === -1 ? null : span({ class: "graft-file__dir" }, file.path.slice(0, slash + 1)),
        span({ class: "graft-file__name" }, file.path.slice(slash + 1)),
      ]),
    ]
  );
}

export function commitDetails() {
  const { details } = state;
  if (!details || details.hash !== state.selectedCommit)
    return div({ class: "graft-details" }, p({ class: "graft-empty" }, "Loading…"));
  if (details.error) return div({ class: "graft-details" }, p({ class: "graft-empty" }, details.error));

  const [subject, ...body] = details.info.message.split("\n");
  const merge = details.info.parents.length > 1;
  return div({ class: "graft-details" }, [
    div({ class: "graft-details__side graft-scroll", "data-scroll": "details-side" }, [
      p({ class: "graft-details__subject" }, subjectView(subject)),
      body.join("\n").trim() ? markdownView(body.join("\n"), { class: "graft-details__body" }) : null,
      meta(details),
      merge ? p({ class: "graft-details__note" }, "Changes compared with the first parent") : null,
      details.files.length === 0
        ? p({ class: "graft-files__empty" }, "No files changed.")
        : div(
            { class: "graft-details__files" },
            details.files.map((file) => fileRow(file, details.selectedFile === file))
          ),
    ]),
    div({ class: "graft-changes__diff" }, [
      details.diff ? div({ class: "graft-changes__path" }, details.diff.path) : null,
      fileDiff(details.diff, { scrollKey: "details-diff", empty: "Choose a file to see what changed." }),
    ]),
  ]);
}
