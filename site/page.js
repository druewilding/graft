// The website, built from klods-js. It's rendered to HTML when the site is
// built (vite.site.config.js), so the page is plain HTML that works without
// JavaScript; site.js only adds a few touches in the browser.

import { readFileSync } from "node:fs";

import {
  a,
  branchIcon,
  button,
  card,
  cardBody,
  cardTitle,
  cluster,
  code,
  div,
  downloadIcon,
  el,
  figcaption,
  figure,
  footer,
  grid,
  h1,
  h2,
  h3,
  header,
  img,
  kbd,
  li,
  nav,
  p,
  raw,
  section,
  segmented,
  span,
  strong,
  ul,
  uploadIcon,
} from "klods-js";

import { sprig } from "./leaves.js";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const github = "https://github.com/druewilding/graft";
// The downloads of the version this page was built from, which Build please
// only deploys once they're all there. releases/latest would point at a new
// release as soon as it's made, before its downloads are built.
const downloads = `${github}/releases/download/v${version}`;

// A few more icons for the features, drawn like klods' own
const icon = (paths) =>
  span(
    { class: "klods-icon site-feature__icon", "aria-hidden": "true" },
    raw(
      `<svg width="28" height="28" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
    )
  );
const pictureIcon = () =>
  icon(
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M8 3v10"/><circle cx="5" cy="6.5" r="1"/><path d="M2.5 12l3-3 2.5 2.5"/>'
  );
const keysIcon = () =>
  icon(
    '<rect x="1.75" y="4" width="12.5" height="8" rx="1.5"/><path d="M4.5 7h.01M7 7h.01M9.5 7h.01M12 7h.01M5 9.5h6"/>'
  );
const checkIcon = () =>
  span(
    { class: "site-also__check", "aria-hidden": "true" },
    raw(
      '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3 3 7-7"/></svg>'
    )
  );

// What the cards don't have room for
const ALSO = [
  "Amend the last commit, and force push it",
  "Cherry-pick a commit onto your branch",
  "Merge, and fix any conflicts in Changes",
  "Stash just the files you choose, then apply, pop or delete the stash",
  "Discard changes, after asking first",
  "Rename branches, and delete them here or on a remote",
  "Messages with Markdown, tables, emoji and links",
  "Friendly dates: today, yesterday, Friday",
  "A status bar that says what git is doing",
  "Keyboard shortcuts for everyday git",
  "Open repositories from a terminal, by typing graft",
];

const tabsIcon = () =>
  icon(
    '<path d="M2 13V4.5c0-.55.45-1 1-1h3.5l1 1.5H13c.55 0 1 .45 1 1V13"/><path d="M1.5 13h13"/><path d="M8.5 3.5h3l1 1.5"/>'
  );
// Half dark, half light
const themeIcon = () => icon('<circle cx="8" cy="8" r="6"/><path d="M8 2a6 6 0 0 0 0 12z" fill="currentColor"/>');
// A plus and a minus, each by a line of a diff
const linesIcon = () => icon('<path d="M2 4.5h3M3.5 3v3M2 11.5h3M7 4.5h7M7 8h5M7 11.5h6"/>');
// A speedometer
const speedIcon = () => icon('<path d="M2.5 11.5a6 6 0 1 1 11 0"/><path d="M8 10l3-4"/>');
const hashIcon = () => icon('<path d="M6 2.5L4.5 13.5M11.5 2.5L10 13.5M2.5 6h11M2 10h11"/>');

// The screenshots are of a 1280 × 860 window (scripts/screenshots.js)
function shot(name, alt, caption) {
  return figure({ class: "site-shot" }, [
    div(
      { class: "site-shot__frame" },
      img({
        src: `./screenshots/${name}.png`,
        alt,
        width: 1280,
        height: 860,
        loading: name === "history" ? "eager" : "lazy",
      })
    ),
    caption ? figcaption(caption) : null,
  ]);
}

function feature(iconNode, title, text) {
  return card({ class: "site-feature" }, cardBody([iconNode, cardTitle(title), p(text)]));
}

function siteHeader() {
  return header({ class: "site-header" }, [
    a({ class: "site-brand", href: "./" }, [
      img({ src: "./icon.svg", alt: "", width: 32, height: 32 }),
      span({ class: "site-brand__name" }, "Graft"),
    ]),
    nav(
      { class: "site-nav", "aria-label": "Graft" },
      ul([
        li(a({ href: "#features" }, "Features")),
        li(a({ href: "#download" }, "Download")),
        // The release notes of the version this page was built from
        li(a({ href: `${github}/releases/tag/v${version}` }, "What's new")),
        li(a({ href: github }, "GitHub")),
      ])
    ),
  ]);
}

// A section's heading, with a sprig of leaves either side
const heading = (text) =>
  h2({ class: "site-heading" }, [
    raw(sprig("left", text)),
    span({ class: "site-heading__text" }, text),
    raw(sprig("right", text)),
  ]);

function hero() {
  return section({ class: "site-hero" }, [
    img({ class: "site-hero__icon", src: "./icon.svg", alt: "", width: 128, height: 128 }),
    h1("Graft"),
    p({ class: "site-hero__lead" }, "A friendly git client that draws your branches, merges and tags."),
    p(
      { class: "site-hero__sub" },
      "For macOS, Windows and Linux. Free, open source, and ready for SHA-256 repositories."
    ),
    cluster({ class: "site-hero__actions" }, [
      button({ variant: "primary", id: "download-yours", href: "#download" }, "Download Graft"),
      button({ variant: "ghost", href: github }, "See it on GitHub"),
    ]),
    p({ class: "site-hero__version" }, `Version ${version}`),
    shot(
      "history",
      "Graft showing the history of a project as a graph of coloured branches, with one commit's details and changes below it"
    ),
  ]);
}

function features() {
  return section({ id: "features", class: "site-section" }, [
    heading("Everything you do every day, in one window"),
    grid({ class: "site-features", gap: 5 }, [
      feature(
        span({ class: "site-feature__icon" }, branchIcon({ size: "large" })),
        "Branches you can follow",
        "Every branch gets its own lane and colour, and keeps it down to where it started. Tags and remote branches are badges on their commits."
      ),
      feature(keysIcon(), "Stage with the keyboard", [
        "Move with ",
        kbd("↑"),
        " ",
        kbd("↓"),
        ", select with ",
        kbd("⇧"),
        " or ",
        kbd("⌘A"),
        ", and stage with ",
        kbd("↩"),
        ". Commit with ",
        kbd("⌘↩"),
        ".",
      ]),
      feature(
        linesIcon(),
        "Just the lines you want",
        "Stage, unstage or discard a whole file, one hunk of it, or just the lines you choose."
      ),
      feature(
        span({ class: "site-feature__icon" }, uploadIcon({ size: "large" })),
        "Push, and open a pull request",
        "Push the branch you're on, or any other, and open the new pull request page on GitHub, or merge request on GitLab, in one go."
      ),
      feature(
        span({ class: "site-feature__icon" }, downloadIcon({ size: "large" })),
        "Fetch and pull your way",
        "Pull with your own git settings, or choose fast-forward, rebase or merge. Double-click a remote branch to bring yours up to date."
      ),
      feature(
        pictureIcon(),
        "Compare pictures",
        "Changed images show as images: side by side, with a swipe between them, as an onion skin, or with just the changed pixels lit up."
      ),
      feature(
        tabsIcon(),
        "All your repositories in tabs",
        "Open as many as you like. Graft opens them all again next time, with your recent ones a click away."
      ),
      feature(themeIcon(), "Your colours", [
        "Light, dark or as your system does, in Graft's own colours, one of five palettes, or a new colour every day from ",
        // Whole, not broken at its hyphen
        a({ class: "site-nowrap", href: "https://www.druewilding.com/daily-color/" }, "daily-color"),
        ".",
      ]),
      feature(
        speedIcon(),
        "Quick with big histories",
        "Graft only draws the commits in view, so a history of 50,000 commits scrolls as smoothly as one of 50."
      ),
    ]),
    div({ class: "site-also" }, [h3("And also"), ul(ALSO.map((thing) => li([checkIcon(), thing])))]),
  ]);
}

function changes() {
  return section({ id: "changes", class: "site-section site-changes" }, [
    p({ class: "site-eyebrow" }, "Changes"),
    heading("Commit exactly what you mean to"),
    p(
      { class: "site-section__lead site-changes__lead" },
      "Stage files one at a time, a whole selection at once, or just some of their lines, and see exactly what's changed."
    ),
    shot("changes", "Graft's changes view, with unstaged and staged files, a file's changes, and a commit message"),
  ]);
}

// The ways to compare pictures, each a screenshot of just the pictures (from
// scripts/screenshots.js), of a garden plan with five small changes
const WAYS = [
  {
    value: "side-by-side",
    label: "Side by side",
    alt: "Two plans of a garden, before and after, side by side, which look almost the same",
    text: "Before and after, next to each other. Five things changed in the garden: can you spot them all?",
  },
  {
    value: "swipe",
    label: "Swipe",
    // Swiped by the visitor, rather than a screenshot
    live: { variable: "--site-swipe", slider: "Swipe between before and after" },
    text: "One on top of the other. Drag the slider to swipe between before and after.",
  },
  {
    value: "onion-skin",
    label: "Onion skin",
    live: { variable: "--site-onion", slider: "How much of after shows through" },
    text: "After laid over before. Slide to fade from one to the other, and what's changed shows as a ghost.",
  },
  {
    value: "diff",
    label: "Diff",
    alt: "The garden plan faded to grey, with three apples, a lettuce and a tomato lit up in green, and the words 7,526 pixels changed (1%)",
    text: "Just the pixels that changed, lit up in your highlight colour, with the rest faded to grey. Graft counts them for you, too.",
  },
];

// A PNG's size, from its header
function pngSize(name) {
  const bytes = readFileSync(new URL(`./public/screenshots/${name}.png`, import.meta.url));
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

// Swipe or onion skin, as Graft shows them, the same size as the screenshots
// of the other ways: the pictures on top of each other, and a slider, which
// site.js makes work (it's hidden until then)
function liveWay(way, { variable, slider }, { width, height }) {
  return div(
    { class: ["site-compare__live", `site-compare__live--${way}`], style: `aspect-ratio: ${width} / ${height}` },
    [
      div({ class: "site-compare__stack" }, [
        img({ src: "./screenshots/garden-spring.svg", alt: "The garden plan in spring", loading: "lazy" }),
        img({
          class: "site-compare__after",
          src: "./screenshots/garden-summer.svg",
          alt:
            way === "swipe" ? "The garden plan in summer, swiped across it" : "The garden plan in summer, laid over it",
          loading: "lazy",
        }),
        way === "swipe" ? span({ class: "site-compare__divider", "aria-hidden": "true" }) : null,
      ]),
      el("input", {
        type: "range",
        class: "site-compare__slider",
        min: "0",
        max: "100",
        value: "50",
        "aria-label": slider,
        "data-variable": variable,
        hidden: true,
      }),
    ]
  );
}

// The visitor switches between them as in Graft. It's radio buttons and CSS
// (:has), so it works without JavaScript.
function pictures() {
  return section({ id: "pictures", class: "site-section site-compare" }, [
    p({ class: "site-eyebrow" }, "Pictures"),
    heading("Spot the difference"),
    p(
      { class: "site-section__lead site-compare__lead" },
      "Changed pictures show as pictures. Compare them side by side, with a swipe or as an onion skin, or with Diff, which lights up just the pixels that changed, however few."
    ),
    segmented({
      name: "site-compare",
      label: "How to compare the pictures",
      options: WAYS.map(({ value, label }) => ({ value, label })),
      value: "side-by-side",
      class: "site-compare__ways",
    }),
    div(
      { class: "site-compare__shots" },
      WAYS.map(({ value, alt, live, text }) => {
        const name = `compare-${value}`;
        return figure({ class: "site-compare__shot", "data-way": value }, [
          div(
            { class: "site-compare__frame" },
            live
              ? liveWay(value, live, pngSize("compare-side-by-side"))
              : img({ src: `./screenshots/${name}.png`, alt, ...pngSize(name), loading: "lazy" })
          ),
          figcaption(text),
        ]);
      })
    ),
  ]);
}

// Rings: a way of seeing a repository that's Graft's own
function rings() {
  const point = (title, text) => div({ class: "site-rings__point" }, [h3(title), p(text)]);
  return section({ id: "rings", class: "site-section site-rings" }, [
    p({ class: "site-eyebrow" }, "Only in Graft"),
    heading("Your code's growth rings"),
    p(
      { class: "site-section__lead site-rings__lead" },
      "Rings shows a repository the way a tree keeps its history: as a cut through the trunk. Point at a ring to see what was written then and is still there, and the commits that wrote it."
    ),
    shot(
      "rings",
      "Graft's Rings view: a repository drawn as a cross-section of a tree trunk, with its folders as wedges and its months as rings, and the oldest ring of one folder picked, listing the commits that wrote it"
    ),
    grid({ class: "site-rings__points", gap: 5 }, [
      point("Every folder a wedge", "Each folder's wedge is as big as the lines it has today."),
      point(
        "Every ring a stretch of time",
        "From the first commit in the middle to the latest at the bark: days for a young project, months or years for an old one."
      ),
      point(
        "Thick rings, lasting code",
        "The more of today's code was written in a ring's time, the thicker it is. A big heartwood is code that has lasted, and thick outer rings are where the work is now."
      ),
    ]),
  ]);
}

function sha256() {
  return section({ class: "site-section site-sha" }, [
    hashIcon(),
    heading("Ready for SHA-256"),
    p([
      "Git is moving from SHA-1 to SHA-256, and GitHub now hosts SHA-256 repositories. Graft runs your own ",
      code("git"),
      ", so it works with both, along with your settings, SSH keys and hooks. Graft itself is built in a SHA-256 repository.",
    ]),
  ]);
}

// An invitation to help: Graft is made in the open
function involved() {
  return section({ id: "involved", class: "site-section site-involved" }, [
    heading("Get involved"),
    p(
      "Graft is free, open source and made in the open, and it's better for everyone who joins in. Ideas, bug reports and pull requests are all welcome, big or small. If something's missing, or doesn't work the way you'd like, open an issue and let's talk about it."
    ),
    cluster({ class: "site-involved__actions" }, [
      button({ variant: "primary", href: `${github}/issues/new/choose` }, "Open an issue"),
      button({ variant: "ghost", href: github }, "See the code"),
    ]),
  ]);
}

// Why Graft exists, in Drue's words
function story() {
  return section({ class: "site-section site-story" }, [
    heading("Why I made Graft"),
    p(
      "My favourite git client couldn't open SHA-256 repositories, so I built my own. I've used Graft for my own work every day since its first version, and I keep making it better."
    ),
    p({ class: "site-story__signature" }, ["— ", a({ href: "https://www.druewilding.com/" }, "Drue")]),
  ]);
}

function downloadCard(system, title, detail, main, others) {
  return card({ class: "site-download", "data-system": system }, [
    cardBody([
      cardTitle(title),
      p({ class: "site-download__detail" }, detail),
      button({ variant: "primary", href: `${downloads}/${main.file}` }, main.label),
      others.length
        ? p(
            { class: "site-download__others" },
            others.flatMap((other, i) => [i ? " · " : "", a({ href: `${downloads}/${other.file}` }, other.label)])
          )
        : null,
    ]),
  ]);
}

function download() {
  return section({ id: "download", class: "site-section" }, [
    heading("Download"),
    p({ class: "site-section__lead" }, ["Version ", version, ". Graft needs git 2.30 or later."]),
    p(
      { class: "site-section__lead" },
      "Once it's installed, Graft's settings (⌘, or Ctrl+,) can look for each new version, or check every time it opens."
    ),
    grid({ class: "site-downloads", gap: 5 }, [
      downloadCard(
        "mac",
        "macOS",
        "macOS 11 or later, any Mac",
        { label: "Download .dmg", file: "Graft-macOS.dmg" },
        []
      ),
      downloadCard(
        "windows",
        "Windows",
        "Windows 10 or 11",
        { label: "Download installer", file: "Graft-Windows-setup.exe" },
        [{ label: ".msi", file: "Graft-Windows.msi" }]
      ),
      downloadCard(
        "linux",
        "Linux",
        "Ubuntu 22.04 or later, or similar",
        { label: "Download .deb", file: "Graft-Linux.deb" },
        [{ label: "AppImage", file: "Graft-Linux.AppImage" }]
      ),
    ]),
    card({ class: "site-unsigned" }, [
      cardBody([
        cardTitle("Opening Graft the first time"),
        p("Graft isn't signed by Apple or Microsoft yet, so your computer will ask whether you trust it."),
        ul([
          li([
            strong("macOS: "),
            "open Graft once, then go to System Settings › Privacy & Security and choose ",
            strong("Open anyway"),
            ".",
          ]),
          li([
            strong("Windows: "),
            "if SmartScreen stops it, choose ",
            strong("More info"),
            ", then ",
            strong("Run anyway"),
            ".",
          ]),
          li([
            strong("Linux: "),
            "open the .deb to install it, or run ",
            code("sudo apt install ./Graft-Linux.deb"),
            ". For the AppImage, make it executable (",
            code("chmod +x Graft-Linux.AppImage"),
            "). On Ubuntu it also needs ",
            code("libfuse2"),
            " (",
            code("libfuse2t64"),
            " on 24.04 and later).",
          ]),
        ]),
        p({ class: "site-unsigned__more" }, [
          "Older versions are on ",
          a({ href: `${github}/releases` }, "GitHub"),
          ".",
        ]),
      ]),
    ]),
  ]);
}

function siteFooter() {
  return footer({ class: "site-footer" }, [
    p([
      "Graft is made by ",
      a({ href: "https://www.druewilding.com/" }, "Drue Wilding"),
      " with ",
      a({ href: "https://tauri.app/" }, "Tauri"),
      " and ",
      a({ href: "https://www.druewilding.com/klods/" }, "klods"),
      ". It's free and open source, under the ",
      a({ href: `${github}/blob/main/LICENSE` }, "MIT licence"),
      ".",
    ]),
  ]);
}

export function renderPage() {
  return [
    siteHeader(),
    el("main", { class: "site-main" }, [
      hero(),
      features(),
      changes(),
      pictures(),
      rings(),
      sha256(),
      story(),
      download(),
      involved(),
    ]),
    siteFooter(),
  ]
    .map((node) => node.toString())
    .join("\n");
}
