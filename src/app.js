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
  // Changes
  selectedFile: null, // { path, staged, untracked, origPath }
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
    Object.assign(state, { selectedCommit: null, details: null, selectedFile: null, diff: null, message: "" });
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
    if (state.selectedFile && !fileStillThere(state.selectedFile)) state.selectedFile = null;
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

export function switchBranch(ref) {
  if (ref.current) return;
  const remote = ref.type === "remote";
  const local = remote ? ref.name.replace(/^[^/]+\//, "") : ref.name;
  return act(`Switching to ${local}…`, "switch_branch", { name: ref.name, remote }, () => `Switched to ${local}`);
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

export function currentBranch() {
  return state.status?.branch.head ?? null;
}

// Changes

function fileStillThere({ path, staged }) {
  const { status } = state;
  const list = staged ? status.staged : [...status.conflicted, ...status.unstaged];
  return list.some((file) => file.path === path);
}

async function loadChangesDiff() {
  const file = state.selectedFile;
  if (!file) {
    state.diff = null;
    return;
  }
  const { path, staged, untracked, origPath } = file;
  state.diff = await loadFileDiff(
    "changes",
    path,
    () => git("diff", { path, staged, untracked }),
    staged ? { source: "HEAD", path: origPath ?? path } : { source: "index", path },
    staged ? { source: "index", path } : { source: "working", path }
  );
}

export async function selectFile(file, staged) {
  state.selectedFile = { path: file.path, staged, untracked: file.status === "?", origPath: file.origPath };
  await loadChangesDiff();
  redraw();
}

export function stage(paths) {
  if (paths.length === 0) return;
  if (state.selectedFile && paths.includes(state.selectedFile.path)) {
    state.selectedFile = { ...state.selectedFile, staged: true, untracked: false };
  }
  return act("Staging…", "stage", { paths });
}

export function unstage(paths) {
  if (paths.length === 0) return;
  if (state.selectedFile && paths.includes(state.selectedFile.path)) {
    state.selectedFile = { ...state.selectedFile, staged: false };
  }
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
