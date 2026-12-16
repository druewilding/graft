# Contributing to Graft

Thank you for wanting to help! Graft is free and made in the open, and every bug report, idea and pull request makes it better, whatever its size.

## Reporting a bug or suggesting an idea

[Open an issue](https://github.com/druewilding/graft/issues/new/choose) and choose **Something isn't working** or **An idea**. The forms ask for what helps most: what you did, what happened, and your Graft, git and system versions (**Settings…** in Graft's menu, or ⌘, (Ctrl+, on Windows and Linux), shows its version, and `git --version` tells you git's).

If you're not sure whether something's a bug, open an issue anyway. Questions are welcome too.

## Making a change

For anything bigger than a small fix, open an issue first, so we can agree on the idea before you spend time on it. Issues labelled [good first issue](https://github.com/druewilding/graft/labels/good%20first%20issue) are a good place to start.

### Getting set up

You'll need Node.js 24 (`.nvmrc` says which), [Rust](https://www.rust-lang.org/tools/install), and Tauri's [prerequisites](https://tauri.app/start/prerequisites/) for your system.

```sh
npm install
npm run dev       # opens Graft, reloading as you change the page
npm run web:dev   # just the page, in a browser (git calls fail there)
```

### How Graft is put together

- **The window** is HTML, CSS and JS in `src/`, built with [klods](https://www.druewilding.com/klods/). `src/app.js` has the state and the actions, and `src/views/` draws it. The whole window is redrawn on every change.
- **The Rust** in `src-tauri/src/lib.rs` runs `git` and returns what it prints. Each command runs one fixed git command, and the window never passes git arguments of its own.
- **Reading git's output** happens in `src/git/`, in JavaScript, so it can be tested with `node --test` (the tests are in `test/`).

A few ground rules keep Graft working everywhere:

- **Use the `git` command, never a git library.** Libraries don't fully support SHA-256 yet, and running git means people's own config, SSH keys and hooks just work.
- **Never assume a hash is 40 characters.** SHA-256 hashes are 64. Use git's own short hashes.
- **Keep the Rust thin.** New behaviour goes in the JS, where it can be tested.
- **Use klods components** for the UI, and start Graft's own CSS classes with `graft-`.
- **Write UI text in British English, in sentence case.**

### Before you open a pull request

Run the same checks as GitHub Actions does on every pull request:

```sh
npm test
npm run lint:check
npm run format:check     # npx prettier --write . fixes it
npm run package:lint
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings
```

If you change how Graft looks, `npm run screenshots` retakes the website's screenshots.

### Pull request titles

Pull requests are squash-merged, so the title becomes the commit message, and [release-please](https://github.com/googleapis/release-please) builds each release's notes from it. Use a [conventional commit](https://www.conventionalcommits.org/) title, with the description starting with a capital letter:

- `feat: Show tags in the branch menu` for something new
- `fix: Keep the selection after a fetch` for a bug fix
- `docs:`, `test:`, `refactor:`, `ci:` or `chore:` for everything else

A change that breaks something people rely on needs a `BREAKING CHANGE:` line in the description too, saying what changes for them.

Please don't edit `CHANGELOG.md`: release-please writes it.

## Being kind

Be friendly and patient with each other. Everyone here is giving their own time to make something nice.
