// Makes made-up repositories to take screenshots of: "lantern", a little static
// site generator with a few people working on it, "garden-notes", so there's
// a second tab, and "orchard", with a year and a half of history for the rings
// view. All are SHA-256 repositories, of course.
//
//   node scripts/sample-repo.js <folder>
//
// Everything here is invented: the people, the project and the history. The
// messages are written the way people often write them: conventional commits,
// a few :emoji: shortcodes, and Markdown in the longer ones.

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const people = {
  ines: ["Ines Okafor", "ines@lantern.example"],
  tomas: ["Tomás Lind", "tomas@lantern.example"],
  mira: ["Mira Halvorsen", "mira@lantern.example"],
  sam: ["Sam Reyes", "sam@lantern.example"],
};

// Commits are a few hours apart (5h 40m at most), starting far enough back that
// the newest is a few hours old, so the history shows "Today", "Yesterday" and
// days of the week
const HOUR = 3600 * 1000;
let clock = Math.floor(Date.now() / HOUR) * HOUR - 110 * HOUR;

export function makeSampleRepos(folder) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const lantern = makeLantern(folder);
  const garden = makeGarden(folder);
  const orchard = makeOrchard(folder);
  return { lantern, garden, orchard };
}

function makeRepo(path) {
  mkdirSync(path, { recursive: true });
  const git = (...args) => execFileSync("git", ["-C", path, ...args], { encoding: "utf8", env: gitEnv() });
  git("init", "--quiet", "--object-format=sha256", "--initial-branch=main");
  git("config", "commit.gpgsign", "false");
  git("config", "tag.gpgsign", "false");
  const write = (file, text) => {
    mkdirSync(dirname(join(path, file)), { recursive: true });
    writeFileSync(join(path, file), text);
  };
  const commit = (who, message, hours = 5) => {
    clock += hours * 3600 * 1000 + Math.round(Math.random() * 40) * 60 * 1000;
    const [name, email] = people[who];
    const date = new Date(clock).toISOString();
    execFileSync("git", ["-C", path, "add", "--all"]);
    execFileSync("git", ["-C", path, "commit", "--quiet", "--allow-empty", "--message", message], {
      env: {
        ...gitEnv(),
        GIT_AUTHOR_NAME: name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: name,
        GIT_COMMITTER_EMAIL: email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    });
  };
  const merge = (who, branch, message) => {
    clock += 3 * 3600 * 1000;
    const [name, email] = people[who];
    const date = new Date(clock).toISOString();
    execFileSync("git", ["-C", path, "merge", "--quiet", "--no-ff", "--message", message, branch], {
      env: {
        ...gitEnv(),
        GIT_AUTHOR_NAME: name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: name,
        GIT_COMMITTER_EMAIL: email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    });
  };
  return { path, git, write, commit, merge };
}

// The person's own git settings stay out of it
function gitEnv() {
  return { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
}

function logo(colour, ring) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
  <rect width="240" height="240" rx="48" fill="${ring}"/>
  <path d="M120 44c-30 0-50 20-50 46v52c0 26 20 46 50 46s50-20 50-46V90c0-26-20-46-50-46z" fill="${colour}"/>
  <rect x="96" y="26" width="48" height="22" rx="8" fill="${colour}"/>
  <rect x="92" y="188" width="56" height="20" rx="8" fill="${colour}"/>
  <circle cx="120" cy="116" r="24" fill="#fff8e1"/>
</svg>
`;
}

function makeLantern(folder) {
  const remote = join(folder, "lantern-origin.git");
  execFileSync("git", ["init", "--quiet", "--bare", "--object-format=sha256", remote]);
  const repo = makeRepo(join(folder, "lantern"));
  const { git, write, commit, merge } = repo;
  git("remote", "add", "origin", remote);

  write("README.md", "# Lantern\n\nA little static site generator: Markdown in, HTML out.\n");
  write("package.json", '{\n  "name": "lantern",\n  "version": "0.1.0",\n  "type": "module"\n}\n');
  commit("ines", "chore: Start Lantern :tada:");
  write(
    "src/build.js",
    'import { readdir } from "node:fs/promises";\n\nexport async function build(folder) {\n  const pages = await readdir(folder);\n  return pages.filter((page) => page.endsWith(".md"));\n}\n'
  );
  commit("ines", "feat: Find the pages to build");
  write(
    "src/markdown.js",
    'export function markdown(text) {\n  return text\n    .split(/\\n{2,}/)\n    .map((block) => `<p>${block}</p>`)\n    .join("\\n");\n}\n'
  );
  commit("tomas", "feat(markdown): Turn Markdown paragraphs into HTML");
  write("assets/logo.svg", logo("#e0a030", "#24324a"));
  commit("mira", "feat: Add a logo");
  git("tag", "v0.1.0");

  git("switch", "--quiet", "--create", "templates");
  write("templates/page.html", "<!doctype html>\n<title>{{title}}</title>\n<main>{{content}}</main>\n");
  commit("sam", "feat(templates): Add a page template");
  write(
    "src/template.js",
    'export function fill(template, values) {\n  return template.replace(/{{(\\w+)}}/g, (_, key) => values[key] ?? "");\n}\n'
  );
  commit(
    "sam",
    "feat(templates): Fill templates with each page's title and content\n\nPlaceholders look like `{{title}}`. Any the page doesn't have are left empty."
  );
  git("switch", "--quiet", "main");
  write(
    "src/markdown.js",
    'export function markdown(text) {\n  return text\n    .split(/\\n{2,}/)\n    .map((block) => (block.startsWith("# ") ? `<h1>${block.slice(2)}</h1>` : `<p>${block}</p>`))\n    .join("\\n");\n}\n'
  );
  commit("tomas", "feat(markdown): Turn # lines into headings");
  git("switch", "--quiet", "templates");
  write(
    "templates/page.html",
    '<!doctype html>\n<html lang="en">\n<title>{{title}}</title>\n<main>{{content}}</main>\n</html>\n'
  );
  commit(
    "sam",
    "fix(templates): Say which language a page is in\n\nScreen readers use `lang` to choose a voice.\n\nCloses #4"
  );
  git("switch", "--quiet", "main");
  merge("ines", "templates", "Merge branch 'templates'");

  git("switch", "--quiet", "--create", "feeds");
  write(
    "src/feed.js",
    'export function feed(pages) {\n  return pages.map((page) => `<item><title>${page.title}</title></item>`).join("");\n}\n'
  );
  commit(
    "mira",
    [
      "feat(feed): Make an RSS feed of the latest pages :sparkles:",
      "",
      "Each page becomes an `<item>` with its title, so readers can follow",
      "along in their feed reader.",
      "",
      "- Newest pages first",
      "- **Drafts** are left out",
      "",
      "Closes #7",
    ].join("\n")
  );
  write("README.md", "# Lantern\n\nA little static site generator: Markdown in, HTML out, with an RSS feed.\n");
  commit("mira", "docs: Mention the feed in the README");
  git("switch", "--quiet", "main");
  write(
    "src/build.js",
    'import { readdir } from "node:fs/promises";\n\nexport async function build(folder) {\n  const pages = await readdir(folder);\n  return pages.filter((page) => page.endsWith(".md") && !page.startsWith("_"));\n}\n'
  );
  commit("tomas", "fix(build): Skip drafts, whose names start with _ :bug:");
  merge("ines", "feeds", "Merge branch 'feeds'");
  git("tag", "v0.2.0");
  git("branch", "--delete", "--quiet", "templates");
  git("branch", "--delete", "--quiet", "feeds");

  write("assets/logo.svg", logo("#f2b35a", "#2f6b45"));
  commit("mira", "style: Refresh the logo: a warmer flame on green :art:");
  write("package.json", '{\n  "name": "lantern",\n  "version": "0.3.0",\n  "type": "module"\n}\n');
  commit(
    "ines",
    [
      "chore(main): Release 0.3.0 (#12)",
      "",
      ":robot: I have created a release *beep* *boop*",
      "",
      "---",
      "",
      "## 0.3.0",
      "",
      "### Features",
      "",
      "* **feed:** Make an RSS feed of the latest pages (#9)",
      "* **templates:** Fill templates with each page's title and content (#5)",
      "",
      "### Bug Fixes",
      "",
      "* **build:** Skip drafts, whose names start with _ (#10)",
    ].join("\n")
  );
  git("tag", "v0.3.0");
  git("push", "--quiet", "origin", "main", "--tags");
  git("branch", "--quiet", "--set-upstream-to=origin/main");

  git("switch", "--quiet", "--create", "dark-theme");
  write(
    "templates/page.html",
    '<!doctype html>\n<html lang="en">\n<meta name="color-scheme" content="light dark">\n<title>{{title}}</title>\n<main>{{content}}</main>\n</html>\n'
  );
  commit("sam", "feat(theme): Follow the reader's light or dark setting");
  git("push", "--quiet", "--set-upstream", "origin", "dark-theme");
  write("templates/theme.css", ":root {\n  color-scheme: light dark;\n  --page: light-dark(#fffdf7, #14181f);\n}\n");
  commit("sam", "feat(theme): Add colours for both themes");
  git("switch", "--quiet", "main");

  write(
    "src/build.js",
    'import { readdir } from "node:fs/promises";\n\nexport async function build(folder) {\n  const pages = await readdir(folder);\n  return pages.filter((page) => page.endsWith(".md") && !page.startsWith("_"));\n}\n\nexport function slug(name) {\n  return name.replace(/\\.md$/, "").toLowerCase().replace(/\\s+/g, "-");\n}\n'
  );
  commit("ines", "feat: Give each page a tidy address (#11)");
  write(
    "src/markdown.js",
    'export function markdown(text) {\n  return text\n    .split(/\\n{2,}/)\n    .map((block) => (block.startsWith("# ") ? `<h1>${block.slice(2)}</h1>` : `<p>${block}</p>`))\n    .join("\\n");\n}\n\nexport function excerpt(text) {\n  return text.split(/\\n{2,}/).find((block) => !block.startsWith("#")) ?? "";\n}\n'
  );
  commit("tomas", "feat(feed): Take an excerpt from each page for the feed");

  // Work in progress, for the changes view
  write(
    "src/feed.js",
    'export function feed(pages) {\n  return pages\n    .map((page) => `<item><title>${page.title}</title><description>${page.excerpt}</description></item>`)\n    .join("");\n}\n'
  );
  write(
    "README.md",
    "# Lantern\n\nA little static site generator: Markdown in, HTML out, with an RSS feed.\n\n## Feeds\n\nEach page's first paragraph becomes its excerpt in the feed.\n"
  );
  git("add", "README.md");
  write("docs/feeds.md", "# Feeds\n\nLantern writes `feed.xml` next to your pages.\n");
  write(
    "src/build.js",
    'import { readdir } from "node:fs/promises";\n\nexport async function build(folder) {\n  const pages = await readdir(folder);\n  return pages.filter((page) => page.endsWith(".md") && !page.startsWith("_"));\n}\n\nexport function slug(name) {\n  return name\n    .replace(/\\.md$/, "")\n    .toLowerCase()\n    .replace(/[^a-z0-9]+/g, "-");\n}\n'
  );
  return repo.path;
}

function makeGarden(folder) {
  const repo = makeRepo(join(folder, "garden-notes"));
  repo.write("README.md", "# Garden notes\n\nWhat grew, and what didn't.\n");
  repo.commit("mira", "Start the garden notes");
  repo.write("2026/spring.md", "# Spring\n\nThe apple graft took.\n");
  repo.commit("mira", "Spring: the apple graft took");
  repo.write("plan.svg", gardenPlan(false));
  repo.commit("mira", "Draw a plan of the garden");
  // A few small changes, for the website's pictures of the ways to compare
  // them: hard to spot side by side, easy with Diff
  repo.write("plan.svg", gardenPlan(true));
  repo.commit("mira", "Summer: apples on the graft, another tomato, and a slug got a lettuce");
  return repo.path;
}

// The garden from above, in spring, or in summer with a few things changed.
// The website has both too, for its swipe and onion skin (scripts/screenshots.js).
export function gardenPlan(summer) {
  const lettuces = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 6; i++) {
      // The slug's
      if (summer && row === 1 && i === 3) continue;
      lettuces.push(`<circle cx="${172 + i * 22}" cy="${44 + row * 20}" r="8" fill="#b5dd7a"/>`);
    }
  }
  const carrots = Array.from(
    { length: 9 },
    (_, i) =>
      `<path d="M${168 + i * 14} 120l-4-10M${168 + i * 14} 120l4-10M${168 + i * 14} 120v-12" stroke="#4f9a3c" stroke-width="2.5" stroke-linecap="round"/>`
  );
  const tomatoes = (summer ? [60, 110, 160, 210] : [60, 110, 160]).map(
    (x) =>
      `<circle cx="${x}" cy="220" r="15" fill="#3f8a3a"/><circle cx="${x - 5}" cy="216" r="3.5" fill="#e2483b"/><circle cx="${x + 5}" cy="226" r="3.5" fill="#e2483b"/>`
  );
  const apples = summer
    ? '<circle cx="46" cy="96" r="4.5" fill="#d8402f"/><circle cx="96" cy="62" r="4.5" fill="#d8402f"/><circle cx="84" cy="112" r="4.5" fill="#d8402f"/>'
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280">
  <rect width="400" height="280" fill="#86b862"/>
  <rect width="400" height="10" fill="#9a7650"/>
  <rect y="150" width="400" height="24" fill="#e6d8b8"/>
  <circle cx="70" cy="80" r="54" fill="#3e7b39"/>
  <circle cx="60" cy="70" r="32" fill="#4b8c43"/>
  ${apples}
  <rect x="150" y="28" width="150" height="52" rx="6" fill="#6b4a32"/>
  ${lettuces.join("\n  ")}
  <rect x="150" y="92" width="150" height="40" rx="6" fill="#6b4a32"/>
  ${carrots.join("\n  ")}
  <rect x="318" y="24" width="64" height="52" rx="3" fill="#a0603a"/>
  <path d="M318 50h64" stroke="#7d4a2c" stroke-width="3"/>
  <rect x="30" y="196" width="220" height="48" rx="6" fill="#6b4a32"/>
  ${tomatoes.join("\n  ")}
  <ellipse cx="322" cy="226" rx="50" ry="32" fill="#5aa7c7"/>
  <circle cx="306" cy="218" r="8" fill="#5d9e4a"/>
  <circle cx="336" cy="234" r="6" fill="#5d9e4a"/>
</svg>
`;
}

// Orchard: an app for keeping track of fruit trees, worked on for a year and
// a half, so its rings view has a ring for each month. It grows the way
// projects do: quickly at first, then steadily, with the views rewritten
// halfway through and a website added later. The code is only filler, one
// line at a time, since the rings only count who wrote each line.

const MONTHS = 18;

// The same "random" history every time, so the screenshot doesn't change
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What's done in the orchard, month by month: which files, how much is
// written, and how much of what's there is rewritten
const ORCHARD_WORK = [
  {
    from: 0,
    to: 2,
    files: ["src/trees.js", "src/harvest.js", "src/store.js", "src/views/list.js", "test/trees.js"],
    add: [30, 80],
    rewrite: 0.05,
  },
  {
    from: 1,
    to: 8,
    files: [
      "src/views/tree.js",
      "src/views/list.js",
      "src/views/calendar.js",
      "src/harvest.js",
      "test/harvest.js",
      "docs/guide.md",
    ],
    add: [10, 40],
    rewrite: 0.08,
  },
  {
    from: 3,
    to: 17,
    files: ["src/weather.js", "src/store.js", "test/store.js", "test/weather.js", "README.md"],
    add: [8, 30],
    rewrite: 0.1,
  },
  {
    from: 10,
    to: 17,
    files: ["site/index.html", "site/style.css", "site/page.js", "scripts/screenshots.js"],
    add: [15, 50],
    rewrite: 0.12,
  },
  {
    from: 13,
    to: 17,
    files: ["src/sync/share.js", "src/sync/merge.js", "test/sync.js", ".github/workflows/test.yml"],
    add: [15, 45],
    rewrite: 0.08,
  },
];

const ORCHARD_SUBJECTS = {
  src: [
    "feat: Keep a list of every tree, with its variety and where it stands",
    "feat(harvest): Record each picking, in kilos",
    "feat(store): Save the orchard on the device",
    "fix(harvest): Count windfalls separately",
    "feat: Note when each tree was planted and grafted :seedling:",
    "refactor(store): Keep each season in a file of its own",
    "feat(weather): Warn about a frost the night before blossom",
    "fix(weather): Use the orchard's own time zone",
    "perf(store): Load a season's pickings only when it's opened",
    "feat(harvest): Compare this year's harvest with last year's :apple:",
  ],
  views: [
    "feat(views): Show the trees as a list",
    "feat(views): Give each tree a page of its own",
    "feat(views): Add a calendar of pruning, spraying and picking",
    "fix(views): Keep the list where it was after editing a tree",
    "feat(views): Group the list by variety",
    "style(views): Lighter cards, with the variety's colour along the edge :art:",
    "feat(views): Search the trees by name or variety",
    "fix(views): Show the calendar's months in the phone's language",
    "feat(views): Mark the trees that need pruning this week",
  ],
  sync: [
    "feat(sync): Share an orchard with the rest of the family",
    "feat(sync): Merge pickings recorded on two phones",
    "fix(sync): Don't count a picking twice after going offline :bug:",
    "feat(sync): Show who recorded each picking",
    "perf(sync): Send only what's changed since the last sync",
    "feat(sync): Invite someone with a link",
    "fix(sync): Keep a tree's notes when two people edit them",
    "feat(sync): Say when the orchard was last shared",
  ],
  site: [
    "feat(site): Add a website with screenshots",
    "feat(site): Link the downloads for each system",
    "fix(site): Make the screenshots fit on a phone",
    "chore(scripts): Retake the screenshots for the new calendar",
    "feat(site): Add a page about grafting",
    "style(site): Blossom pink for the buttons :cherry_blossom:",
    "fix(site): Say which version the downloads are",
    "feat(site): Show the calendar in a screenshot",
  ],
  other: [
    "test: Cover a harvest spread over two years",
    "test(weather): Try a frost at midnight",
    "docs: Explain grafting in the guide",
    "docs: Add a FAQ about varieties",
    "ci: Run the tests on every pull request",
    "chore: Update the dependencies",
  ],
};

const ORCHARD_REWRITE =
  "refactor(views): Draw every view from the same parts\n\nThe list, the tree page and the calendar shared nothing, so each change had to be made three times.";

// Which subjects a file's commits take theirs from
function areaOf(path) {
  if (path.startsWith("src/views/")) return "views";
  if (path.startsWith("src/sync/")) return "sync";
  if (path.startsWith("src/")) return "src";
  if (path.startsWith("site/") || path.startsWith("scripts/")) return "site";
  return "other";
}

// Each area's subjects in turn
const usedSubjects = {};
function nextSubject(path) {
  const area = areaOf(path);
  const pool = ORCHARD_SUBJECTS[area];
  usedSubjects[area] = ((usedSubjects[area] ?? -1) + 1) % pool.length;
  return pool[usedSubjects[area]];
}

function makeOrchard(folder) {
  const repo = makeRepo(join(folder, "orchard"));
  const random = seeded(84);
  const between = (low, high) => low + Math.floor(random() * (high - low + 1));
  const files = new Map();
  let made = 0;
  const line = (path) => {
    made += 1;
    return path.endsWith(".md") ? `Note ${made} about the orchard.` : `const step${made} = grow(${made % 97});`;
  };
  const change = (path, add, rewrite) => {
    const lines = files.get(path) ?? [];
    for (let i = 0; i < lines.length; i++) if (random() < rewrite) lines[i] = line(path);
    for (let i = 0; i < add; i++) lines.splice(between(0, lines.length), 0, line(path));
    files.set(path, lines);
    repo.write(path, `${lines.join("\n")}\n`);
  };
  const who = Object.keys(people);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1), 1);
  const commitAt = (message, date) => {
    const [name, email] = people[who[between(0, who.length - 1)]];
    const at = date.toISOString();
    repo.git("add", "--all");
    execFileSync("git", ["-C", repo.path, "commit", "--quiet", "--message", message], {
      env: {
        ...gitEnv(),
        GIT_AUTHOR_NAME: name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: name,
        GIT_COMMITTER_EMAIL: email,
        GIT_AUTHOR_DATE: at,
        GIT_COMMITTER_DATE: at,
      },
    });
  };
  for (let month = 0; month < MONTHS; month++) {
    const start = new Date(first.getFullYear(), first.getMonth() + month, 1).getTime();
    // This month's commits, the newest at least a few days old
    const end =
      month === MONTHS - 1
        ? now.getTime() - 3 * 24 * HOUR
        : new Date(first.getFullYear(), first.getMonth() + month + 1, 1).getTime();
    const work = ORCHARD_WORK.filter((w) => month >= w.from && month <= w.to);
    const count = month < 3 ? 9 : between(4, 7);
    const times = Array.from({ length: count }, () => start + random() * (end - start)).sort((a, b) => a - b);
    for (const time of times) {
      if (month === 9 && time === times[0]) {
        // Halfway through, the views are rewritten
        for (const path of [...files.keys()].filter((p) => p.startsWith("src/views/")))
          change(path, between(10, 30), 0.75);
        commitAt(ORCHARD_REWRITE, new Date(time));
        continue;
      }
      const w = work[between(0, work.length - 1)];
      const path = w.files[between(0, w.files.length - 1)];
      change(path, between(...w.add), w.rewrite);
      commitAt(nextSubject(path), new Date(time));
    }
  }
  return repo.path;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Say where to make them: node scripts/sample-repo.js <folder>");
  console.log(makeSampleRepos(folder));
}
