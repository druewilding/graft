# Graft

A git client, built with Tauri: the window is HTML, CSS and JS (with klods, bundled by Vite), and the Rust in `src-tauri` runs git for it. It exists because the user's favourite client, Fork, doesn't support SHA-256 repositories, and this repository is a SHA-256 one, as proof that Graft works with them.

## Ground rules

- **Use the git command, never a git library.** Libraries don't fully support SHA-256 yet. Running git also means the user's own config, SSH keys, credential helpers and hooks just work.
- **Never assume a hash is 40 characters.** SHA-256 hashes are 64. Use git's own short hashes (`%h`) rather than cutting hashes down.
- **The Rust stays thin.** Each Tauri command in `src-tauri/src/lib.rs` runs one fixed git command and returns what it prints. The window never passes git arguments of its own. The JS in `src/git/` reads the output, so the parsing can be tested with `node --test`. A command's format and its parser must be kept in step.
- Reading commands set `GIT_OPTIONAL_LOCKS=0`, so Graft doesn't fight git running in a terminal.
- Graft should look like its own app, not a copy of Fork.

## Where things are

- `src-tauri/src/lib.rs`: the git commands
- `src-tauri/src/shell_path.rs`: takes the PATH from the login shell at start-up, since an app opened from the Dock gets a bare one, and hooks and credential helpers need the rest
- `src-tauri/src/terminal.rs`: installs the `graft` command, a small script, from the Terminal tab in Settings (`src/views/terminal.js`, with its words in `src/terminal.js`). It goes in `~/.local/bin` if that's on the PATH, or else `/usr/local/bin`, with the system asking for the password (`osascript`, or `pkexec` on Linux) so Graft never sees it, and on Windows in `WindowsApps`, which is already on the Path. `MARK` in the script says it's Graft's own; it never replaces another. The tab also says how to set it up by hand, and when the installed one is out of date: `current` compares it with what installing would write now, so changing a script tells everyone to install it again
- `src/git/`: reads what they print (log, status, diff, commit details, remotes), plus which files are pictures
- `src/graph/`: lays out the branch graph (`layout.js`, which never moves a lane sideways) and draws each row as SVG (`draw.js`)
- `src/app.js`: the state and the actions that change it; each action runs git, then reloads the log and status. Each open repository is a tab with its own state, and `state` is the active tab's (a Proxy). An action must take hold of its tab first (`const tab = current()`) and only change that tab, never `state`, so git work that finishes after a tab switch lands in the right tab. Settings shared by every tab are in `prefs`.
- `src/views/`: history (with the selected commit's `details.js` below it), changes, the new branch dialog and the shared `diff.js` (text, or pictures side by side, swiped, as an onion skin, or with only the changed pixels lit up, which `pixel-diff.js` shows: `src/pixel-worker.js` compares and paints them off the window's thread, with `src/pixel-diff.js`, and the painted canvas is kept and put back after each redraw). Right-click menus are klods' `showMenu`
- `src/keys.js`: shortcuts, with ⌘ on a Mac and Ctrl elsewhere. They leave alone keys that something on the page has used already (`defaultPrevented`), like ← and → in klods' toolbar, and Space and ↩ on a focused button, link or tab, which press it
- `src/activity.js`: what git has been doing in each tab, which `act` in `app.js` writes to and the status bar (`src/views/status-bar.js`, klods' `statusBar`) shows. Successes only show there; warnings and failures pop up as toasts too
- `src/theme.js`: light, dark or the system's, and the colours: klods tokens made from one colour (Graft's own green, the default, which was once called Moss, fixed palettes, the day's from `daily-color`, the user's own package, or a colour you pick), the way druewilding.com's daily theme does, or klods' own colours (Iris, which was once called Graft). Chosen in Settings (`src/views/settings.js`), kept in `prefs` and saved as `graft.colours` (`graft.palette` before the renaming, which `renamedPalette` moves across once), applied before the first draw and again on focus, so the day's colour turns over at midnight
- `src/git/patch.js`: makes a patch from the hunks or lines chosen in a diff, which `apply_patch` in `lib.rs` hands to `git apply --cached` (with `--reverse` to unstage), as `git add --patch` does, and `discard_patch` takes off the working tree (`git apply --reverse`). `test/patch.js` tries its patches on real repositories
- `src/rings.js` and `src/views/rings.js`: the Rings view (⌘3), the repository as a cut through a tree trunk, drawn on a canvas. Each wedge is a folder (big ones split into their own folders, thin ones together), sized by its lines today, and each ring a stretch of time, as long as keeps it to 24 rings or fewer (several years each, for a very old repository). A ring's area in a wedge is how many of the folder's lines today were written then. `loadRings` in `app.js` lists the text files (`text_files`, `git grep -I -c`) and blames each (`blame`, `git blame --incremental`), a few at once, redrawing as it goes, and only while the view is open. `src/git/blame.js` reads what those print. Each file's answer is kept by its blob (`tree`), so after a commit only the changed files are read again, but only while the new last commit comes after the one they were read at, since a blame depends on the history too. In `lib.rs` they run on Tauri's thread for blocking work (`run_waiting`), so many at once don't hold up other commands. Lock files are left out
- `src/scroll.js`: `scrollQuietly`, for Graft's own scrolling (putting lists back after a redraw, revealing the selected commit), whose scroll events it keeps from klods' menus, which close when the page scrolls
- `src/dates.js`: friendly commit dates ("Today, 14:32", "Friday, 09:05"), following the computer's language and region

Pictures are fetched as bytes (`file_bytes`) from a commit, the index or the working tree, and shown from blob URLs, which each view lets go of when it moves on. Pull requests open GitHub's `/pull/new/<branch>` page in the browser (GitLab's new merge request page on GitLab), so `gh` isn't needed. Which site a remote is on comes from `forgeOf` in `src/git/remotes.js`: github.com, gitlab.com or a host with "gitlab" in its name, or git's `graft.forge` settings (`forge_settings` in `lib.rs` lists them all; `forgeSetting` picks the one for the longest address a page is under, so `graft.<server address>.forge` covers a whole server). The menus say "merge request" only when every known remote is on GitLab (`requestWord`). On GitLab, `#12` is an issue and `!12` a merge request. Switching branches and updating one from a remote carry uncommitted changes along (`carrying_changes` in `lib.rs`: stash, do it, pop), and pulls use `--autostash`, as Fork does; if the changes clash, git marks the clashes and keeps the stash. Graft opens folders it's handed, by the `graft` command or a folder dropped on the Dock icon. On a Mac they come as an event (`Info.plist` says it takes folders); on Windows and Linux they're arguments, and a second Graft hands them to the first and closes (the single instance plugin, `one_graft` in `lib.rs`, left out while developing). Restarting after an update passes on the arguments from the first start, so `updating` leaves a note for the next Graft to ignore them. `ask_for` keeps them until the window asks for them (`opened_folders`), and `openAskedFor` in `app.js` opens each in a tab. Git runs with `GIT_TERMINAL_PROMPT=0`, since there's no terminal to answer a password prompt in.

Git doesn't keep track of where a remote's tags are, or move one you already have when you fetch. So after `git fetch`, `note_tags` in `lib.rs` notes where the remote has the tags you have too, as refs of Graft's own, `refs/graft/tags/<remote>/<tag>`, which the log asks for. Only those tags: git copies any tag on a commit you have into your own tags the next time it fetches, so getting all of them would give you every tag of a fork. A remote with `tagOpt = --no-tags` is left alone. The history shows a remote's tag ("origin/v1") only where yours isn't. `refs/graft/agreed` is a blob with the commit where each of your tags and the remote's were last the same, so a tag that's behind can be told from one you've moved: after a fetch, `tagsToMove` in `src/git/tags.js` picks which of your tags follow the remote's, and `move_tags` moves them. A tag you've moved yourself stays, and both are shown; double-clicking the remote's, or its menu, offers to move yours to it (`src/views/update-tag.js`).

The whole window is redrawn on every change, keeping each tab's scroll positions (`data-scroll`, in its `scroll`) and focus. The history only draws the rows in view and some either side (`showRowsInView` in `src/views/history.js`, which also runs as it scrolls), so a redraw takes the same time however many commits there are. Every row is `ROW_HEIGHT` tall (`--graft-row-height` in the CSS), and code that scrolls to a commit goes by its place in the list (`revealSelectedCommit`), since its row may not be drawn. Graft reloads when its window comes back into focus.

## The icon

`assets/icon.svg` is the source. After changing it, run `npx tauri icon assets/icon.svg`, then delete the `android` and `ios` folders and `64x64.png` it makes in `src-tauri/icons`, since Graft is only a desktop app. Cargo doesn't notice new icons, so run `cargo clean -p graft` in `src-tauri` before `npm run dev`, or the development app keeps the old one (and `killall Dock` if macOS still shows it).

## klods

Use klods components for the UI. Anything that could be useful outside Graft (split panes, tree lists, keyboard shortcuts…) belongs in klods, but changes there are made separately, in the klods repo, when the user decides: don't change klods from here. Graft's own CSS classes start with `graft-`.

The menus, toolbar, git icons, spinner, status bar and the commit box's frame (`inputStack`) all came from Graft and now live in klods. Graft only keeps what's its own, such as the list of recent activity in `src/views/status-bar.js`. Behind a dialog, Graft dims and blurs the window less than klods does, with klods' `--klods-modal-backdrop` tokens.

## Commands

Load Node first: `eval "$(fnm env)"`.

| Command                | What it does                                 |
| ---------------------- | -------------------------------------------- |
| `npm run dev`          | Opens the app, reloading as the page changes |
| `npm run build`        | Builds the app for this computer             |
| `npm run web:dev`      | Just the page, in a browser (git calls fail) |
| `npm test`             | Unit tests (`node --test`, in `test/`)       |
| `npm run lint:check`   | ESLint                                       |
| `npm run format:check` | Prettier                                     |
| `npm run package:lint` | Checks `package.json`                        |

Before calling anything done, run `npm test`, `lint:check`, `format:check` and `package:lint`, and in `src-tauri`, `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`. GitHub Actions runs them all on pull requests.

## The website

- `site/page.js` builds the page with klods-js, and `vite.site.config.js` renders it to HTML at build time (so the deployed page is plain HTML) and adds `assets/icon.svg`. `site/site.js` only picks the visitor's download, from the page's own links, and grows the sprigs of leaves by each heading (`site/leaves.js`) as it comes into view.
- `npm run screenshots` retakes `site/public/screenshots/*.png`: `scripts/sample-repo.js` makes made-up SHA-256 repositories (lantern, garden-notes, whose garden plan changes in five small ways for the shots of each way to compare pictures, and orchard, with a year and a half of history for the Rings shot), and `scripts/screenshots.js` runs Graft's real page in Chromium with Tauri's bridge answered by the same git commands as `lib.rs`. Keep those in step when a command changes, and retake the screenshots when the look changes. The site's "Spot the difference" section switches between the ways with radio buttons and CSS, without JavaScript: side by side and Diff are screenshots (`compare-*.png`), and swipe and onion skin are the garden plan's own pictures (`garden-*.svg`, which the script writes too), with sliders that `site.js` makes work. It also remakes `site/public/social.png`, the picture shown when the page is shared (`scripts/social-card.js`); the `og:` tags in `site/index.html` point to it at https://www.druewilding.com/graft/.
- Downloads link to the version the site was built from, `releases/download/v<version>/Graft-macOS.dmg`, `Graft-Windows-setup.exe`, `Graft-Windows.msi`, `Graft-Linux.AppImage` and `Graft-Linux.deb`, never `releases/latest`, which points at a new release before its apps are built. Build please gives the apps those names; change both together.

## Releases

- release-please makes releases from conventional commits; don't edit `CHANGELOG.md`. The user squash-merges, so the pull request title is the commit.
- A release starts Build please: it builds the apps on macOS, Windows and Linux and adds them to the release, writes `latest.json`, and last of all puts the site on GitHub Pages (with the shared Deploy please steps), only if every app built and the release is still the newest. The site must never link to a download that isn't there yet (#47). Deploy please itself only runs by hand.
- Graft updates itself with Tauri's updater (`src/views/updates.js`), from Settings… (⌘, or Ctrl+,, in `src/views/settings.js`), which can also check each time Graft opens (`prefs.checkForUpdates`; a quiet check only shows the dialog when there's an update). Tauri's menu takes the `action` out of each item it's given, so `src/menu.js` makes new items for every menu it builds rather than sharing one. It reads `latest.json` from the newest release, which Build please's last job writes (`scripts/latest-json.js`) once every system's app is built, and only installs updates signed with the key in the `TAURI_SIGNING_PRIVATE_KEY` secrets, whose public half is `plugins.updater.pubkey` in `tauri.conf.json`. The updates are the Mac app packed as `Graft-macOS.app.tar.gz`, `Graft-Windows-setup.exe` and `Graft-Linux.AppImage`, each with a `.sig`, plus the .msi and .deb when the build signs them. latest.json only lists what was signed and built, and an .msi or .deb install only takes an update of its own kind (`src/update-check.js`); otherwise the dialog offers the download page. Releases from before this have no updates, and Build please still builds them the old way. Only Build please makes them (`--config src-tauri/tauri.updates.conf.json`), so building on your own computer doesn't need the key. The user keeps the private key safe: without it, no installed Graft can be updated again.
- The apps aren't signed or notarised. The Mac app has an ad-hoc signature (`signingIdentity: "-"`), so macOS offers "Open anyway" instead of calling it damaged.
- The version lives in `package.json`, and `tauri.conf.json` reads it from there. The crate's own version in `Cargo.toml` stays 0.0.0.
- Update please updates the npm packages monthly; Dependabot does the Rust crates and the GitHub Actions.

## Writing

UI text and docs are in British English, in sentence case.
