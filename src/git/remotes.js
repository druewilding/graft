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

// The folder a clone goes in when it isn't given a name, as git chooses it
// (guess_dir_name): the address's last part, without ".git" or ".bundle", so
// "git@github.com:me/graft.git" and "https://github.com/me/graft/" are both
// "graft", and an address that's only a server, like
// "ssh://git@example.com:2222", is the server's name. Empty if there's none.
export function cloneName(url) {
  let path = url
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/[\\/]+$/, "")
    .replace(/[\\/]\.git$/, "");
  // Only a server: without who's logging in, or the port
  if (!/[\\/]/.test(path)) path = path.replace(/^[^@]*@/, "").replace(/:\d*$/, "");
  const name = (path.split(/[\\/:]/).at(-1) ?? "").replace(/\.(?:git|bundle)$/, "");
  return name === "." || name === ".." ? "" : name;
}

// The remote to push a branch to when it doesn't track one yet: origin if
// there is one, or else the only remote
export function defaultRemote(remotes) {
  return remotes.find((remote) => remote.name === "origin") ?? (remotes.length === 1 ? remotes[0] : null);
}

// The address of a remote's page on the web, like "https://gitlab.com/group/project",
// from however git reaches it: "https://…", "ssh://git@host:2222/…" or
// "git@host:…". Null for a folder, or anything else without a page.
//
// Over SSH, the page is on the same host, with https. The host must look
// like a real one (gitlab.example.com, not an alias from ~/.ssh/config like
// gitlab.com-work), since a page there wouldn't open.
export function webPage(remoteUrl) {
  const url = remoteUrl.trim();
  let match;
  let scheme = "https";
  let host;
  let path;
  if ((match = url.match(/^(https?):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/))) [, scheme, host, path] = match;
  // Without SSH's port, which isn't the web page's
  else if ((match = url.match(/^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d*)?\/(.+)$/))) [, host, path] = match;
  // "git@host:group/project" or "git@host:/group/project", but not a Windows
  // folder like C:\repos, whose "host" is one letter
  else if ((match = url.match(/^(?:[^@/:]+@)?([^/:\\]{2,}):(.+)$/))) [, host, path] = match;
  else return null;
  if (scheme === "https" && !url.startsWith("https:") && !isHostName(host)) return null;
  path = path
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  // An owner or group, then the repository
  if (!/^[^/\s\\]+(?:\/[^/\s\\]+)+$/.test(path)) return null;
  try {
    const page = new URL(`${scheme}://${host}/${path}`);
    return `${page.origin}/${path}`;
  } catch {
    return null;
  }
}

// A name a web server can have: words with dots, ending in letters
// (gitlab.example.com, gitlab.local), or an IP address
function isHostName(host) {
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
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

// Reads git's `graft.forge` settings (forge_settings in lib.rs), like
// "graft.https://git.example.com.forge gitlab", as [{ url, kind }], with url
// null for a plain `graft.forge`. Later ones win, as in git.
export function parseForgeSettings(output) {
  const settings = [];
  for (const line of output.split("\n")) {
    const match = line.trim().match(/^graft\.(?:(.+)\.)?forge\s+(\S+)$/i);
    if (match) settings.push({ url: match[1]?.replace(/\/+$/, "") ?? null, kind: match[2].toLowerCase() });
  }
  return settings;
}

// Which kind of site the settings say a page is on: the one for the longest
// address the page is at or under, or else a plain `graft.forge`
export function forgeSetting(settings, page) {
  let best = null;
  for (const setting of settings) {
    const length = setting.url === null ? 0 : setting.url.length;
    if (setting.url !== null && !isUnder(page, setting.url)) continue;
    if (!best || length >= best.length) best = { length, kind: setting.kind };
  }
  return best?.kind ?? null;
}

function isUnder(page, url) {
  try {
    const [a, b] = [new URL(page), new URL(url)];
    const path = b.pathname.replace(/\/+$/, "");
    return a.origin === b.origin && (a.pathname === path || a.pathname.startsWith(`${path}/`));
  } catch {
    return false;
  }
}

// The site a remote is on, as { kind, name, request, page }, or null when
// Graft can't tell. GitHub is github.com; GitLab is gitlab.com or a server
// with "gitlab" as one part of its name, like gitlab.example.com.
// `settings` are git's `graft.forge` settings (parseForgeSettings), for a
// server named something else.
export function forgeOf(remoteUrl, settings = []) {
  const page = webPage(remoteUrl);
  if (!page) return null;
  const host = new URL(page).hostname;
  const said = forgeSetting(settings, page);
  const kind = Object.hasOwn(FORGES, said ?? "")
    ? said
    : host === "github.com"
      ? "github"
      : host.split(/[.-]/).includes("gitlab")
        ? "gitlab"
        : null;
  return kind && { kind, name: FORGES[kind].name, request: FORGES[kind].request, page };
}

// What every site a repository's remotes are on calls a request to merge a
// branch: "merge request" if they're all on GitLab, "pull request" if all on
// GitHub, and "pull or merge request" when there are both
export function requestWord(forges) {
  const words = new Set(forges.filter(Boolean).map((forge) => forge.request));
  return words.size === 1 ? [...words][0] : words.size > 1 ? "pull or merge request" : "pull request";
}

// The page for opening a pull or merge request from a branch
export function newRequestUrl(forge, branch) {
  return FORGES[forge.kind].newRequest(forge.page, branch);
}

// Where a reference in a message goes, like #12, !12 or group/project!12,
// as { url, title }; or null when it means nothing on this site.
//
// Another project is found from the top of the site, which is only certain
// on github.com and gitlab.com, or for a project in the same top group as
// this one: a server of your own might be under a path, like
// example.com/gitlab/.
export function referenceLink(forge, { sign, number, project }) {
  let page = forge.page;
  if (project) {
    const { origin, hostname, pathname } = new URL(forge.page);
    const sameGroup = pathname.split("/")[1] === project.split("/")[0];
    if (hostname !== "github.com" && hostname !== "gitlab.com" && !sameGroup) return null;
    page = `${origin}/${project}`;
  }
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
