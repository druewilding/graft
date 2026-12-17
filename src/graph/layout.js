// Lays out the branch graph, one row per commit, in the order git log gave
// them (--topo-order, so children always come before their parents).
//
// Lanes are columns. Each lane is waiting for one commit: the parent of the
// commit above it. A commit takes the leftmost lane that was waiting for it,
// or a new one if nothing was (a branch tip), and the others end there. Its
// first parent carries on in the same lane, and any other parents (merges)
// get lanes of their own. Lanes never move sideways, so a line that passes a
// row is always straight down, and a lane that ends is left free for the
// next new branch.
//
// Each lane gets a colour when it starts, which it keeps until it ends. The
// first lane, usually the main branch's, has colour 0 (the theme's accent)
// to itself, and the rest go round the others.

export const LANE_COLORS = 8;

export function layoutGraph(commits) {
  const lanes = []; // the commit each lane is waiting for, or null
  const colors = [];
  let nextColor = 0;

  function startLane(hash) {
    let lane = lanes.indexOf(null);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = hash;
    colors[lane] = nextColor === 0 ? 0 : 1 + ((nextColor - 1) % (LANE_COLORS - 1));
    nextColor += 1;
    return lane;
  }

  const rows = commits.map((commit) => {
    const before = lanes.slice();
    const beforeColors = colors.slice();

    let column = lanes.indexOf(commit.hash);
    if (column === -1) column = startLane(commit.hash);
    const color = colors[column];

    // Every lane that was waiting for this commit comes into it, and all but
    // its own lane end here
    const incoming = [];
    before.forEach((hash, lane) => {
      if (hash !== commit.hash) return;
      incoming.push({ lane, color: beforeColors[lane] });
      if (lane !== column) lanes[lane] = null;
    });

    const passing = [];
    before.forEach((hash, lane) => {
      if (hash !== null && hash !== undefined && hash !== commit.hash)
        passing.push({ lane, color: beforeColors[lane] });
    });

    const outgoing = [];
    const [first, ...others] = commit.parents;
    if (first === undefined) {
      lanes[column] = null;
    } else {
      // Even if another lane is waiting for the same parent, this one carries
      // on, so a branch keeps its own lane down to where it started
      lanes[column] = first;
      outgoing.push({ lane: column, color });
    }
    for (const parent of others) {
      let lane = lanes.indexOf(parent);
      if (lane === -1) lane = startLane(parent);
      outgoing.push({ lane, color: colors[lane] });
    }

    while (lanes.length > 0 && lanes.at(-1) === null) {
      lanes.pop();
      colors.pop();
    }

    // How many lanes this row's lines reach across, so its message can start
    // right after them rather than after the widest row's
    const width = 1 + Math.max(column, ...[...incoming, ...passing, ...outgoing].map((line) => line.lane));
    return { column, color, incoming, passing, outgoing, width };
  });

  return { rows, lanes: Math.max(0, ...rows.map((row) => row.width)) };
}
