// The rings view: the repository drawn as a cut through a tree trunk. Each
// wedge is a folder, sized by its lines today, and each ring a stretch of
// time, from the first commit at the centre to the latest at the bark. How
// much of a wedge each ring takes is how many of the folder's lines today were
// written then, as `git blame` says.
//
// This works out the wedges and rings from what src/git/blame.js reads, so it
// can be tested. src/views/rings.js draws them.

// Folders as wedges. It starts with the top-level folders, plus a wedge for
// the files at the top. A folder with more than SPLIT of the lines is split
// into its own folders, while that makes no more than MOST wedges, so a
// repository that's mostly src/ still shows something. Wedges too thin to
// name, with less than TINY of the lines, go together, as do the smallest
// past MOST.
const SPLIT = 0.3;
const MOST = 12;
const TINY = 0.02;

// The files under prefix (like "src/"), by their next folder, and the ones
// right in it
function groupUnder(files, prefix) {
  const groups = new Map();
  for (const file of files) {
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf("/");
    const key = slash === -1 ? `${prefix}*` : prefix + rest.slice(0, slash + 1);
    if (!groups.has(key)) groups.set(key, { key, folder: slash !== -1, prefix, files: [] });
    groups.get(key).files.push(file);
  }
  return [...groups.values()];
}

const linesIn = (group) => group.files.reduce((sum, file) => sum + file.lines, 0);

function labelFor(group) {
  if (group.folder) return group.key.slice(0, -1);
  return group.prefix === "" ? "Top level" : `Rest of ${group.prefix.slice(0, -1)}`;
}

// files: [{ path, lines }]. Returns [{ key, label, lines, paths }], in path
// order, with the top level and "Everything else" last.
export function wedgesFor(files) {
  let groups = groupUnder(files, "");
  const total = files.reduce((sum, file) => sum + file.lines, 0);
  for (;;) {
    const big = groups
      .filter((group) => group.folder && linesIn(group) > total * SPLIT)
      .map((group) => ({ group, parts: groupUnder(group.files, group.key) }))
      .filter(({ parts }) => parts.length > 1 && groups.length - 1 + parts.length <= MOST)
      .sort((a, b) => linesIn(b.group) - linesIn(a.group))[0];
    if (!big) break;
    groups = groups.flatMap((group) => (group === big.group ? big.parts : [group]));
  }
  let wedges = groups.map((group) => ({
    key: group.key,
    label: labelFor(group),
    lines: linesIn(group),
    paths: group.files.map((file) => file.path),
  }));
  const bySize = [...wedges].sort((a, b) => b.lines - a.lines);
  const kept = Math.min(MOST - 1, bySize.filter((wedge) => wedge.lines >= total * TINY).length);
  // One thin wedge alone may as well keep its name
  if (bySize.length - kept > 1) {
    const rest = bySize.slice(kept);
    wedges = [
      ...bySize.slice(0, kept),
      {
        key: "…",
        label: "Everything else",
        lines: rest.reduce((sum, wedge) => sum + wedge.lines, 0),
        paths: rest.flatMap((wedge) => wedge.paths),
      },
    ];
  }
  const order = (wedge) => (wedge.key === "…" ? 2 : wedge.key === "*" ? 1 : 0);
  return wedges.sort((a, b) => order(a) - order(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// How long a ring is: the shortest of these that makes no more than
// MAX_RINGS, so a week-old repository has rings of six hours and an old one
// rings of a year. Each starts where the calendar does: midnight, Monday, the
// first of the month. Past MAX_RINGS years, a ring is several years, starting
// with a year they divide, like 2000 to 2004.
const MAX_RINGS = 24;
const UNITS = [
  {
    name: "six hours",
    start: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() - (d.getHours() % 6)),
    next: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 6),
  },
  {
    name: "day",
    start: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()),
    next: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1),
  },
  {
    name: "week",
    start: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)),
    next: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7),
  },
  {
    name: "month",
    start: (d) => new Date(d.getFullYear(), d.getMonth()),
    next: (d) => new Date(d.getFullYear(), d.getMonth() + 1),
  },
  {
    name: "quarter",
    start: (d) => new Date(d.getFullYear(), d.getMonth() - (d.getMonth() % 3)),
    next: (d) => new Date(d.getFullYear(), d.getMonth() + 3),
  },
  {
    name: "year",
    start: (d) => new Date(d.getFullYear(), 0),
    next: (d) => new Date(d.getFullYear() + 1, 0),
  },
];

function ringsOf(unit, first, last) {
  const rings = [];
  for (let start = unit.start(new Date(first)); start <= last; start = unit.next(start)) {
    rings.push({ start: start.getTime(), end: unit.next(start).getTime() });
  }
  return rings;
}

// The rings from the first time to the last (in milliseconds), and what
// each one is
export function ringsFor(first, last) {
  for (const unit of UNITS) {
    const rings = ringsOf(unit, first, last);
    if (rings.length <= MAX_RINGS) return { unit: unit.name, years: 1, rings };
  }
  const span = new Date(last).getFullYear() - new Date(first).getFullYear() + 1;
  for (let years = Math.ceil(span / MAX_RINGS); ; years++) {
    const rings = ringsOf(
      {
        start: (d) => new Date(d.getFullYear() - (((d.getFullYear() % years) + years) % years), 0),
        next: (d) => new Date(d.getFullYear() + years, 0),
      },
      first,
      last
    );
    if (rings.length <= MAX_RINGS) return { unit: "years", years, rings };
  }
}

// Which ring a time falls in
export function ringAt(rings, time) {
  let low = 0;
  let high = rings.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (rings[mid].start <= time) low = mid;
    else high = mid - 1;
  }
  return low;
}

// Everything the view draws, from the wedges and the files read so far
// (blames: a Map of path to parseBlame's result). Each wedge gets, for each
// ring, the lines still there from then, and the commits that wrote them.
export function trunk(wedges, blames) {
  const commits = {};
  let first = Infinity;
  let last = -Infinity;
  for (const blame of blames.values()) {
    for (const [hash, about] of Object.entries(blame.commits)) {
      commits[hash] = about;
      first = Math.min(first, about.time);
      last = Math.max(last, about.time);
    }
  }
  if (first === Infinity) return { unit: null, years: 1, rings: [], wedges: [], commits, read: 0 };
  const { unit, years, rings } = ringsFor(first, last);
  let read = 0;
  const shaped = wedges.map((wedge) => {
    const counts = rings.map(() => 0);
    const wrote = rings.map(() => ({}));
    for (const path of wedge.paths) {
      const blame = blames.get(path);
      if (!blame) continue;
      read += 1;
      for (const [hash, lines] of Object.entries(blame.lines)) {
        const ring = ringAt(rings, commits[hash].time);
        counts[ring] += lines;
        wrote[ring][hash] = (wrote[ring][hash] ?? 0) + lines;
      }
    }
    return { ...wedge, counts, wrote };
  });
  return { unit, years, rings, wedges: shaped, commits, read };
}

// How far out each ring's edge is in a wedge, from 0 to 1. A ring's area,
// not its width, matches its lines, as a tree's would. A wedge with nothing
// read yet takes the shape of the whole trunk.
export function ringEdges(counts, whole = null) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total === 0) return whole ?? counts.map((_, i) => Math.sqrt((i + 1) / counts.length));
  let sum = 0;
  return counts.map((n) => Math.sqrt((sum += n) / total));
}
