// Reads `git remote --verbose`, like "origin\tgit@github.com:me/repo.git (fetch)".
// Each remote is listed twice, for fetching and pushing: Graft wants the push one.

export function parseRemotes(output) {
  const remotes = new Map();
  for (const line of output.split("\n")) {
    const match = line.match(/^(\S+)\t(.+) \((fetch|push)\)$/);
    if (!match) continue;
    const [, name, url, kind] = match;
    if (kind === "push" || !remotes.has(name)) remotes.set(name, url);
  }
  return [...remotes].map(([name, url]) => ({ name, url }));
}

// The remote to push a branch to when it doesn't track one yet: origin if
// there is one, or else the only remote
export function defaultRemote(remotes) {
  return remotes.find((remote) => remote.name === "origin") ?? (remotes.length === 1 ? remotes[0] : null);
}

// The address of a remote's page on the web, like "https://gitlab.com/group/project",
// from however git reaches it: "https://…", "ssh://git@host:2222/…" or
// "git@host:…". Null for a folder, or anything else without a page.
export function webPage(remoteUrl) {
  const url = remoteUrl.trim();
  let match;
  let scheme = "https";
  let host;
  let path;
  if ((match = url.match(/^(https?):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/))) [, scheme, host, path] = match;
  // Over SSH, the page is on the same host, without SSH's port
  else if ((match = url.match(/^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d*)?\/(.+)$/))) [, host, path] = match;
  // "git@host:group/project", but not a Windows folder like C:\repos or C:/repos
  else if ((match = url.match(/^(?:[^@/:]+@)?([^/:\\]{2,}):(?![/\\])(.+)$/))) [, host, path] = match;
  else return null;
  path = path.replace(/\/+$/, "").replace(/\.git$/, "");
  // An owner or group, then the repository
  if (!/^[^/\s]+(?:\/[^/\s]+)+$/.test(path)) return null;
  return `${scheme}://${host.toLowerCase()}/${path}`;
}

// What Graft knows about each kind of site: what it calls a request to merge
// a branch, and where its pages are
const FORGES = {
  github: {
    name: "GitHub",
    request: "pull request",
    newRequest: (page, branch) => `${page}/pull/new/${branch.split("/").map(encodeURIComponent).join("/")}`,
    // #12 is a pull request or an issue: GitHub sends you to whichever it is
    reference: (page, sign, number) => (sign === "#" ? { url: `${page}/pull/${number}`, what: "" } : null),
  },
  gitlab: {
    name: "GitLab",
    request: "merge request",
    newRequest: (page, branch) =>
      `${page}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}`,
    // On GitLab, #12 is an issue and !12 a merge request
    reference: (page, sign, number) =>
      sign === "#"
        ? { url: `${page}/-/issues/${number}`, what: "issue " }
        : { url: `${page}/-/merge_requests/${number}`, what: "merge request " },
  },
};

// The site a remote is on, as { kind, name, request, page }, or null when
// Graft can't tell. GitHub is github.com; GitLab is gitlab.com or a server
// with "gitlab" in its name. `setting` is what git's config says ("github"
// or "gitlab", from `graft.forge`), for a server named something else.
export function forgeOf(remoteUrl, setting = null) {
  const page = webPage(remoteUrl);
  if (!page) return null;
  const host = new URL(page).hostname;
  const said = setting?.trim().toLowerCase();
  const kind = Object.hasOwn(FORGES, said)
    ? said
    : host === "github.com"
      ? "github"
      : host.split(/[.-]/).includes("gitlab")
        ? "gitlab"
        : null;
  return kind && { kind, name: FORGES[kind].name, request: FORGES[kind].request, page };
}

// The page for opening a pull or merge request from a branch
export function newRequestUrl(forge, branch) {
  return FORGES[forge.kind].newRequest(forge.page, branch);
}

// Where a reference in a message goes, like #12, !12 or group/project!12,
// as { url, title }; or null when it means nothing on this site
export function referenceLink(forge, { sign, number, project }) {
  const page = project ? `${new URL(forge.page).origin}/${project}` : forge.page;
  const found = FORGES[forge.kind].reference(page, sign, number);
  return found && { url: found.url, title: `Open ${found.what}${project ?? ""}${sign}${number} on ${forge.name}` };
}

// Reads which remote branch a local one tracks (branch_upstream in lib.rs),
// like "origin\x1frefs/heads/main", as { remote, branch, name }; or null when
// it doesn't track one, or tracks a branch of this repository
export function parseUpstream(output) {
  const [remote = "", ref = ""] = output.trim().split("\x1f");
  if (!remote || remote === "." || !ref.startsWith("refs/heads/")) return null;
  const branch = ref.slice("refs/heads/".length);
  return { remote, branch, name: `${remote}/${branch}` };
}
