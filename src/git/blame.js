// Reads what the Rust `text_files`, `tree` and `blame` commands print
// (src-tauri/src/lib.rs), for the rings view (src/rings.js). Keep the two in
// step.

// Lock files are written by tools, not people, and would swamp the folders
// they're in
const GENERATED = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "Cargo.lock",
  "Gemfile.lock",
  "composer.lock",
  "poetry.lock",
  "Pipfile.lock",
  "uv.lock",
  "go.sum",
  "flake.lock",
  "mix.lock",
  "pubspec.lock",
  "Podfile.lock",
  "packages.lock.json",
]);

export const isGenerated = (path) => GENERATED.has(path.slice(path.lastIndexOf("/") + 1));

// `git grep -z -I -c '' HEAD`: each text file in the last commit and its
// lines, as "HEAD:<path>\0<lines>\n". A path can hold a newline, so this goes
// by the NUL and the count after it.
export function parseTextFiles(output) {
  const files = [];
  for (const [, path, lines] of output.matchAll(/HEAD:([^\0]*)\0(\d+)\n/g)) {
    if (Number(lines) > 0 && !isGenerated(path)) files.push({ path, lines: Number(lines) });
  }
  return files;
}

// `git ls-tree -r -z HEAD`: "<mode> <type> <id>\t<path>" for each file, NUL
// after each. Gives each file's blob, so a file that hasn't changed since it
// was last read isn't read again.
export function parseTree(output) {
  const blobs = new Map();
  for (const record of output.split("\0")) {
    const tab = record.indexOf("\t");
    if (tab === -1) continue;
    const [, type, id] = record.slice(0, tab).split(" ");
    if (type === "blob") blobs.set(record.slice(tab + 1), id);
  }
  return blobs;
}

// `git blame --incremental HEAD -- <path>`: for each run of lines, a line of
// "<commit> <line then> <line now> <how many>", and the first time a commit
// comes up, lines about it, of which this keeps who wrote it, when, and its
// subject. Returns how many lines each commit wrote, and about each commit.
export function parseBlame(output) {
  const lines = {};
  const commits = {};
  let hash = null;
  for (const line of output.split("\n")) {
    const run = /^([0-9a-f]{40,64}) \d+ \d+ (\d+)$/.exec(line);
    if (run) {
      hash = run[1];
      lines[hash] = (lines[hash] ?? 0) + Number(run[2]);
      commits[hash] ??= { author: "", time: 0, summary: "" };
    } else if (hash && line.startsWith("author ")) {
      commits[hash].author = line.slice("author ".length);
    } else if (hash && line.startsWith("author-time ")) {
      commits[hash].time = Number(line.slice("author-time ".length)) * 1000;
    } else if (hash && line.startsWith("summary ")) {
      commits[hash].summary = line.slice("summary ".length);
    }
  }
  return { lines, commits };
}
