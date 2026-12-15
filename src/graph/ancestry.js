// Whether one commit is in another's history, from the commits the history
// has loaded (each with its parents), without asking git

export function isAncestor(commits, ancestor, of) {
  const parents = new Map(commits.map((commit) => [commit.hash, commit.parents]));
  const seen = new Set();
  const waiting = [of];
  while (waiting.length > 0) {
    const hash = waiting.pop();
    if (hash === ancestor) return true;
    if (seen.has(hash)) continue;
    seen.add(hash);
    waiting.push(...(parents.get(hash) ?? []));
  }
  return false;
}
