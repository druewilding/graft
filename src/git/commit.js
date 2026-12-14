// Reads the Rust `commit_info` and `commit_files` commands' output

const FIELDS = [
  "hash",
  "parents",
  "author",
  "email",
  "authorTime",
  "committer",
  "committerEmail",
  "commitTime",
  "message",
];

export function parseCommitInfo(output) {
  const values = output.split("\x1f");
  // The message is last, so it keeps anything it says
  const info = Object.fromEntries(
    FIELDS.map((field, i) => [field, i === FIELDS.length - 1 ? values.slice(i).join("\x1f") : values[i]])
  );
  return {
    ...info,
    parents: info.parents === "" ? [] : info.parents.split(" "),
    authorDate: new Date(Number(info.authorTime) * 1000),
    commitDate: new Date(Number(info.commitTime) * 1000),
    message: info.message.replace(/\n+$/, ""),
  };
}

// `--name-status -z`: a status, then the path, all separated by NUL. Renames
// and copies (R100, C75) have the old path before the new one.
export function parseNameStatus(output) {
  const parts = output.split("\0");
  const files = [];
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i];
    if (code === "") continue;
    const status = code[0];
    if (status === "R" || status === "C") {
      files.push({ status, oldPath: parts[i + 1], path: parts[i + 2] });
      i += 2;
    } else {
      files.push({ status, path: parts[i + 1] });
      i += 1;
    }
  }
  return files;
}
