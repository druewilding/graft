# Graft

A git client that draws your branches, merges and tags, for macOS, Windows and Linux. It works with SHA-256 repositories as well as SHA-1 ones, and this repository is one.

It's early days: Graft can open a repository and list its commits, with their branches and tags.

## How it works

Graft is a [Tauri](https://tauri.app) app. Its window is HTML, CSS and JS, built with [klods](https://www.druewilding.com/klods/), and a thin layer of Rust runs `git` for it. Because it uses git itself rather than a git library, it works with any repository your git can open, with your own config, SSH keys and credentials.

It needs git 2.30 or later.

## Developing

You'll need Node.js 24 and [Rust](https://www.rust-lang.org/tools/install), plus Tauri's [prerequisites](https://tauri.app/start/prerequisites/) for your system.

```sh
npm install
npm run dev     # opens Graft, reloading as you change the page
npm run build   # builds the app for this computer, in src-tauri/target/release/bundle
```

| Command                | What it does        |
| ---------------------- | ------------------- |
| `npm test`             | The unit tests      |
| `npm run lint:check`   | ESLint              |
| `npm run format:check` | Prettier            |
| `npm run package:lint` | Checks package.json |

For the Rust, run `cargo fmt` and `cargo clippy` in `src-tauri`.
