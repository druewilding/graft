// The app's state and everything that changes it. Views read `state` and call
// these actions; each action asks git, then redraws.

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { showToast } from "klods-js";

import { parseCommitInfo, parseNameStatus } from "./git/commit.js";
import { parseDiff } from "./git/diff.js";
import { imageType } from "./git/images.js";
import { parseLog } from "./git/log.js";
import { defaultRemote, parseRemotes, pullRequestUrl } from "./git/remotes.js";
import { parseStatus } from "./git/status.js";
import { layoutGraph } from "./graph/layout.js";
import { isMac } from "./keys.js";
import * as selection from "./selection.js";
import { openUpdateBranch } from "./views/update-branch.js";

const LAST_REPO = "graft.lastRepo";
const IMAGE_MODE = "graft.imageMode";

export const state = {
  repo: null,
  view: "history",
  commits: [],
  graph: { rows: [], lanes: 0 },
  status: null,
  // History: the selected commit, and its details once they've loaded
  selectedCommit: null,
  details: null, // { hash, info, files, selectedFile, diff }
  // Which side of the history the arrow keys move through: "commits" or "files"
  historyFocus: "commits",
  // Changes
  files: { staged: false, selection: selection.EMPTY },
  diff: null,
  message: "",
  // What git is busy doing, like "Pushing main…", or null
  busy: null,
  imageMode: localStorage.getItem(IMAGE_MODE) ?? "side-by-side",
};

let redraw = () => {};
export function onChange(fn) {
  redraw = fn;
}

function fail(error) {
  showToast({ variant: "danger", duration: 10000 }, String(error));
}

function git(command, args = {}) {
  return invoke(command, { repo: state.repo.root, ...args });
}

// Runs a git action that changes something, then reloads. Resolves to
// { result } when it worked, or null when it didn't (having said why).
async function act(label, command, args, success) {
  if (state.busy) return null;
  state.busy = label;
  redraw();
  try {
    const result = await git(command, args);
    if (success) showToast({ variant: "success" }, success(result));
    return { result };
  } catch (error) {
    fail(error);
    return null;
  } finally {
    state.busy = null;
    await refresh();
  }
}

export async function openRepo(path) {
  try {
    state.repo = await invoke("open_repo", { path });
    localStorage.setItem(LAST_REPO, state.repo.root);
    Object.assign(state, { selectedCommit: null, details: null, diff: null, message: "" });
    state.files = { staged: false, selection: selection.EMPTY };
    await refresh();
  } catch (error) {
    fail(error);
  }
}

export async function chooseRepo() {
  const path = await open({ directory: true, title: "Open a repository" });
  if (path) await openRepo(path);
}

export function openLastRepo() {
  const path = localStorage.getItem(LAST_REPO);
  if (path) openRepo(path);
}

export async function refresh() {
  if (!state.repo) return redraw();
  try {
    const [log, status] = await Promise.all([git("log"), git("status")]);
    state.commits = parseLog(log);
    state.graph = layoutGraph(state.commits);
    state.status = parseStatus(status);
    if (state.selectedCommit && !state.commits.some((c) => c.hash === state.selectedCommit)) {
      state.selectedCommit = null;
      state.details = null;
    }
    state.files.selection = selection.prune(state.files.selection, listPaths(state.files.staged));
    await loadChangesDiff();
  } catch (error) {
    fail(error);
  }
  redraw();
}

export function setView(view) {
  state.view = view;
  redraw();
}

// Diffs, shared by the history and changes views. Pictures are shown as
// pictures, before and after, from wherever each side lives.

// The pictures' addresses, kept by the view showing them, so each can let go
// of its own when it moves on
const imageUrls = { changes: new Set(), details: new Set() };

function forgetImages(owner) {
  for (const url of imageUrls[owner]) URL.revokeObjectURL(url);
  imageUrls[owner].clear();
}

async function loadImage(owner, type, side) {
  if (!side) return null;
  try {
    const bytes = await git("file_bytes", side);
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    imageUrls[owner].add(url);
    return url;
  } catch {
    // Not there on this side: the picture is new, or was deleted
    return null;
  }
}

// before and after: { source, path }, where source is a commit, "HEAD",
// "index" or "working"
async function loadFileDiff(owner, path, loadText, before, after) {
  const type = imageType(path);
  try {
    if (type) {
      forgetImages(owner);
      const [beforeUrl, afterUrl] = await Promise.all([loadImage(owner, type, before), loadImage(owner, type, after)]);
      return { path, image: { before: beforeUrl, after: afterUrl }, lines: [] };
    }
    return { path, ...parseDiff(await loadText()) };
  } catch (error) {
    return { path, error: String(error), lines: [] };
  }
}

export function setImageMode(mode) {
  state.imageMode = mode;
  localStorage.setItem(IMAGE_MODE, mode);
  redraw();
}

// History

export async function selectCommit(hash) {
  if (state.selectedCommit === hash) return;
  state.selectedCommit = hash;
  redraw();
  try {
    const [info, files] = await Promise.all([
      git("commit_info", { commit: hash }).then(parseCommitInfo),
      git("commit_files", { commit: hash, parent: parentOf(hash) }).then(parseNameStatus),
    ]);
    // Someone may have moved on to another commit while these loaded
    if (state.selectedCommit !== hash) return;
    state.details = { hash, info, files, selectedFile: null, diff: null };
    if (files.length > 0) await selectCommitFile(files[0]);
  } catch (error) {
    if (state.selectedCommit === hash) state.details = { hash, error: String(error) };
  }
  redraw();
}

function parentOf(hash) {
  return state.commits.find((c) => c.hash === hash)?.parents[0] ?? null;
}

export async function selectCommitFile(file) {
  const details = state.details;
  if (!details) return;
  const { hash } = details;
  const parent = parentOf(hash);
  details.selectedFile = file;
  const diff = await loadFileDiff(
    "details",
    file.path,
    () => git("commit_diff", { commit: hash, parent, path: file.path, oldPath: file.oldPath ?? null }),
    parent && file.status !== "A" ? { source: parent, path: file.oldPath ?? file.path } : null,
    file.status === "D" ? null : { source: hash, path: file.path }
  );
  if (state.details === details && details.selectedFile === file) details.diff = diff;
  redraw();
}

export function setHistoryFocus(focus) {
  if (focus === "files" && !state.details?.files?.length) return;
  state.historyFocus = focus;
  redraw();
}

export function moveCommitFile(step) {
  const files = state.details?.files;
  if (!files?.length) return;
  const index = files.indexOf(state.details.selectedFile);
  const next = index === -1 ? 0 : Math.min(files.length - 1, Math.max(0, index + step));
  if (next !== index) return selectCommitFile(files[next]);
}

export function moveSelection(step) {
  const { commits } = state;
  if (commits.length === 0) return;
  const index = commits.findIndex((c) => c.hash === state.selectedCommit);
  const next = index === -1 ? 0 : Math.min(commits.length - 1, Math.max(0, index + step));
  selectCommit(commits[next].hash);
}

export function headCommit() {
  return state.status?.branch.oid ?? null;
}

export function createBranch(name, start, switchTo) {
  return act(`Making ${name}…`, "create_branch", { name, start, switch: switchTo }, () =>
    switchTo ? `Switched to the new branch ${name}` : `Made the branch ${name}`
  );
}

// Switches to a local branch. For a remote branch, makes a local branch that
// tracks it, or if there already is one, offers to bring it up to date.
export async function switchBranch(ref) {
  if (ref.current) return;
  if (ref.type === "remote") {
    const local = ref.name.replace(/^[^/]+\//, "");
    let comparison;
    try {
      comparison = await git("compare_branch", { branch: local, remoteBranch: ref.name });
    } catch (error) {
      return fail(error);
    }
    if (comparison) return openUpdateBranch({ local, remote: ref.name, ...comparison });
    return act(
      `Switching to ${local}…`,
      "switch_branch",
      { name: ref.name, remote: true },
      () => `Made ${local}, tracking ${ref.name}`
    );
  }
  return act(
    `Switching to ${ref.name}…`,
    "switch_branch",
    { name: ref.name, remote: false },
    () => `Switched to ${ref.name}`
  );
}

// Deletes a local branch. Resolves to "deleted", "not-merged" when git
// refuses because the branch has commits it can't find anywhere else (which
// is normal after a squash merge), or null when it failed for another reason,
// having said why.
export async function deleteBranch(name, force = false) {
  if (state.busy) return null;
  state.busy = `Deleting ${name}…`;
  redraw();
  try {
    // Git says which commit it was on, so it could be made again
    const message = await git("delete_branch", { name, force });
    showToast({ variant: "success", duration: 10000 }, message.trim().replace(/\.$/, ""));
    return "deleted";
  } catch (error) {
    if (/not fully merged/.test(String(error))) return "not-merged";
    fail(error);
    return null;
  } finally {
    state.busy = null;
    await refresh();
  }
}

const UPDATED = {
  "fast-forward": (local, remote) => `Fast-forwarded ${local} to ${remote}`,
  merge: (local, remote) => `Merged ${remote} into ${local}`,
  rebase: (local, remote) => `Rebased ${local} onto ${remote}`,
  switch: (local) => `Switched to ${local}`,
};

// Brings a local branch up to date with a remote one (see update_branch in
// lib.rs for the ways `how` can do it)
export function updateBranch(local, remote, how) {
  const switchTo = currentBranch() !== local;
  return act(
    `Updating ${local}…`,
    "update_branch",
    { branch: local, remoteBranch: remote, how, switch: switchTo },
    () => UPDATED[how](local, remote)
  );
}

// Pushes a local branch, and opens GitHub's page for a new pull request from
// it if asked
export async function push(branch, { pullRequest = false } = {}) {
  if (!state.repo || !branch) return;
  let remotes;
  try {
    remotes = parseRemotes(await git("remotes"));
  } catch (error) {
    return fail(error);
  }
  if (remotes.length === 0) return fail("This repository has no remotes to push to.");
  const done = await act(
    `Pushing ${branch}…`,
    "push",
    { branch, remote: defaultRemote(remotes)?.name ?? "" },
    () => `Pushed ${branch}`
  );
  if (!done || !pullRequest) return;

  const { remote, remoteBranch } = done.result;
  const url = pullRequestUrl(
    remotes.find((r) => r.name === remote)?.url ?? "",
    remoteBranch.replace(/^refs\/heads\//, "")
  );
  if (url) await openUrl(url);
  else fail(`Pushed ${branch}, but ${remote} isn't on GitHub, so Graft can't open a pull request there.`);
}

export function fetchAll() {
  if (!state.repo) return;
  return act("Fetching…", "fetch", {}, () => "Fetched from every remote");
}

const PULL_MODES = {
  default: "",
  "ff-only": ", fast-forward only",
  rebase: ", with rebase",
  merge: ", with a merge",
};

// Pulls into the current branch: `mode` is "default" (the person's own git
// settings), "ff-only", "rebase" or "merge"
export function pull(mode = "default") {
  const branch = currentBranch();
  if (!branch) return;
  if (!state.status.branch.upstream) {
    return fail(`${branch} doesn't track a remote branch yet, so there's nowhere to pull from. Push it first.`);
  }
  return act(`Pulling ${branch}${PULL_MODES[mode]}…`, "pull", { mode }, () => `Pulled ${branch}`);
}

export function currentBranch() {
  return state.status?.branch.head ?? null;
}

// Changes. Each list (unstaged and staged) can have several files selected;
// the diff shows the one the arrow keys are on.

export function changeList(staged) {
  const { status } = state;
  if (!status) return [];
  return staged ? status.staged : [...status.conflicted, ...status.unstaged];
}

const listPaths = (staged) => changeList(staged).map((file) => file.path);

export function isSelected(path, staged) {
  return state.files.staged === staged && state.files.selection.paths.includes(path);
}

async function selectFiles(staged, chosen) {
  state.files = { staged, selection: chosen };
  await loadChangesDiff();
  redraw();
}

async function loadChangesDiff() {
  const { staged, selection: chosen } = state.files;
  const file = changeList(staged).find((f) => f.path === chosen.cursor);
  if (!file) {
    state.diff = null;
    return;
  }
  const { path, origPath } = file;
  const untracked = file.status === "?";
  state.diff = await loadFileDiff(
    "changes",
    path,
    () => git("diff", { path, staged, untracked }),
    staged ? { source: "HEAD", path: origPath ?? path } : { source: "index", path },
    staged ? { source: "index", path } : { source: "working", path }
  );
}

// A plain click on one of several selected files might be the first half of
// a double-click on all of them, so it waits a moment before letting go of
// the others
let narrowing = null;

export function clickFile(file, staged, event) {
  if (event.detail > 1) return;
  clearTimeout(narrowing);
  const toggle = isMac ? event.metaKey : event.ctrlKey;
  const current = state.files.staged === staged ? state.files.selection : selection.EMPTY;
  if (!event.shiftKey && !toggle && current.paths.length > 1 && current.paths.includes(file.path)) {
    narrowing = setTimeout(() => selectFiles(staged, selection.single(file.path)), 500);
    return selectFiles(staged, { ...current, cursor: file.path });
  }
  return selectFiles(staged, selection.click(current, listPaths(staged), file.path, { shift: event.shiftKey, toggle }));
}

// The arrow keys. Off the end of one list, they carry on into the other.
export function moveFileCursor(step, { shift = false } = {}) {
  const { staged } = state.files;
  const moved = selection.move(state.files.selection, listPaths(staged), step, { shift });
  if (moved) return selectFiles(staged, moved);
  if (shift) return;
  // Down from the unstaged files goes into the staged ones, and up from the
  // staged ones goes back
  const other = listPaths(!staged);
  if (other.length > 0 && step > 0 === !staged) {
    return selectFiles(!staged, selection.single(step > 0 ? other[0] : other.at(-1)));
  }
}

export function selectAllFiles() {
  return selectFiles(state.files.staged, selection.all(listPaths(state.files.staged)));
}

// Stages or unstages the selected files, or just `path` if it isn't one of
// them. The file after them is selected next, so you can keep going.
export async function toggleFiles(path, staged) {
  clearTimeout(narrowing);
  const fromStaged = path ? staged : state.files.staged;
  const chosen = path && !isSelected(path, staged) ? [path] : state.files.selection.paths;
  if (chosen.length === 0) return;
  const before = listPaths(fromStaged);
  const done = await (fromStaged ? unstage(chosen) : stage(chosen));
  if (!done) return;
  const next = selection.afterRemoving(before, chosen, listPaths(fromStaged));
  // When the list's empty, follow the files to the other list
  if (next.paths.length === 0) {
    await selectFiles(!fromStaged, selection.prune(selection.all(chosen), listPaths(!fromStaged)));
  } else {
    await selectFiles(fromStaged, next);
  }
}

export function stage(paths) {
  if (paths.length === 0) return null;
  return act("Staging…", "stage", { paths });
}

export function unstage(paths) {
  if (paths.length === 0) return null;
  return act("Unstaging…", "unstage", { paths });
}

export function setMessage(message) {
  state.message = message;
}

export function canCommit() {
  return !state.busy && state.status?.staged.length > 0 && state.message.trim() !== "";
}

export async function commit() {
  if (!canCommit()) return;
  const message = state.message;
  const subject = message.trim().split("\n")[0];
  if (await act("Committing…", "commit", { message }, () => `Committed “${subject}”`)) state.message = "";
  redraw();
}
