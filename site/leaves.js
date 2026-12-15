// A little sprig of leaves either side of each section's heading: a curved
// stem with a few of the leaves from Graft's icon. Every sprig grows its own
// way, with its own curve, leaves and timing, like real ones (see "Leaves" in
// style.css, and site.js, which grows them as each heading comes into view).
//
// The randomness comes from the heading, so a sprig is the same on every build.

// The leaf on Graft's icon, growing from its stalk at 0,0 and pointing up and
// to the right, at about -34°
const LEAF = "M0 0 C4 -13 16 -21 30 -20 C28 -7 16 2 0 0 Z";
const LEAF_ANGLE = -34;

// A small random number generator (mulberry32), seeded from text
function randomFrom(text) {
  let seed = [...text].reduce((hash, c) => Math.imul(hash ^ c.charCodeAt(0), 2654435761) >>> 0, 2166136261);
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A point on a cubic Bézier curve, and which way the curve is heading there
function along([p0, p1, p2, p3], t) {
  const u = 1 - t;
  const at = (a, b, c, d) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  const slope = (a, b, c, d) => 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
  const x = at(p0[0], p1[0], p2[0], p3[0]);
  const y = at(p0[1], p1[1], p2[1], p3[1]);
  const angle = (Math.atan2(slope(p0[1], p1[1], p2[1], p3[1]), slope(p0[0], p1[0], p2[0], p3[0])) * 180) / Math.PI;
  return { x, y, angle };
}

const round = (n) => Math.round(n * 100) / 100;

// The left sprig, in a 64 × 32 box: the stem starts by the heading, on the
// right, and grows outwards. The right one is mirrored, but grows its own way.
export function sprig(side, seed) {
  const random = randomFrom(`${seed} ${side}`);
  const between = (low, high) => low + random() * (high - low);

  const stem = [
    [62, between(16, 20)],
    [between(44, 50), between(18, 24)],
    [between(24, 32), between(5, 11)],
    [between(4, 9), between(10, 16)],
  ];
  const [start, ...curve] = stem.map((point) => point.map(round).join(" "));
  const d = `M${start} C${curve.join(" ")}`;

  // A few leaves along the way, on alternate sides, and one at the tip
  const count = random() < 0.5 ? 2 : 3;
  const first = random() < 0.5 ? -1 : 1;
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1) + between(-0.06, 0.06);
    const { x, y, angle } = along(stem, t);
    const lean = i % 2 === 0 ? first : -first;
    leaves.push({ x, y, t, turn: angle + lean * between(35, 60), size: between(0.52, 0.7) });
  }
  const tip = along(stem, 1);
  leaves.push({ x: tip.x, y: tip.y, t: 1, turn: tip.angle + between(-12, 12), size: between(0.7, 0.85) });

  const stemDelay = between(0.1, 0.4);
  const stemTime = between(1.1, 1.6);
  const paths = leaves.map(({ x, y, t, turn, size }) => {
    // Each leaf opens soon after the stem has grown past it
    const delay = stemDelay + stemTime * t * 0.8 + between(0, 0.2);
    const style = `--delay: ${round(delay)}s; --time: ${round(between(0.8, 1.2))}s`;
    return `<g transform="translate(${round(x)} ${round(y)}) rotate(${round(turn - LEAF_ANGLE)}) scale(${round(size)})"><path class="site-sprig__leaf" d="${LEAF}" style="${style}"/></g>`;
  });

  const stemStyle = `--delay: ${round(stemDelay)}s; --time: ${round(stemTime)}s`;
  return `<svg class="site-sprig site-sprig--${side}" viewBox="0 0 64 32" aria-hidden="true" focusable="false"><path class="site-sprig__stem" d="${d}" pathLength="1" style="${stemStyle}"/>${paths.join("")}</svg>`;
}
