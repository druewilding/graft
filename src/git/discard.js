// Which git commands throw away the changes to some files. From the unstaged
// list, a changed file goes back to what's staged (restore) and a new one is
// deleted (clean). From the staged list, everything goes back to the last
// commit in one restore, and a renamed file needs its old path too, so the
// old file comes back. Conflicted files are left alone: fixing them is a
// job for the merge.

export function discardPlan(files, staged) {
  const usable = files.filter((file) => file.status !== "U");
  if (staged) {
    const restore = [...new Set(usable.flatMap((file) => (file.origPath ? [file.path, file.origPath] : [file.path])))];
    return { restore, clean: [], count: usable.length };
  }
  return {
    restore: usable.filter((file) => file.status !== "?").map((file) => file.path),
    clean: usable.filter((file) => file.status === "?").map((file) => file.path),
    count: usable.length,
  };
}
