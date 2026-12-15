// Reads `git status --porcelain=v2 --branch -z` (the Rust `status` command).
// Records are separated by NUL. A renamed file's record is followed by a
// record of its own with the old path.

import { parseNameStatus } from "./commit.js";

export const STATUS_NAMES = {
  M: "Modified",
  T: "Type changed",
  A: "Added",
  D: "Deleted",
  R: "Renamed",
  C: "Copied",
  U: "Conflicted",
  "?": "New",
};

export function parseStatus(output) {
  const records = output.split("\0");
  const branch = { head: null, oid: null, upstream: null, ahead: 0, behind: 0 };
  const staged = [];
  const unstaged = [];
  const conflicted = [];

  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (record === "") continue;

    if (record.startsWith("# ")) {
      const [key, ...value] = record.slice(2).split(" ");
      if (key === "branch.head") branch.head = value[0] === "(detached)" ? null : value.join(" ");
      if (key === "branch.oid") branch.oid = value[0] === "(initial)" ? null : value[0];
      if (key === "branch.upstream") branch.upstream = value.join(" ");
      if (key === "branch.ab") {
        branch.ahead = Number(value[0]);
        branch.behind = -Number(value[1]);
      }
      continue;
    }

    const kind = record[0];
    if (kind === "?") {
      unstaged.push({ path: record.slice(2), status: "?" });
    } else if (kind === "1" || kind === "2") {
      // 1 XY sub mH mI mW hH hI path, and 2 has a rename score before the path
      const fields = kind === "1" ? 8 : 9;
      const parts = record.split(" ");
      const xy = parts[1];
      const path = parts.slice(fields).join(" ");
      const origPath = kind === "2" ? records[++i] : undefined;
      if (xy[0] !== ".") staged.push({ path, status: xy[0], ...(origPath && { origPath }) });
      if (xy[1] !== ".") unstaged.push({ path, status: xy[1] });
    } else if (kind === "u") {
      // u XY sub m1 m2 m3 mW h1 h2 h3 path
      conflicted.push({ path: record.split(" ").slice(10).join(" "), status: "U" });
    }
  }

  // Git lists new files after all the changed ones, so a new file would sink
  // to the bottom, far from its neighbours. In path order, it's where it
  // belongs in the tree.
  unstaged.sort((a, b) => byPath(a.path, b.path));

  return { branch, staged, unstaged, conflicted };
}

// The order git lists paths in: by their bytes, so "Z" comes before "a", as
// in git's other lists
const byPath = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The Rust `amend_staged` command's `--name-status -z`, read into the same
// shape as the staged files above
export function parseAmendStaged(output) {
  return parseNameStatus(output).map(({ status, path, oldPath }) => ({
    path,
    status,
    ...(oldPath && { origPath: oldPath }),
  }));
}

// Whether the last commit is on the branch's upstream already, so changing it
// means a force push
export function isPushed(branch) {
  return Boolean(branch?.oid && branch.upstream && branch.ahead === 0);
}
