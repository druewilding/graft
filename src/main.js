import "klods-css";
import "./style.css";

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  alert,
  badge,
  button,
  cluster,
  code,
  content,
  h1,
  header,
  p,
  page,
  spread,
  table,
  tbody,
  td,
  th,
  thead,
  tr,
} from "klods-js";

import { parseLog } from "./git/log.js";

const LAST_REPO = "graft.lastRepo";

const state = { repo: null, commits: [], error: null };

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const refVariants = {
  branch: "accent",
  remote: "info",
  tag: "warning",
  head: "danger",
  stash: "default",
  other: "default",
};

async function load(path) {
  try {
    const repo = await invoke("open_repo", { path });
    const commits = parseLog(await invoke("log", { repo: repo.root }));
    Object.assign(state, { repo, commits, error: null });
    localStorage.setItem(LAST_REPO, repo.root);
  } catch (error) {
    state.error = String(error);
  }
  render();
}

async function chooseRepo() {
  const path = await open({ directory: true, title: "Open a repository" });
  if (path) await load(path);
}

function refBadge(ref) {
  const name = ref.current ? `● ${ref.name}` : ref.name;
  return badge({ variant: refVariants[ref.type], title: ref.type }, name);
}

function commitRow(commit) {
  return tr([
    td({ class: "graft-subject" }, cluster({ class: "graft-refs" }, [...commit.refs.map(refBadge), commit.subject])),
    td(commit.author),
    td({ class: "graft-date" }, dateFormat.format(commit.date)),
    td(code({ title: commit.hash }, commit.shortHash)),
  ]);
}

function history() {
  if (!state.repo) return p("Open a repository to see its history.");
  if (state.commits.length === 0) return p("There are no commits yet.");
  return table({ dense: true, class: "graft-log" }, [
    thead(tr([th("Description"), th("Author"), th("Date"), th("Commit")])),
    tbody(state.commits.map(commitRow)),
  ]);
}

function render() {
  const { repo } = state;
  const app = document.getElementById("app");
  app.replaceChildren();
  page({ stickyHeader: true }, [
    header(
      spread([
        cluster([
          h1({ class: "graft-title" }, repo ? repo.root.split(/[\\/]/).at(-1) : "Graft"),
          repo ? badge({ title: "The repository's object format" }, repo.objectFormat.toUpperCase()) : null,
        ]),
        button({ variant: "primary", onclick: chooseRepo }, "Open a repository…"),
      ])
    ),
    content([state.error ? alert({ variant: "danger" }, state.error) : null, history()]),
  ]).render(app);
}

render();
const lastRepo = localStorage.getItem(LAST_REPO);
if (lastRepo) load(lastRepo);
