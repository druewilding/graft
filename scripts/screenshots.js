// Takes the website's screenshots of Graft, from made-up repositories
// (scripts/sample-repo.js), into site/public/screenshots.
//
//   npm run screenshots
//
// It runs Graft's real page in Chromium, with Tauri's bridge replaced by one
// that runs the same git commands as src-tauri/src/lib.rs, here in Node. Only
// the commands the screenshots need are here; keep their arguments in step
// with lib.rs.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import { createServer } from "vite";

import { gardenPlan, makeSampleRepos } from "./sample-repo.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "site/public/screenshots");

function git(repo, args, { ok = [], bytes = false } = {}) {
  try {
    return execFileSync("git", ["-C", repo, "--literal-pathspecs", ...args], {
      encoding: bytes ? "buffer" : "utf8",
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
      stdio: ["ignore", "pipe", "pipe"],
      // As lib.rs takes all git prints: a long log is far more than Node's 1 MB
      maxBuffer: Infinity,
    });
  } catch (error) {
    if (ok.includes(error.status)) return bytes ? error.stdout : error.stdout.toString();
    throw new Error(String(error.stderr).trim());
  }
}

const LOG_FORMAT = "--format=%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ae%x1f%at%x1f%s";
const INFO_FORMAT = "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ce%x1f%ct%x1f%B";

// As PATCHABLE in lib.rs
const PATCHABLE = [
  "-c",
  "diff.suppressBlankEmpty=false",
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

// The Rust commands, by name
const commands = {
  open_repo({ path }) {
    const [root, objectFormat] = git(path, ["rev-parse", "--show-toplevel", "--show-object-format"]).trim().split("\n");
    return { root, objectFormat };
  },
  log({ repo }) {
    const remotes = git(repo, ["remote"]).split("\n").filter(Boolean);
    return git(repo, [
      "log",
      "--exclude=refs/graft/*",
      "--all",
      ...remotes.flatMap((name) => [`--glob=refs/graft/tags/${name}/*`, `--decorate-refs=refs/graft/tags/${name}/`]),
      "--decorate-refs=HEAD",
      "--decorate-refs=refs/heads/",
      "--decorate-refs=refs/remotes/",
      "--decorate-refs=refs/tags/",
      "--decorate-refs=refs/stash",
      "--topo-order",
      "--decorate=full",
      "--max-count=50000",
      "-z",
      LOG_FORMAT,
    ]);
  },
  status: ({ repo }) => git(repo, ["status", "--porcelain=v2", "--branch", "--untracked-files=all", "-z"]),
  // origin is really a folder, so the fetch works, but Graft is told it's on
  // GitHub, so #12 in a message is a link as it would be. The screenshots
  // are only looked at, so the address is never visited.
  remotes: ({ repo }) =>
    git(repo, ["remote", "--verbose"]).replace(
      /\t\S+lantern-origin\.git /g,
      "\thttps://github.com/lantern-example/lantern.git "
    ),
  // No graft.forge settings: github.com is enough to go on
  forge_settings: () => "",
  fetch({ repo, remote }) {
    // Without noting the remotes' tags, which never move here
    git(repo, remote ? ["fetch", "--prune", remote] : ["fetch", "--all", "--prune"]);
    return null;
  },
  agreed_tags: () => "",
  keep_agreed_tags: () => null,
  tag_refs: ({ repo }) =>
    git(repo, ["for-each-ref", "--format=%(refname)%1f%(objectname)%1f%(*objectname)", "refs/tags", "refs/graft/tags"]),
  // The made-up repositories are never in the middle of a merge
  in_progress: () => null,
  diff({ repo, path, staged, untracked }) {
    if (untracked) return git(repo, [...PATCHABLE, "--no-index", "--", "/dev/null", path], { ok: [1] });
    return git(repo, [...PATCHABLE, ...(staged ? ["--cached"] : []), "--", path]);
  },
  text_files: ({ repo }) => git(repo, ["grep", "--no-color", "-z", "-I", "-c", "-e", "", "HEAD"], { ok: [1] }),
  tree: ({ repo }) => git(repo, ["ls-tree", "-r", "-z", "HEAD"]),
  blame: ({ repo, path }) => git(repo, ["blame", "--incremental", "HEAD", "--", path]),
  commit_info: ({ repo, commit }) => git(repo, ["show", "--no-patch", INFO_FORMAT, commit]),
  commit_files({ repo, commit, parent }) {
    const range = parent ? [parent, commit] : ["--root", "--no-commit-id", commit];
    return git(repo, ["diff-tree", "-r", "-z", "-M", "--name-status", ...range]);
  },
  commit_diff({ repo, commit, parent, path, oldPath }) {
    const paths = oldPath ? [oldPath, path] : [path];
    return git(repo, ["diff", "--no-color", "--no-ext-diff", "-M", parent, commit, "--", ...paths]);
  },
  file_bytes({ repo, source, path }) {
    if (source === "working") return readFileSync(join(repo, path));
    const spec = source === "index" ? `:${path}` : `${source}:${path}`;
    return git(repo, ["cat-file", "blob", spec], { bytes: true });
  },
};

async function answer(command, args) {
  const run = commands[command];
  // The menu bar and the like: the page carries on without them
  if (!run) return { error: `${command} isn't available in screenshots` };
  try {
    const value = run(args);
    return Buffer.isBuffer(value) ? { base64: value.toString("base64") } : { value };
  } catch (error) {
    return { error: error.message };
  }
}

function bridge({ tabs }) {
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    async invoke(command, args = {}) {
      const result = await window.graftAnswer(command, args);
      if (result.error !== undefined) throw result.error;
      if (result.base64 !== undefined) return Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0)).buffer;
      return result.value;
    },
  };
  localStorage.setItem("graft.tabs", JSON.stringify({ paths: tabs, active: 0 }));
  localStorage.setItem("graft.imageMode", "side-by-side");
  // Graft's own green, which matches the website's, whatever the default
  localStorage.setItem("graft.colours", "graft");
}

const repos = makeSampleRepos(join(tmpdir(), "graft-screenshots"));
const server = await createServer({
  configFile: join(root, "vite.config.js"),
  server: { port: 1431, strictPort: false },
  logLevel: "warn",
});
await server.listen();
const browser = await chromium.launch();

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
    // Dates as the site's readers in Britain would see them
    locale: "en-GB",
  });
  const page = await context.newPage();
  await page.exposeFunction("graftAnswer", answer);
  await page.addInitScript(bridge, { tabs: [repos.lantern, repos.garden] });
  await page.goto(server.resolvedUrls.local[0]);
  mkdirSync(out, { recursive: true });

  // Only the history rows near the view are drawn, so this scrolls down until
  // the commit's is
  const commit = async (subject) => {
    const row = page.locator(".graft-commit", { hasText: subject });
    while ((await row.count()) === 0) {
      const moved = await page.evaluate(() => {
        const list = document.querySelector(".graft-history");
        const before = list.scrollTop;
        list.scrollTop += list.clientHeight;
        return list.scrollTop !== before;
      });
      if (!moved) throw new Error(`There's no commit "${subject}" in the history`);
      await page.waitForTimeout(50);
    }
    await row.click();
  };
  // `clip`, to take just part of the page
  const shot = async (name, on = page, clip = undefined) => {
    // Let pictures load and nothing be moving
    await on.waitForLoadState("networkidle");
    await on.waitForTimeout(300);
    await on.screenshot({ path: join(out, `${name}.png`), clip });
    console.log(`Took ${name}.png`);
  };

  // The history, with a commit from a merged branch open below it, and the
  // status bar saying how a fetch went
  await page.locator(".graft-commit").first().waitFor();
  await page.locator(".klods-toolbar__button", { hasText: "Fetch" }).first().click();
  await page.locator(".graft-fetch button[type=submit]").click();
  await page.locator(".graft-status-bar", { hasText: "Fetched" }).waitFor();
  await commit("Make an RSS feed of the latest pages");
  await page.locator(".graft-details .graft-diff").waitFor();
  await shot("history");

  // Changes: some staged, some not, and a commit message on the way
  await page.locator(".graft-header__views button", { hasText: "Changes" }).click();
  await page.locator(".graft-file", { hasText: "feed.js" }).click();
  await page.locator(".graft-changes .graft-diff").waitFor();
  await page.locator("#graft-subject").fill("feat(feed): Put each page's excerpt in the feed");
  await shot("changes");

  // The four ways to compare pictures, on a garden plan with five small
  // changes. Taller, so the pictures are bigger, and just the pictures, below
  // Graft's own buttons for the ways, which the site has its own of. All
  // four are cut to the same box, so the site's pictures don't jump about.
  await page.setViewportSize({ width: 1280, height: 1040 });
  await page.locator(".graft-tab", { hasText: "garden-notes" }).click();
  await page.locator(".graft-header__views button", { hasText: "History" }).click();
  await commit("Summer: apples on the graft");
  const MODES = ["Side by side", "Swipe", "Onion skin", "Diff"];
  const mode = async (label) => {
    await page.locator(".graft-image-diff .klods-segmented__option", { hasText: label }).click();
    if (label === "Diff") await page.locator(".graft-pixel-diff__canvas").waitFor();
  };
  const boxes = [];
  for (const label of MODES) {
    await mode(label);
    await page.waitForLoadState("networkidle");
    boxes.push(
      await page.evaluate(() => {
        const parts = document.querySelectorAll(
          ".graft-image-diff :is(img, canvas, figcaption, input[type=range], .graft-pixel-diff__summary)"
        );
        const rects = [...parts].map((part) => part.getBoundingClientRect());
        return {
          left: Math.min(...rects.map((rect) => rect.left)),
          right: Math.max(...rects.map((rect) => rect.right)),
          top: Math.min(...rects.map((rect) => rect.top)),
          bottom: Math.max(...rects.map((rect) => rect.bottom)),
        };
      })
    );
  }
  // Round them all, with a little room
  const ROOM = 12;
  const x = Math.min(...boxes.map((box) => box.left)) - ROOM;
  const y = Math.min(...boxes.map((box) => box.top)) - ROOM;
  const clip = {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.right)) + ROOM - x,
    height: Math.max(...boxes.map((box) => box.bottom)) + ROOM - y,
  };
  // Swipe and onion skin are measured, for the room their sliders take, but
  // the site has its own working ones of those
  for (const label of ["Side by side", "Diff"]) {
    await mode(label);
    await shot(`compare-${label.toLowerCase().replaceAll(" ", "-")}`, page, clip);
  }
  // And the pictures themselves, which the site swipes and fades between
  // itself, sized to match these screenshots (.site-compare__live)
  writeFileSync(join(out, "garden-spring.svg"), gardenPlan(false));
  writeFileSync(join(out, "garden-summer.svg"), gardenPlan(true));

  // Rings, in the orchard's own tab, with the heartwood of src/views picked:
  // the first month's views that are still there, after their rewrite, and
  // the commits that wrote them
  const trunk = await context.newPage();
  await trunk.exposeFunction("graftAnswer", answer);
  await trunk.addInitScript(bridge, { tabs: [repos.orchard] });
  await trunk.goto(server.resolvedUrls.local[0]);
  await trunk.locator(".graft-header__views button", { hasText: "Rings" }).click();
  await trunk.locator(".graft-rings__canvas").waitFor();
  await trunk.locator(".graft-rings__progress").waitFor({ state: "detached" });
  const title = () => trunk.locator(".graft-rings__title").first().textContent();
  await trunk.locator("#graft-rings-canvas").focus();
  for (let i = 0; i < 20 && (await title()) !== "src/views"; i++) await trunk.keyboard.press("ArrowRight");
  // Inwards as far as it goes
  for (let i = 0; i < 24; i++) await trunk.keyboard.press("ArrowDown");
  await trunk.keyboard.press("Enter");
  // No focus ring round the trunk in the picture
  await trunk.evaluate(() => document.activeElement.blur());
  await shot("rings", trunk);
} finally {
  await browser.close();
  await server.close();
}
