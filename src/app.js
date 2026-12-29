// The app's state and everything that changes it. Views read `state` and call
// these actions; each action asks git, then redraws.
//
// Each open repository is a tab with a state of its own. `state` is always the
// active tab's. Actions take hold of their tab when they start (`const tab =
// current()`) and only ever change that one, so git work that finishes after
// you've switched tabs lands in the tab it started in.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { dirname, homeDir } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { showToast } from "klods-js";

import * as activity from "./activity.js";
import { whyNotCommit } from "./commit-check.js";
import { parseBlame, parseTextFiles, parseTree } from "./git/blame.js";
import { parseBranches } from "./git/branches.js";
import { parseCommitInfo, parseNameStatus } from "./git/commit.js";
import { parseDiff } from "./git/diff.js";
import { discardPlan } from "./git/discard.js";
import { imageType } from "./git/images.js";
import { parseLog } from "./git/log.js";
import { parseInProgress } from "./git/merge.js";
import { EMPTY_MESSAGE, joinMessage, sameMessage, splitMessage } from "./git/message.js";
import { hunks, makePatch } from "./git/patch.js";
import {
  defaultRemote,
  forgeOf,
  newRequestUrl,
  parseForgeSettings,
  parseRemotes,
  parseUpstream,
  requestWord,
} from "./git/remotes.js";
import { isPushed, parseAmendStaged, parseStatus } from "./git/status.js";
import {
  formatAgreed,
  movedTagsText,
  moveTo,
  parseAgreed,
  parseTagRefs,
  tagsToMove,
  updateAgreed,
} from "./git/tags.js";
import { isAncestor } from "./graph/ancestry.js";
import { layoutGraph } from "./graph/layout.js";
import { isMac } from "./keys.js";
import { wedgesFor } from "./rings.js";
import * as selection from "./selection.js";
import { applyTheme, isColour, MODES, OWN_COLOUR, PALETTES, renamedPalette } from "./theme.js";
import { revealSelectedCommit } from "./views/history.js";
import { openUpdateBranch } from "./views/update-branch.js";

const TABS = "graft.tabs";
const LAST_REPO = "graft.lastRepo";
const RECENT = "graft.recent";
const MAX_RECENT = 10;
const CLONE_FOLDER = "graft.cloneFolder";
const IMAGE_MODE = "graft.imageMode";
const CHECK_FOR_UPDATES = "graft.checkForUpdates";
const MODE = "graft.mode";
// The palette chosen. It's kept under a new name since Moss became Graft's own
// colours (renamedPalette in src/theme.js), so choices made before are
// read once from OLD_PALETTE and moved.
const PALETTE = "graft.colours";
const OLD_PALETTE = "graft.palette";
if (localStorage.getItem(OLD_PALETTE) !== null) {
  if (localStorage.getItem(PALETTE) === null) {
    localStorage.setItem(PALETTE, renamedPalette(localStorage.getItem(OLD_PALETTE)));
  }
  localStorage.removeItem(OLD_PALETTE);
}
const OWN = "graft.ownColour";

function newTab() {
  return {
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
    // Where each list was scrolled to, by its data-scroll name, as the window
    // was last drawn for this tab (kept by render in src/main.js)
    scroll: {},
    // Changes
    files: { staged: false, selection: selection.EMPTY },
    diff: null,
    // The commit box's subject and description (src/git/message.js)
    message: EMPTY_MESSAGE,
    // Whether the commit button amends the last commit, and the message it
    // filled in, so unticking can take that away again
    amend: false,
    // A merge or cherry-pick waiting for its conflicts to be fixed:
    // { kind: "merge" or "cherry-pick", message }, or null
    inProgress: null,
    // What was in the commit box when one started, which comes back after
    draftMessage: null,
    amendMessage: null,
    // While amending, the last commit's message, to tell whether it's changed
    lastMessage: null,
    // While amending, the staged files compared with the commit before the
    // last one, so the last commit's own files are among them
    amendStaged: [],
    // What git is busy doing, like "Pushing main…", or null
    busy: null,
    // What git has been doing here, newest last (see src/activity.js)
    activity: [],
    // The pictures' addresses, kept by the view showing them, so each can let
    // go of its own when it moves on
    imageUrls: { changes: new Set(), details: new Set() },
    // The site origin is on, for linking to pull and merge requests (see
    // forgeOf in src/git/remotes.js), or null
    forge: null,
    // What its remotes' sites call a request to merge a branch, for the menus
    requestWord: "pull request",
    // Rings: what's been read of who wrote each file's lines, once the view
    // has been shown (see loadRings)
    rings: null,
  };
}

const tabs = [newTab()];
let active = 0;
const current = () => tabs[active];

export const state = new Proxy(
  {},
  {
    get: (_, key) => current()[key],
    set: (_, key, value) => {
      current()[key] = value;
      return true;
    },
  }
);

// Settings for every tab
export const prefs = {
  imageMode: localStorage.getItem(IMAGE_MODE) ?? "side-by-side",
  // Whether to look for a new Graft each time it opens
  checkForUpdates: localStorage.getItem(CHECK_FOR_UPDATES) === "yes",
  // Light, dark or "system", and the colours (src/theme.js): Graft's own
  // green, until another's chosen
  mode: stored(MODE, MODES, "system"),
  palette: stored(PALETTE, PALETTES, "graft"),
  // The colour the "own" palette is made from
  ownColour: isColour(localStorage.getItem(OWN)) ? localStorage.getItem(OWN) : OWN_COLOUR,
};

// A stored choice, if it's still one of the choices
function stored(key, choices, fallback) {
  const value = localStorage.getItem(key);
  return choices.some((choice) => choice.value === value) ? value : fallback;
}

let redraw = () => {};
export function onChange(fn) {
  redraw = fn;
}

// Says what went wrong, and keeps it in the tab's activity
export function fail(error, tab = current()) {
  const text = String(error);
  if (tab.repo) activity.record(tab.activity, { failed: text });
  showToast({ variant: "danger", duration: 10000 }, text);
  redraw();
}

// Starts an entry in the tab's activity, for the status bar
function begin(tab, label) {
  tab.busy = label;
  const entry = activity.begin(tab.activity, label);
  redraw();
  return entry;
}

// Says how it went: a string when it worked, which only the status bar shows,
// or { warning } or { failed }, which pop up too, since they need doing
// something about. Null leaves nothing behind.
function settle(tab, entry, outcome) {
  activity.settle(tab.activity, entry, outcome);
  toastFor(entry);
}

// Says something that happened after a git action, the same way
function note(tab, outcome) {
  toastFor(activity.record(tab.activity, outcome));
  redraw();
}

function toastFor(entry) {
  if (entry.state === "warning") showToast({ variant: "warning", duration: 10000 }, entry.text);
  if (entry.state === "failed") {
    showToast({ variant: "danger", duration: 10000 }, [entry.text, entry.detail].filter(Boolean).join(": "));
  }
}

const repoName = (tab) => (tab.repo ? tab.repo.root.split(/[\\/]/).at(-1) : null);

// Runs a git command in a tab's repository
function gitIn(tab) {
  return (command, args = {}) => invoke(command, { repo: tab.repo.root, ...args });
}

// Runs a git action that changes something, then reloads. Resolves to
// { result } when it worked, or null when it didn't (having said why).
// `success` turns git's answer into what to say (see settle). `command` can
// also be a function that runs several, given gitIn(tab).
async function act(tab, label, command, args, success) {
  if (tab.busy) return null;
  const entry = begin(tab, label);
  try {
    const git = gitIn(tab);
    const result = await (typeof command === "function" ? command(git) : git(command, args));
    settle(tab, entry, success?.(result));
    return { result };
  } catch (error) {
    settle(tab, entry, { failed: String(error) });
    return null;
  } finally {
    tab.busy = null;
    await refresh(tab);
  }
}

// Tabs

function saveTabs() {
  localStorage.setItem(TABS, JSON.stringify({ paths: tabs.map((tab) => tab.repo?.root ?? null), active }));
}

export function tabList() {
  return tabs.map((tab, i) => ({
    name: repoName(tab) ?? "New tab",
    path: tab.repo?.root,
    active: i === active,
    busy: tab.busy,
  }));
}

export function switchTab(index) {
  if (index < 0 || index >= tabs.length || index === active) return;
  clearTimeout(narrowing);
  active = index;
  saveTabs();
  redraw();
  // Pick up anything that changed while it was in the background
  refresh(current());
}

export function moveTab(step) {
  switchTab((active + step + tabs.length) % tabs.length);
}

export function closeTab(index = active) {
  const [closed] = tabs.splice(index, 1);
  for (const owner of Object.keys(closed.imageUrls)) forgetImages(closed, owner);
  if (tabs.length === 0) tabs.push(newTab());
  if (active >= index) active = Math.max(0, active - 1);
  if (active >= tabs.length) active = tabs.length - 1;
  saveTabs();
  redraw();
  if (current().repo) refresh(current());
}

// Opens a repository: in a new tab, or in the current one (replacing what's
// there). A repository that's already open in a tab just switches to it.
async function askForRepo() {
  return open({ directory: true, title: "Open a repository" });
}

export async function openInNewTab() {
  const path = await askForRepo();
  if (path) await openInTab(path);
}

async function openInTab(path) {
  if (!current().repo) return openRepo(path, current());
  tabs.push(newTab());
  active = tabs.length - 1;
  redraw();
  await openRepo(path, current());
}

export async function chooseRepo() {
  const path = await askForRepo();
  if (path) await openRepo(path, current());
}

async function openRepo(path, tab) {
  try {
    const repo = await invoke("open_repo", { path });
    const already = tabs.findIndex((other) => other !== tab && other.repo?.root === repo.root);
    if (already !== -1) {
      const target = tabs[already];
      // Don't leave an empty tab behind
      if (!tab.repo) closeTab(tabs.indexOf(tab));
      return switchTab(tabs.indexOf(target));
    }
    Object.assign(tab, newTab(), { repo });
    localStorage.setItem(LAST_REPO, repo.root);
    remember(repo.root);
    saveTabs();
    await refresh(tab);
  } catch (error) {
    fail(error, tab);
    // It's no use offering it again if it's gone
    forget(path);
  }
}

// Where the clone dialog offers to put a clone: where the last one went, or
// next to the repository opened last, or else the home folder
export async function cloneFolder() {
  const saved = localStorage.getItem(CLONE_FOLDER);
  if (saved) return saved;
  try {
    const last = recentRepos()[0];
    // Tauri's dirname keeps a drive's root, like C:\, where cutting off the
    // last part would leave C:, which means somewhere else on Windows
    const next = last ? await dirname(last) : "";
    return next || (await homeDir());
  } catch {
    return "";
  }
}

// A folder typed as ~/code is in the home folder: git's run without a shell,
// which would usually say so
async function expandHome(folder) {
  if (!/^~(?:[\\/]|$)/.test(folder)) return folder;
  return (await homeDir()) + folder.slice(1);
}

export async function chooseCloneFolder(from) {
  return open({ directory: true, title: "Clone it into", defaultPath: from || undefined });
}

// Whether a clone is on its way, so a second can't start while it is
let cloning = false;

export function isCloning() {
  return cloning;
}

// Clones a repository into a new folder, `name`, in `parent`, then opens it:
// in the tab it was asked for from when that's empty, or else in a new one.
// Resolves to true when it worked, or false, having said why.
export async function cloneRepo(url, parent, name) {
  const tab = current();
  if (cloning) {
    fail("Wait until the clone that's on its way has finished", tab);
    return false;
  }
  cloning = true;
  let path;
  try {
    parent = await expandHome(parent);
    path = await invoke("clone_repo", { url, parent, name });
  } catch (error) {
    // Git says where it was cloning into first, which isn't news
    fail(String(error).replace(/^Cloning into .*\n/, ""), tab);
    return false;
  } finally {
    cloning = false;
  }
  localStorage.setItem(CLONE_FOLDER, parent);
  // Opened where it was asked for, if that tab's still there and empty
  const target = tabs.includes(tab) && !tab.repo ? tab : null;
  if (target) {
    switchTab(tabs.indexOf(target));
    await openRepo(path, target);
  } else {
    await openInTab(path);
  }
  const opened = target ?? current();
  if (opened.repo) note(opened, `Cloned ${repoName(opened)} from ${url}`);
  return true;
}

// The repositories opened most recently, newest first, for the welcome page

export function recentRepos() {
  try {
    return JSON.parse(localStorage.getItem(RECENT)) ?? [];
  } catch {
    return [];
  }
}

function remember(root) {
  localStorage.setItem(RECENT, JSON.stringify([root, ...recentRepos().filter((r) => r !== root)].slice(0, MAX_RECENT)));
}

function forget(root) {
  localStorage.setItem(RECENT, JSON.stringify(recentRepos().filter((r) => r !== root)));
  redraw();
}

export function openRecent(path) {
  return openRepo(path, current());
}

// Opens the tabs that were open last time
export async function restoreTabs() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(TABS));
  } catch {
    saved = null;
  }
  const paths = saved?.paths?.filter(Boolean) ?? [localStorage.getItem(LAST_REPO)].filter(Boolean);
  if (paths.length === 0) return;
  tabs.splice(0, tabs.length, ...paths.map(() => newTab()));
  active = Math.min(Math.max(0, saved?.active ?? 0), tabs.length - 1);
  redraw();
  await Promise.all(paths.map((path, i) => openRepo(path, tabs[i])));
  // Drop any that couldn't be opened, such as a folder that's been moved
  for (let i = tabs.length - 1; i >= 0; i--) if (!tabs[i].repo && tabs.length > 1) closeTab(i);
}

// Opens the folders Graft's been asked to open, each in a tab of its own: by
// the `graft` command in a terminal or by dropping one on the Dock icon. Ones
// that arrived before the window loaded are waiting.
export async function openAskedFor() {
  await listen("opened", openWaiting);
  await openWaiting();
}

async function openWaiting() {
  for (const path of await invoke("opened_folders")) await openInTab(path);
}

// Says that Graft is about to restart to update, so that it doesn't take the
// folders it was first started with for new ones
export async function sayUpdating(now) {
  await invoke("updating", { now }).catch(() => {});
}

// The `graft` command, and whether it's installed, or null without an app to ask
export async function terminalCommand() {
  return invoke("terminal_command").catch(() => null);
}

// Installs it, and says what went wrong if it didn't work: { error } or, when
// the question about the password was closed, { note }
export async function installTerminalCommand() {
  try {
    return (await invoke("install_terminal_command")) ? {} : { note: "Nothing was installed." };
  } catch (error) {
    return { error: String(error) };
  }
}

// Reloads a tab's history and status (the active tab's, unless told otherwise)
export async function refresh(tab = current()) {
  if (!tab.repo) return redraw();
  const git = gitIn(tab);
  try {
    const [log, status, inProgress, remotes, settings] = await Promise.all([
      git("log"),
      git("status"),
      git("in_progress"),
      git("remotes"),
      forgeSettings(tab),
    ]);
    const sites = parseRemotes(remotes).map((remote) => ({ ...remote, forge: forgeOf(remote.url, settings) }));
    tab.forge = sites.find((remote) => remote.name === "origin")?.forge ?? null;
    tab.requestWord = requestWord(sites.map((remote) => remote.forge));
    tab.commits = parseLog(
      log,
      sites.map((remote) => remote.name)
    );
    tab.graph = layoutGraph(tab.commits);
    tab.status = parseStatus(status);
    // When a merge or cherry-pick stops for conflicts, its commit message
    // goes in the box, and anything already there is kept for after
    const was = tab.inProgress;
    tab.inProgress = parseInProgress(inProgress);
    if (tab.inProgress && !was) {
      const theirs = splitMessage(tab.inProgress.message);
      if (joinMessage(tab.message) !== "" && !sameMessage(tab.message, theirs)) tab.draftMessage = tab.message;
      tab.message = theirs;
    }
    if (was && !tab.inProgress) {
      if (joinMessage(tab.message) === "" || sameMessage(tab.message, splitMessage(was.message))) {
        tab.message = tab.draftMessage ?? EMPTY_MESSAGE;
      }
      tab.draftMessage = null;
    }
    if (tab.inProgress) tab.amend = false;
    tab.amendStaged = tab.amend && tab.status.branch.oid ? parseAmendStaged(await git("amend_staged")) : [];
    if (tab.selectedCommit && !tab.commits.some((c) => c.hash === tab.selectedCommit)) {
      tab.selectedCommit = null;
      tab.details = null;
    }
    tab.files.selection = selection.prune(tab.files.selection, listPaths(tab, tab.files.staged));
    await loadChangesDiff(tab);
    // The rings try again after failing to list the files
    if (tab.rings?.error) tab.rings.head = undefined;
  } catch (error) {
    fail(error, tab);
  }
  redraw();
}

export function setView(view) {
  current().view = view;
  redraw();
}

// Rings

// How many files' history are read at once
const READ_AT_ONCE = 6;

// Reads who wrote each line of every text file in the last commit, for the
// rings view (src/rings.js), a few files at a time, redrawing as it goes.
// Reading stops when you leave the view or close the tab, and carries on when
// you come back. Nothing new happens while the last commit is the one read.
//
// A file read before isn't read again if its blob is the same, so after a
// commit only the files it changed are. A blame depends on the history as
// well as the file, though, so that's only while the new last commit comes
// after the one they were read at. After an amend or a rebase, everything is
// read again.
export async function loadRings(tab = current()) {
  if (!tab.repo || !tab.status) return;
  const head = tab.status.branch.oid ?? null;
  tab.rings ??= {
    head: undefined,
    files: [],
    wedges: [],
    blames: new Map(),
    // Blames by blob and path, as read at cacheHead
    cache: new Map(),
    cacheHead: null,
    keys: new Map(),
    queue: [],
    unread: 0,
    reading: false,
    pick: null,
    error: null,
  };
  const rings = tab.rings;
  if (rings.head === head) return readRings(tab);
  if (rings.cacheHead && !(head && isAncestor(tab.commits, rings.cacheHead, head))) rings.cache = new Map();
  // No files while they're being listed
  Object.assign(rings, { head, files: null, wedges: [], blames: new Map(), queue: [], unread: 0, error: null });
  if (!head) {
    rings.files = [];
    return redraw();
  }
  const git = gitIn(tab);
  try {
    const [text, tree] = await Promise.all([git("text_files"), git("tree")]);
    if (rings.head !== head) return;
    rings.files = parseTextFiles(text);
    rings.wedges = wedgesFor(rings.files);
    const blobs = parseTree(tree);
    rings.keys = new Map(rings.files.map((file) => [file.path, `${blobs.get(file.path)}\0${file.path}`]));
    rings.cacheHead = head;
    // Every wedge grows at once: one file from each in turn
    const queues = rings.wedges.map((wedge) => [...wedge.paths]);
    while (queues.some((queue) => queue.length > 0)) {
      for (const queue of queues) {
        if (queue.length === 0) continue;
        const path = queue.shift();
        const known = rings.cache.get(rings.keys.get(path));
        if (known) rings.blames.set(path, known);
        else rings.queue.push(path);
      }
    }
    rings.unread = rings.queue.length;
  } catch (error) {
    if (rings.head === head) {
      rings.files ??= [];
      rings.error = String(error);
    }
    return redraw();
  }
  redraw();
  await readRings(tab);
}

// Blames the files still to read, while they're wanted
async function readRings(tab) {
  const rings = tab.rings;
  const { head } = rings;
  const wanted = () => rings.head === head && tab.view === "rings" && tabs.includes(tab);
  if (rings.reading || rings.queue.length === 0 || !wanted()) return;
  rings.reading = true;
  const git = gitIn(tab);
  const read = async () => {
    while (rings.queue.length > 0 && wanted()) {
      const path = rings.queue.shift();
      try {
        const blame = parseBlame(await git("blame", { path }));
        if (rings.head === head) {
          rings.cache.set(rings.keys.get(path), blame);
          rings.blames.set(path, blame);
        }
      } catch {
        // A file git can't say this about is left out
      }
      if (rings.head !== head) return;
      rings.unread -= 1;
      redrawSoon();
    }
  };
  try {
    await Promise.all(Array.from({ length: READ_AT_ONCE }, read));
  } finally {
    rings.reading = false;
  }
  if (rings.head !== head) {
    // The last commit changed while reading: read for the new one
    if (tab.view === "rings" && tabs.includes(tab)) readRings(tab);
    return;
  }
  // Only what's in the last commit is kept
  if (rings.queue.length === 0) {
    const keys = new Set(rings.keys.values());
    for (const key of rings.cache.keys()) if (!keys.has(key)) rings.cache.delete(key);
  }
  redraw();
}

// The ring and folder clicked on, kept while the view is redrawn: { key, start }
export function pickRing(pick) {
  const tab = current();
  if (tab.rings) tab.rings.pick = pick;
  redraw();
}

// Redraws at most this often while the rings are being read
let soon = null;
function redrawSoon() {
  soon ??= setTimeout(() => {
    soon = null;
    redraw();
  }, 200);
}

// Diffs, shared by the history and changes views. Pictures are shown as
// pictures, before and after, from wherever each side lives.

function forgetImages(tab, owner) {
  for (const url of tab.imageUrls[owner]) URL.revokeObjectURL(url);
  tab.imageUrls[owner].clear();
}

// The picture's address, and its size in bytes
async function loadImage(tab, owner, type, side) {
  if (!side) return null;
  try {
    const blob = new Blob([await gitIn(tab)("file_bytes", side)], { type });
    const url = URL.createObjectURL(blob);
    tab.imageUrls[owner].add(url);
    return { url, size: blob.size };
  } catch {
    // Not there on this side: the picture is new, or was deleted
    return null;
  }
}

// before and after: { source, path }, where source is a commit, "HEAD",
// "index" or "working"
async function loadFileDiff(tab, owner, path, loadText, before, after) {
  const type = imageType(path);
  try {
    if (type) {
      forgetImages(tab, owner);
      const [beforeImage, afterImage] = await Promise.all([
        loadImage(tab, owner, type, before),
        loadImage(tab, owner, type, after),
      ]);
      // Vector pictures (SVG) may have no size of their own, so they're given one
      return { path, image: { before: beforeImage, after: afterImage, vector: type === "image/svg+xml" }, lines: [] };
    }
    const output = await loadText();
    return { path, output, ...parseDiff(output) };
  } catch (error) {
    return { path, error: String(error), lines: [] };
  }
}

export function setImageMode(mode) {
  prefs.imageMode = mode;
  localStorage.setItem(IMAGE_MODE, mode);
  redraw();
}

// Changes the page at once. The window's own title bar follows the mode too,
// where the system lets it.
export function showTheme() {
  applyTheme(prefs);
  getCurrentWindow()
    .setTheme(prefs.mode === "system" ? null : prefs.mode)
    .catch(() => {});
}

export function setMode(mode) {
  prefs.mode = mode;
  localStorage.setItem(MODE, mode);
  showTheme();
}

export function setPalette(palette) {
  prefs.palette = palette;
  localStorage.setItem(PALETTE, palette);
  showTheme();
}

// Choosing a colour of your own also chooses it as the palette
export function setOwnColour(colour) {
  if (!isColour(colour)) return;
  prefs.ownColour = colour;
  localStorage.setItem(OWN, colour);
  setPalette("own");
}

export function setCheckForUpdates(on) {
  prefs.checkForUpdates = on;
  localStorage.setItem(CHECK_FOR_UPDATES, on ? "yes" : "no");
}

// History

export async function selectCommit(hash) {
  const tab = current();
  if (tab.selectedCommit === hash) return;
  tab.selectedCommit = hash;
  redraw();
  const git = gitIn(tab);
  try {
    const [info, files] = await Promise.all([
      git("commit_info", { commit: hash }).then(parseCommitInfo),
      git("commit_files", { commit: hash, parent: parentOf(tab, hash) }).then(parseNameStatus),
    ]);
    // Someone may have moved on to another commit while these loaded
    if (tab.selectedCommit !== hash) return;
    // A stash's other parents are git's bookkeeping, hidden from the history
    // (foldStash in src/git/log.js), so it isn't shown as a merge
    const listed = tab.commits.find((c) => c.hash === hash);
    if (listed?.stash) info.parents = listed.parents;
    tab.details = { hash, info, files, selectedFile: null, diff: null };
    if (files.length > 0) await loadCommitFile(tab, files[0]);
  } catch (error) {
    if (tab.selectedCommit === hash) tab.details = { hash, error: String(error) };
  }
  redraw();
}

function parentOf(tab, hash) {
  return tab.commits.find((c) => c.hash === hash)?.parents[0] ?? null;
}

export function selectCommitFile(file) {
  return loadCommitFile(current(), file);
}

async function loadCommitFile(tab, file) {
  const details = tab.details;
  if (!details) return;
  const { hash } = details;
  const parent = parentOf(tab, hash);
  details.selectedFile = file;
  const diff = await loadFileDiff(
    tab,
    "details",
    file.path,
    () => gitIn(tab)("commit_diff", { commit: hash, parent, path: file.path, oldPath: file.oldPath ?? null }),
    parent && file.status !== "A" ? { source: parent, path: file.oldPath ?? file.path } : null,
    file.status === "D" ? null : { source: hash, path: file.path }
  );
  if (tab.details === details && details.selectedFile === file) details.diff = diff;
  redraw();
}

export function setHistoryFocus(focus) {
  const tab = current();
  if (focus === "files" && !tab.details?.files?.length) return;
  tab.historyFocus = focus;
  redraw();
}

export function moveCommitFile(step) {
  const tab = current();
  const files = tab.details?.files;
  if (!files?.length) return;
  const index = files.indexOf(tab.details.selectedFile);
  const next = index === -1 ? 0 : Math.min(files.length - 1, Math.max(0, index + step));
  if (next !== index) return loadCommitFile(tab, files[next]);
}

export function moveSelection(step) {
  const { commits, selectedCommit } = current();
  if (commits.length === 0) return;
  const index = commits.findIndex((c) => c.hash === selectedCommit);
  const next = index === -1 ? 0 : Math.min(commits.length - 1, Math.max(0, index + step));
  selectCommit(commits[next].hash);
}

export function headCommit() {
  return current().status?.branch.oid ?? null;
}

export function currentBranch() {
  return current().status?.branch.head ?? null;
}

export function createBranch(name, start, switchTo) {
  return act(current(), `Making ${name}…`, "create_branch", { name, start, switch: switchTo }, () =>
    switchTo ? `Switched to the new branch ${name}` : `Made the branch ${name}`
  );
}

// Switches to a local branch. For a remote branch, makes a local branch that
// tracks it, or if there already is one, offers to bring it up to date.
export async function switchBranch(ref) {
  const tab = current();
  if (ref.current) return;
  if (ref.type === "remote") {
    const local = ref.name.replace(/^[^/]+\//, "");
    let comparison;
    try {
      comparison = await gitIn(tab)("compare_branch", { branch: local, remoteBranch: ref.name });
    } catch (error) {
      return fail(error, tab);
    }
    if (comparison) return openUpdateBranch({ local, remote: ref.name, ...comparison });
    return act(
      tab,
      `Switching to ${local}…`,
      "switch_branch",
      { name: ref.name, remote: true },
      (carried) => `Made ${local}, tracking ${ref.name}${broughtAlong(carried)}`
    );
  }
  return act(
    tab,
    `Switching to ${ref.name}…`,
    "switch_branch",
    { name: ref.name, remote: false },
    (carried) => `Switched to ${ref.name}${broughtAlong(carried)}`
  );
}

// The Rust says whether there were uncommitted changes to bring along
const broughtAlong = (carried) => (carried ? ", and brought your changes along" : "");

// Deletes a local branch. Resolves to "deleted", "not-merged" when git
// refuses because the branch has commits it can't find anywhere else (which
// is normal after a squash merge), or null when it failed for another reason,
// having said why.
export async function deleteBranch(name, force = false) {
  const tab = current();
  if (tab.busy) return null;
  const entry = begin(tab, `Deleting ${name}…`);
  try {
    // Git says which commit it was on, so it could be made again
    const message = await gitIn(tab)("delete_branch", { name, force });
    settle(tab, entry, message.trim().replace(/\.$/, ""));
    return "deleted";
  } catch (error) {
    // The dialog asks again
    if (/not fully merged/.test(String(error))) {
      settle(tab, entry, null);
      return "not-merged";
    }
    settle(tab, entry, { failed: String(error) });
    return null;
  } finally {
    tab.busy = null;
    await refresh(tab);
  }
}

// Renames a local branch. It goes on tracking the same remote branch.
export function renameBranch(name, newName) {
  return act(current(), `Renaming ${name}…`, "rename_branch", { name, newName }, () => `Renamed ${name} to ${newName}`);
}

// Deletes a branch from a remote, such as old-idea from origin
export function deleteRemoteBranch(remote, branch) {
  return act(
    current(),
    `Deleting ${remote}/${branch}…`,
    "delete_remote_branch",
    { remote, branch },
    () => `Deleted ${branch} from ${remote}`
  );
}

// The remote branch a local branch tracks, or null
export async function upstreamOf(name) {
  const tab = current();
  try {
    return parseUpstream(await gitIn(tab)("branch_upstream", { name }));
  } catch {
    return null;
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
    current(),
    `Updating ${local}…`,
    "update_branch",
    { branch: local, remoteBranch: remote, how, switch: switchTo },
    (carried) => UPDATED[how](local, remote) + broughtAlong(carried)
  );
}

// What the push and pull dialogs offer: the remotes, every branch, and the
// remote branch that `branch` tracks. Null if it can't be found out.
export async function branchChoices(branch) {
  const tab = current();
  if (!tab.repo) return null;
  try {
    const remotes = parseRemotes(await gitIn(tab)("remotes"));
    const branches = parseBranches(
      await gitIn(tab)("branches"),
      remotes.map((remote) => remote.name)
    );
    const upstream = branch ? await upstreamOf(branch) : null;
    // Which site each is on, so the push dialog can offer a pull or merge request
    const settings = await forgeSettings(tab);
    for (const remote of remotes) remote.forge = forgeOf(remote.url, settings);
    return { remotes, branches, upstream, defaultRemote: defaultRemote(remotes)?.name ?? remotes[0]?.name };
  } catch (error) {
    fail(error, tab);
    return null;
  }
}

// What git's config says about which sites servers are (`graft.forge`, for
// a server Graft can't tell by its name; see forgeOf)
async function forgeSettings(tab) {
  try {
    return parseForgeSettings(await gitIn(tab)("forge_settings"));
  } catch {
    // Without them, the addresses are enough to go on
    return [];
  }
}

// What the repository's remotes call a request to merge a branch, for the
// menus: a merge request on GitLab, a pull request on GitHub
export function requestName() {
  return state.requestWord;
}

// Pushes a local branch to a branch of the same name on `remote`, and opens
// the page for a new pull request (or merge request, on GitLab) from it if
// asked. A force push replaces the branch there (see the Rust).
export async function push(branch, remote, { force = false, tags = false, request = false } = {}) {
  const tab = current();
  if (!tab.repo || !branch || !remote) return;
  const done = await act(
    tab,
    `${force ? "Force pushing" : "Pushing"} ${branch} to ${remote}…`,
    "push",
    { branch, remote, force, tags },
    () => `${force ? "Force pushed" : "Pushed"} ${branch} to ${remote}`
  );
  if (!done || !request) return;

  let forge = null;
  try {
    const remotes = parseRemotes(await gitIn(tab)("remotes"));
    const url = remotes.find((r) => r.name === remote)?.url;
    forge = url && forgeOf(url, await forgeSettings(tab));
  } catch {
    // The push worked; only the page can't be found
  }
  if (forge) await openUrl(newRequestUrl(forge, branch));
  else
    fail(
      `Pushed ${branch}, but Graft can't tell whether ${remote} is on GitHub or GitLab, so it can't open a pull or merge request there.`,
      tab
    );
}

// Opens a link from a commit message in the browser: only web pages and
// email addresses, as src/git/markdown.js makes
export function openLink(href) {
  if (/^(?:https?:|mailto:)/i.test(href)) openUrl(href);
}

// The repository's remotes, for the fetch dialog
export async function remoteList() {
  const tab = current();
  if (!tab.repo) return [];
  try {
    return parseRemotes(await gitIn(tab)("remotes"));
  } catch (error) {
    fail(error, tab);
    return [];
  }
}

// Adds a remote, fetching from it straight away if asked. Resolves to
// { result } when the remote was added, or null, having said why.
export async function addRemote(name, url, fetch) {
  const tab = current();
  // act would quietly do nothing, so this says why
  if (tab.busy) {
    fail("Wait until git has finished what it's doing, then add the remote", tab);
    return null;
  }
  const added = await act(tab, `Adding ${name}…`, "add_remote", { name, url }, () => `Added ${name}`);
  // The remote's there even if the fetch fails, which says so itself
  if (added && fetch) {
    await fetchFrom(name, tab);
  }
  return added;
}

// Fetches from one remote, or from every remote when `remote` is empty
export function fetchFrom(remote = "", tab = current()) {
  if (!tab.repo) return;
  return act(
    tab,
    remote ? `Fetching from ${remote}…` : "Fetching…",
    (git) => fetchWithTags(git, remote),
    {},
    (tags) => {
      const text = `Fetched ${repoName(tab)} from ${remote || "every remote"}${movedTagsText(tags)}`;
      return tags.failed.length > 0 ? { warning: text } : text;
    }
  );
}

// Moves your tag to where a remote has its own, given that one's ref from the
// history, { name: "origin/v1", remote: "origin", tag: "v1" }
export function moveTagTo(ref) {
  const tab = current();
  return act(
    tab,
    `Moving your tag to ${ref.name}…`,
    async (git) => {
      const move = moveTo(await tagRefs(git), ref);
      if (!move) throw new Error(`There's no tag of yours to move to ${ref.name} any more`);
      const { failed } = await git("move_tags", { tags: [move] });
      if (failed.length > 0)
        throw new Error(`Git couldn't move ${move.name}. Something else may have just changed it.`);
    },
    {},
    () => `Moved your tag ${ref.tag} to ${ref.name}`
  );
}

async function tagRefs(git) {
  const [refs, remotes] = await Promise.all([git("tag_refs"), git("remotes")]);
  return parseTagRefs(
    refs,
    parseRemotes(remotes).map(({ name }) => name)
  );
}

// Fetches, then moves your tags along with the remotes' (src/git/tags.js).
// Resolves to the names of the tags that { moved, failed }. If it's cut short,
// or a remote can't be reached, the next fetch picks up where it left off,
// since what's kept is only where the tags were last the same.
async function fetchWithTags(git, remote) {
  let kept = await git("agreed_tags");
  let agreed = parseAgreed(kept);
  const keepAgreed = async (refs) => {
    agreed = updateAgreed(agreed, refs);
    const text = formatAgreed(agreed);
    if (text !== kept) await git("keep_agreed_tags", { text });
    kept = text;
  };
  // Before fetching too, for tags pushed or moved since the last fetch
  await keepAgreed(await tagRefs(git));
  let failure = null;
  try {
    await git("fetch", { remote });
  } catch (error) {
    failure = error;
  }
  // Even if one remote couldn't be reached, the others' tags may have moved
  let after = await tagRefs(git);
  const all = !failure && (!remote || after.remote.size === 1);
  const moves = tagsToMove(after, agreed, { all });
  let tags = { moved: [], failed: [] };
  if (moves.length > 0) {
    tags = await git("move_tags", { tags: moves });
    after = await tagRefs(git);
  }
  await keepAgreed(after);
  if (failure) throw failure;
  return tags;
}

const PULL_MODES = {
  default: "",
  "ff-only": ", fast-forward only",
  rebase: ", with rebase",
  merge: ", with a merge",
};

// Pulls into the current branch: `mode` is "default" (the person's own git
// settings), "ff-only", "rebase" or "merge"
// Pulls a remote branch into the current branch
export function pull(remote, branch, mode = "default") {
  const tab = current();
  const into = currentBranch();
  if (!into || !remote || !branch) return;
  const from = `${remote}/${branch}`;
  return act(
    tab,
    `Pulling ${from} into ${into}${PULL_MODES[mode]}…`,
    "pull",
    { mode, remote, branch },
    () => `Pulled ${from} into ${into}`
  );
}

// Merges a branch, remote branch, tag or commit into the current branch.
// If git stops for conflicts, the changes view shows them.
export async function merge(what, label, mode = "default") {
  const tab = current();
  const into = currentBranch();
  if (!into || !what) return;
  const done = await act(tab, `Merging ${label} into ${into}…`, "merge", { what, mode }, (result) =>
    result === "conflicts"
      ? {
          warning: `Merging ${label} into ${into} stopped for conflicts. Fix them, stage the files and commit to finish.`,
        }
      : `Merged ${label} into ${into}`
  );
  if (done?.result === "conflicts") {
    tab.view = "changes";
    redraw();
  }
}

// Copies a commit onto the current branch. If it stops for conflicts, they
// show in Changes, as a merge's do.
export async function cherryPick(commit) {
  const tab = current();
  const onto = currentBranch();
  if (!onto) return null;
  const what = `${commit.shortHash} ${commit.subject}`;
  const done = await act(
    tab,
    `Cherry-picking ${commit.shortHash} onto ${onto}…`,
    "cherry_pick",
    { commit: commit.hash },
    (result) => {
      // Git stops when the changes are on the branch already, with nothing
      // to fix, so that's undone below, and said once it has been
      if (result === "empty") return null;
      if (result === "conflicts") {
        return {
          warning: `Cherry-picking ${what} stopped for conflicts. Fix them, stage the files and commit to finish.`,
        };
      }
      return `Copied ${what} onto ${onto}`;
    }
  );
  if (!done) return null;
  if (done.result === "empty") {
    await act(tab, "Undoing the cherry-pick…", "cherry_pick_abort", {});
    note(tab, { warning: `${what}: its changes are on ${onto} already, so there's nothing to copy.` });
    return null;
  }
  if (done.result === "conflicts") {
    tab.view = "changes";
    redraw();
  }
  return done;
}

// Gives up on a merge or cherry-pick that stopped for conflicts, and on its
// message
export async function abortInProgress() {
  const tab = current();
  if (!tab.inProgress) return;
  const { kind } = tab.inProgress;
  const command = kind === "merge" ? "merge_abort" : "cherry_pick_abort";
  // Refreshing afterwards puts back what was in the commit box before
  await act(tab, `Aborting the ${kind}…`, command, {}, () => `Aborted the ${kind}`);
}

// Changes. Each list (unstaged and staged) can have several files selected;
// the diff shows the one the arrow keys are on.

function filesIn(tab, staged) {
  const { status } = tab;
  if (!status) return [];
  if (staged) return tab.amend ? tab.amendStaged : status.staged;
  return [...status.conflicted, ...status.unstaged];
}

export function changeList(staged) {
  return filesIn(current(), staged);
}

const listPaths = (tab, staged) => filesIn(tab, staged).map((file) => file.path);

export function isSelected(path, staged) {
  const { files } = current();
  return files.staged === staged && files.selection.paths.includes(path);
}

async function selectFiles(tab, staged, chosen) {
  tab.files = { staged, selection: chosen };
  await loadChangesDiff(tab);
  redraw();
}

async function loadChangesDiff(tab) {
  const { staged, selection: chosen } = tab.files;
  const file = filesIn(tab, staged).find((f) => f.path === chosen.cursor);
  if (!file) {
    tab.diff = null;
    return;
  }
  const { path, origPath } = file;
  const untracked = file.status === "?";
  const amend = staged && tab.amend;
  // While amending, a staged picture is compared with the commit before the
  // last one, which the first commit doesn't have
  const base = amend ? parentOf(tab, tab.status.branch.oid) : "HEAD";
  const was = tab.diff;
  const diff = await loadFileDiff(
    tab,
    "changes",
    path,
    () => gitIn(tab)("diff", { path, staged, untracked, amend }),
    staged ? base && { source: base, path: origPath ?? path } : { source: "index", path },
    staged ? { source: "index", path } : { source: "working", path }
  );
  // Lines can be staged from a text diff, but not from a file with conflicts,
  // which is staged whole once they're fixed, nor from one that isn't UTF-8:
  // its diff reaches the window with � in place of what it couldn't read,
  // so a patch made from it wouldn't match the file
  diff.partial = !diff.image && !diff.binary && !diff.error && file.status !== "U" && !diff.output.includes("\uFFFD");
  diff.staged = staged;
  diff.untracked = untracked;
  // The same diff again (after coming back to the window, say) keeps the
  // lines chosen in it
  const same = was && was.path === path && was.staged === staged && was.output === diff.output;
  diff.chosen = same ? was.chosen : [];
  diff.anchor = same ? was.anchor : null;
  tab.diff = diff;
}

// Lines in the diff of changes, to stage or unstage on their own. A click
// on a changed line's number chooses just that line, or with Shift, the
// changed lines from the last one clicked, and with ⌘ (Ctrl elsewhere), adds
// or takes away the one line. Dragging chooses the lines dragged over.

const isChange = (line) => line.type === "add" || line.type === "delete";

function changesBetween(lines, from, to) {
  const [low, high] = from < to ? [from, to] : [to, from];
  const found = [];
  for (let i = low; i <= high; i++) if (isChange(lines[i])) found.push(i);
  return found;
}

export function chooseLine(index, { shift = false, toggle = false } = {}) {
  const { diff } = current();
  if (!diff?.partial || !isChange(diff.lines[index])) return;
  if (shift && diff.anchor !== null) {
    diff.chosen = [...new Set([...diff.chosen, ...changesBetween(diff.lines, diff.anchor, index)])];
  } else if (toggle) {
    diff.chosen = diff.chosen.includes(index) ? diff.chosen.filter((i) => i !== index) : [...diff.chosen, index];
    diff.anchor = index;
  } else {
    diff.chosen = diff.chosen.length === 1 && diff.chosen[0] === index ? [] : [index];
    diff.anchor = index;
  }
  redraw();
}

// While dragging from the last line clicked
export function dragToLine(index) {
  const { diff } = current();
  if (!diff?.partial || diff.anchor === null) return;
  const chosen = changesBetween(diff.lines, diff.anchor, index);
  if (chosen.join() === diff.chosen.join()) return;
  diff.chosen = chosen;
  redraw();
}

export function clearChosenLines() {
  const { diff } = current();
  if (!diff?.chosen?.length) return false;
  diff.chosen = [];
  diff.anchor = null;
  redraw();
  return true;
}

// The diff's hunks, each with the chosen lines in it
export function diffHunks() {
  const { diff } = current();
  if (!diff?.partial) return [];
  return hunks(diff.lines).map((hunk) => ({ ...hunk, chosen: hunk.changes.filter((i) => diff.chosen.includes(i)) }));
}

// The lines to stage, unstage or discard: the chosen ones, in the hunk whose
// header is at `hunk`, or in every hunk if it's null. When none are chosen
// there, it's the whole hunk. `what` says which, and `all` whether that's
// every change in the file.
export function linesFor(hunk = null) {
  const { diff } = current();
  if (!diff?.partial) return null;
  const every = diffHunks();
  const within = every.filter((h) => hunk === null || h.header === hunk);
  const chosen = within.flatMap((h) => h.chosen);
  const lines = chosen.length > 0 ? chosen : within.flatMap((h) => h.changes);
  if (lines.length === 0) return null;
  const what =
    chosen.length > 0
      ? `${chosen.length === 1 ? "1 line" : `${chosen.length} lines`}`
      : within.length === 1
        ? "the hunk"
        : "every hunk";
  return { lines, what, all: lines.length === every.flatMap((h) => h.changes).length };
}

// A patch of some lines, or null after saying why there can't be one
function linesPatch(tab, lines, reverse) {
  try {
    return makePatch(tab.diff.output, lines, { reverse });
  } catch (error) {
    fail(error.message, tab);
    return null;
  }
}

// Stages some lines (see linesFor), or from the staged diff, unstages them
export function stageLines(hunk = null) {
  const tab = current();
  const { diff } = tab;
  const chosen = linesFor(hunk);
  const patch = chosen && linesPatch(tab, chosen.lines, diff.staged);
  if (!patch) return null;
  const [doing, done] = diff.staged ? ["Unstaging", "Unstaged"] : ["Staging", "Staged"];
  return act(
    tab,
    `${doing} ${chosen.what}…`,
    "apply_patch",
    { patch, reverse: diff.staged },
    () => `${done} ${chosen.what} of ${diff.path}`
  );
}

// Throws away some unstaged lines' changes (see linesFor), for good, putting
// them back as they're staged. The working tree has the diff's new side, so
// the patch comes off it backwards, as unstaging takes one off the index.
export function discardLines(hunk = null) {
  const tab = current();
  const { diff } = tab;
  if (diff?.staged) return null;
  const chosen = linesFor(hunk);
  const patch = chosen && linesPatch(tab, chosen.lines, true);
  if (!patch) return null;
  return act(
    tab,
    `Discarding ${chosen.what}…`,
    "discard_patch",
    { patch },
    () => `Discarded ${chosen.what} of ${diff.path}`
  );
}

// A plain click on one of several selected files might be the first half of
// a double-click on all of them, so it waits a moment before letting go of
// the others
let narrowing = null;

export function clickFile(file, staged, event) {
  const tab = current();
  if (event.detail > 1) return;
  clearTimeout(narrowing);
  const toggle = isMac ? event.metaKey : event.ctrlKey;
  const now = tab.files.staged === staged ? tab.files.selection : selection.EMPTY;
  if (!event.shiftKey && !toggle && now.paths.length > 1 && now.paths.includes(file.path)) {
    narrowing = setTimeout(() => selectFiles(tab, staged, selection.single(file.path)), 500);
    return selectFiles(tab, staged, { ...now, cursor: file.path });
  }
  return selectFiles(
    tab,
    staged,
    selection.click(now, listPaths(tab, staged), file.path, { shift: event.shiftKey, toggle })
  );
}

// The arrow keys. Off the end of one list, they carry on into the other.
export function moveFileCursor(step, { shift = false } = {}) {
  const tab = current();
  const { staged } = tab.files;
  const moved = selection.move(tab.files.selection, listPaths(tab, staged), step, { shift });
  if (moved) return selectFiles(tab, staged, moved);
  if (shift) return;
  // Down from the unstaged files goes into the staged ones, and up from the
  // staged ones goes back
  const other = listPaths(tab, !staged);
  if (other.length > 0 && step > 0 === !staged) {
    return selectFiles(tab, !staged, selection.single(step > 0 ? other[0] : other.at(-1)));
  }
}

export function selectAllFiles() {
  const tab = current();
  return selectFiles(tab, tab.files.staged, selection.all(listPaths(tab, tab.files.staged)));
}

// Stages or unstages the selected files, or just `path` if it isn't one of
// them. The file after them is selected next, so you can keep going.
export async function toggleFiles(path, staged) {
  const tab = current();
  clearTimeout(narrowing);
  const fromStaged = path ? staged : tab.files.staged;
  const chosen = path && !isSelected(path, staged) ? [path] : tab.files.selection.paths;
  if (chosen.length === 0) return;
  const before = listPaths(tab, fromStaged);
  const done = await act(
    tab,
    fromStaged ? "Unstaging…" : "Staging…",
    fromStaged ? "unstage" : "stage",
    fromStaged ? { paths: chosen, amend: tab.amend } : { paths: chosen }
  );
  if (!done) return;
  const next = selection.afterRemoving(before, chosen, listPaths(tab, fromStaged));
  // When the list's empty, follow the files to the other list
  if (next.paths.length === 0) {
    await selectFiles(tab, !fromStaged, selection.prune(selection.all(chosen), listPaths(tab, !fromStaged)));
  } else {
    await selectFiles(tab, fromStaged, next);
  }
}

export function stage(paths) {
  if (paths.length === 0) return null;
  return act(current(), "Staging…", "stage", { paths });
}

export function unstage(paths) {
  if (paths.length === 0) return null;
  const tab = current();
  return act(tab, "Unstaging…", "unstage", { paths, amend: tab.amend });
}

// The files a right-click on one acts on: every selected file, if it's one
// of them, or else just that one, which then becomes the selection
export async function filesFor(path, staged) {
  const tab = current();
  if (!isSelected(path, staged)) await selectFiles(tab, staged, selection.single(path));
  return filesIn(tab, staged).filter((file) => tab.files.selection.paths.includes(file.path));
}

// Stashes some files' changes, staged and unstaged. git stash can't take
// part of a staged rename, so a renamed file is unstaged first, becoming a
// deleted file and a new one, and both go in the stash. Staged again after
// the stash is popped, they're a rename again.
export async function stashFiles(files, message) {
  const tab = current();
  const renamed = files.filter((file) => file.origPath).flatMap((file) => [file.path, file.origPath]);
  if (renamed.length > 0 && !(await act(tab, "Stashing…", "unstage", { paths: renamed, amend: false }))) return null;
  const paths = [...new Set([...files.map((file) => file.path), ...renamed])];
  const what = files.length === 1 ? files[0].path : `${files.length} files`;
  const done = await act(tab, "Stashing…", "stash_files", { paths, message }, () => `Stashed ${what}`);
  if (done) await selectFiles(tab, tab.files.staged, selection.EMPTY);
  return done;
}

// Puts a stash's changes back in your files, and with `pop`, deletes it
// after (not when they clash with your files: git keeps it then)
export async function applyStash(commit, pop = false) {
  const tab = current();
  return act(
    tab,
    pop ? "Popping the stash…" : "Applying the stash…",
    "apply_stash",
    { commit: commit.hash, pop },
    () => (pop ? "Popped the stash" : "Applied the stash")
  );
}

// Deletes a stash, then selects the commit it was made on
export async function dropStash(commit) {
  const tab = current();
  const done = await act(tab, "Deleting the stash…", "drop_stash", { commit: commit.hash }, () => "Deleted the stash");
  if (done && tab.selectedCommit === commit.hash && tab === current()) await selectCommit(commit.parents[0]);
  return done;
}

// The selected files that can be discarded, in the list the selection is in
export function discardable() {
  const tab = current();
  const { staged, selection: chosen } = tab.files;
  const files = filesIn(tab, staged).filter((file) => chosen.paths.includes(file.path));
  // A conflicted file is fixed by the merge, not discarded
  return { files: files.filter((file) => file.status !== "U"), staged };
}

// Throws away the changes to some files, for good (see src/git/discard.js).
// The file after them is selected next, as after staging.
export async function discardFiles(files, staged) {
  const tab = current();
  clearTimeout(narrowing);
  const plan = discardPlan(files, staged);
  if (plan.count === 0) return null;
  const before = listPaths(tab, staged);
  const what = plan.count === 1 ? files.find((file) => file.status !== "U").path : `${plan.count} files`;
  const success = () => `Discarded the changes to ${what}`;
  let done = true;
  if (plan.clean.length > 0) {
    done = await act(tab, "Discarding…", "clean", { paths: plan.clean }, plan.restore.length ? null : success);
  }
  if (done && plan.restore.length > 0) {
    done = await act(tab, "Discarding…", "discard", { paths: plan.restore, staged }, success);
  }
  const after = listPaths(tab, staged);
  const next = done
    ? selection.afterRemoving(
        before,
        files.map((file) => file.path),
        after
      )
    : selection.prune(tab.files.selection, after);
  await selectFiles(tab, staged, next);
  return done;
}

// part: "subject" or "description"
export function setMessage(part, text) {
  const tab = current();
  tab.message = { ...tab.message, [part]: text };
}

// Puts a whole message in the commit box, as pasting into the subject does
export function replaceMessage(message) {
  current().message = message;
}

// Why the commit button can't be pressed yet, or null when it can
export function commitBlocker() {
  const tab = current();
  return whyNotCommit({
    busy: Boolean(tab.busy),
    finishing: tab.inProgress?.kind ?? null,
    conflicted: tab.status?.conflicted.length ?? 0,
    amend: tab.amend,
    hasCommit: tab.status?.branch.oid != null,
    staged: tab.status?.staged.length ?? 0,
    message: joinMessage(tab.message),
    // Split and joined as the box's is, so an unchanged message matches
    lastMessage: tab.lastMessage == null ? null : joinMessage(splitMessage(tab.lastMessage)),
  });
}

export function canCommit() {
  return commitBlocker() === null;
}

// Amending starts from the last commit's message, unless one's been written
export async function setAmend(on) {
  const tab = current();
  tab.amend = on;
  if (on && tab.status?.branch.oid) {
    try {
      const { message } = parseCommitInfo(await gitIn(tab)("commit_info", { commit: tab.status.branch.oid }));
      // Unless it was unticked while that loaded
      if (tab.amend) {
        tab.lastMessage = message;
        // Unless a message has been typed
        if (joinMessage(tab.message) === "") tab.message = tab.amendMessage = splitMessage(message);
      }
    } catch (error) {
      fail(error, tab);
    }
  } else if (!on && tab.amendMessage && sameMessage(tab.message, tab.amendMessage)) {
    tab.message = EMPTY_MESSAGE;
  }
  if (!on) tab.amendMessage = tab.lastMessage = null;
  // The staged files change, to include the last commit's or not
  await refresh(tab);
}

// The commit amending would replace is on the branch's upstream already, so
// pushing afterwards would need a force push
export function amendingPushed() {
  return isPushed(current().status?.branch);
}

export async function commit() {
  const tab = current();
  if (!canCommit()) return;
  const { amend, lastMessage } = tab;
  // An amended commit keeps its message exactly as it was, unless it's changed
  const unchanged = amend && lastMessage != null && sameMessage(tab.message, splitMessage(lastMessage));
  const message = unchanged ? lastMessage : joinMessage(tab.message);
  const subject = tab.message.subject.trim();
  // Done before the refresh that follows, so the staged files are HEAD's again
  const done = () => {
    tab.message = EMPTY_MESSAGE;
    tab.amend = false;
    tab.amendMessage = tab.lastMessage = null;
    return (amend ? "Amended" : "Committed") + ` “${subject}”`;
  };
  const committed = await act(tab, amend ? "Amending…" : "Committing…", "commit", { message, amend }, done);
  // Back to the history, with the new commit chosen, to see it there
  if (committed) {
    tab.view = "history";
    tab.historyFocus = "commits";
    if (tab === current() && tab.status?.branch.oid) await selectCommit(tab.status.branch.oid);
  }
  redraw();
  if (committed && tab === current()) revealSelectedCommit();
}
