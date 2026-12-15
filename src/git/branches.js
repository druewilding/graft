// Reads the Rust `branches` command: one full ref name a line, local branches
// (refs/heads/…) and remote ones (refs/remotes/<remote>/…). A remote's HEAD,
// which only says which of its branches is the main one, is left out.

export function parseBranches(output, remoteNames) {
  const local = [];
  const remote = Object.fromEntries(remoteNames.map((name) => [name, []]));
  for (const line of output.split("\n")) {
    if (line.startsWith("refs/heads/")) {
      local.push(line.slice("refs/heads/".length));
    } else if (line.startsWith("refs/remotes/")) {
      const rest = line.slice("refs/remotes/".length);
      // Remote names can have slashes in them too, so match the longest one
      const name = remoteNames.filter((r) => rest.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
      const branch = name && rest.slice(name.length + 1);
      if (branch && branch !== "HEAD") remote[name].push(branch);
    }
  }
  return { local, remote };
}
