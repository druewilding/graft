// The app's state and everything that changes it. Views read `state` and call
// these actions; each action asks git, then redraws.

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { showToast } from "klods-js";

import { parseDiff } from "./git/diff.js";
import { parseLog } from "./git/log.js";
import { parseStatus } from "./git/status.js";
import { layoutGraph } from "./graph/layout.js";

const LAST_REPO = "graft.lastRepo";

export const state = {
  repo: null,
  view: "history",
  commits: [],
  graph: { rows: [], lanes: 0 },
  status: null,
  selectedCommit: null,
  selectedFile: null, // { path, staged, untracked }
  diff: null,
  message: "",
  busy: false,
};

let redraw = () => {};
export function onChange(fn) {
  redraw = fn;
}

function fail(error) {
  showToast({ variant: "danger", duration: 8000 }, String(error));
}

// Runs a git action, then reloads everything it might have changed
async function act(command, args, success) {
  if (state.busy) return false;
  state.busy = true;
  redraw();
  try {
    const result = await invoke(command, { repo: state.repo.root, ...args });
    if (success) showToast({ variant: "success" }, success(result));
    return true;
  } catch (error) {
    fail(error);
    return false;
  } finally {
    state.busy = false;
    await refresh();
  }
}

export async function openRepo(path) {
  try {
    state.repo = await invoke("open_repo", { path });
    localStorage.setItem(LAST_REPO, state.repo.root);
    Object.assign(state, { selectedCommit: null, selectedFile: null, diff: null, message: "" });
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
    const [log, status] = await Promise.all([
      invoke("log", { repo: state.repo.root }),
      invoke("status", { repo: state.repo.root }),
    ]);
    state.commits = parseLog(log);
    state.graph = layoutGraph(state.commits);
    state.status = parseStatus(status);
    if (state.selectedCommit && !state.commits.some((c) => c.hash === state.selectedCommit))
      state.selectedCommit = null;
    if (state.selectedFile && !fileStillThere(state.selectedFile)) state.selectedFile = null;
    await loadDiff();
  } catch (error) {
    fail(error);
  }
  redraw();
}

export function setView(view) {
  state.view = view;
  redraw();
}

// History

export function selectCommit(hash) {
  state.selectedCommit = hash;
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
  return act("create_branch", { name, start, switch: switchTo }, () =>
    switchTo ? `Switched to the new branch ${name}` : `Made the branch ${name}`
  );
}

export function switchBranch(ref) {
  if (ref.current) return;
  const remote = ref.type === "remote";
  return act(
    "switch_branch",
    { name: ref.name, remote },
    () => `Switched to ${remote ? ref.name.replace(/^[^/]+\//, "") : ref.name}`
  );
}

// Changes

function fileStillThere({ path, staged }) {
  const { status } = state;
  const list = staged ? status.staged : [...status.conflicted, ...status.unstaged];
  return list.some((file) => file.path === path);
}

async function loadDiff() {
  const file = state.selectedFile;
  if (!file) {
    state.diff = null;
    return;
  }
  try {
    const output = await invoke("diff", { repo: state.repo.root, ...file });
    state.diff = { ...parseDiff(output), path: file.path };
  } catch (error) {
    state.diff = { error: String(error), path: file.path, lines: [] };
  }
}

export async function selectFile(file, staged) {
  state.selectedFile = { path: file.path, staged, untracked: file.status === "?" };
  await loadDiff();
  redraw();
}

export function stage(paths) {
  if (paths.length === 0) return;
  if (state.selectedFile && paths.includes(state.selectedFile.path)) {
    state.selectedFile = { ...state.selectedFile, staged: true, untracked: false };
  }
  return act("stage", { paths });
}

export function unstage(paths) {
  if (paths.length === 0) return;
  if (state.selectedFile && paths.includes(state.selectedFile.path)) {
    state.selectedFile = { ...state.selectedFile, staged: false };
  }
  return act("unstage", { paths });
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
  if (await act("commit", { message }, () => `Committed “${subject}”`)) state.message = "";
  redraw();
}
