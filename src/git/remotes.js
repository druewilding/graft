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

// A remote's page on GitHub, like "https://github.com/me/repo", or null for
// a remote that isn't on GitHub
export function githubRepo(remoteUrl) {
  const match = remoteUrl.match(
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/(.+?)(?:\.git)?\/?$/
  );
  if (!match) return null;
  const [, owner, repo] = match;
  return `https://github.com/${owner}/${repo}`;
}

// The page on GitHub for opening a pull request from a branch, or null for a
// remote that isn't on GitHub
export function pullRequestUrl(remoteUrl, branch) {
  const repo = githubRepo(remoteUrl);
  return repo && `${repo}/pull/new/${branch.split("/").map(encodeURIComponent).join("/")}`;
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
