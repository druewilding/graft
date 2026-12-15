// Makes made-up repositories to take screenshots of: "lantern", a little static
// site generator with a few people working on it, and "garden-notes", so there's
// a second tab. Both are SHA-256 repositories, of course.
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
  return { lantern, garden };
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
  return repo.path;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Say where to make them: node scripts/sample-repo.js <folder>");
  console.log(makeSampleRepos(folder));
}
