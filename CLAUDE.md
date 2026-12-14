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
- `src/git/`: reads what they print (log, status, diff)
- `src/graph/`: lays out the branch graph (`layout.js`, which never moves a lane sideways) and draws each row as SVG (`draw.js`)
- `src/app.js`: the state and the actions that change it; each action runs git, then reloads the log and status
- `src/views/`: history, changes and the new branch dialog
- `src/keys.js`: shortcuts, with ⌘ on a Mac and Ctrl elsewhere

The whole window is redrawn on every change, keeping scroll positions (`data-scroll`) and focus. Graft reloads when its window comes back into focus.

## klods

Use klods components for the UI. Anything that could be useful outside Graft (split panes, tree lists, keyboard shortcuts…) belongs in klods, but changes there are made separately, in the klods repo, when the user decides: don't change klods from here. Graft's own CSS classes start with `graft-`.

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

## Releases

- release-please makes releases from conventional commits; don't edit `CHANGELOG.md`.
- The version lives in `package.json`, and `tauri.conf.json` reads it from there. The crate's own version in `Cargo.toml` stays 0.0.0.
- Update please updates the npm packages monthly; Dependabot does the Rust crates and the GitHub Actions.

## Writing

UI text and docs are in British English, in sentence case.
