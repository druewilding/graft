# Graft

A git client that draws your branches, merges and tags, for macOS, Windows and Linux. It works with SHA-256 repositories as well as SHA-1 ones, and this repository is one.

**[Download Graft](https://www.druewilding.com/graft/)** for macOS, Windows or Linux.

Graft can:

- open several repositories at once, in tabs, and open them again next time, with your recent ones a click away
- clone a repository, and add a remote to one
- draw the history as a graph, with every branch and tag, conventional commit types in bold, and links to pull requests on GitHub and merge requests on GitLab
- show a commit's details and the files it changed, with its message's Markdown and links
- make, switch between, rename and delete branches, and delete them from a remote too
- merge a branch, tag or commit into the one you're on, and fix any conflicts
- cherry-pick a commit onto the branch you're on
- stage and unstage files, or just some of their hunks and lines, show what's changed in them, and commit, or amend the last commit
- stash the changes to the files you choose, with a name for the stash, then apply, pop or delete it from the history
- discard changes, whole or a hunk or a few lines at a time
- see where a remote's tags are when yours are somewhere else, and update yours when you fetch
- fetch, pull (fast-forward, rebase or merge) from any remote branch, and push (with every tag, or forced after amending), and open a pull request on GitHub or a merge request on GitLab
- compare pictures side by side, with a swipe, as an onion skin, or with just the changed pixels lit up
- check for updates, and install them, from its settings, or each time it opens
- look light, dark or as your system does, in its own colours, one of five palettes, or a new colour every day from [daily-color](https://www.druewilding.com/daily-color/)
- say what git is doing in a status bar, which lists what it's done lately, with git's own message when something didn't work

## GitHub and GitLab

Graft links `#12` in a commit message to that pull request on GitHub, and to that issue on GitLab, where `!12` links to a merge request. Push and create a pull request (a merge request, on GitLab) opens the page for it in your browser.

It knows GitHub by github.com, and GitLab by gitlab.com or a server with "gitlab" as one part of its name, like gitlab.example.com or code-gitlab.example.com. If your GitLab server is called something else, tell Graft once, for every repository on it:

```sh
git config --global graft.https://git.example.com.forge gitlab
```

Use the server's web address, which is https even when you reach it over SSH (Graft opens the https pages). Or for one repository, run `git config graft.forge gitlab` in it.

Over SSH, Graft needs the server's real name to find its pages, so a remote that uses a host alias from `~/.ssh/config` gets no links.

## Shortcuts

On Windows and Linux, use Ctrl for ⌘. Everything here is in the menu bar too, and the Window menu lists your tabs.

| Shortcut   | What it does                                                       |
| ---------- | ------------------------------------------------------------------ |
| ⌘1         | History                                                            |
| ⌘2         | Changes                                                            |
| ⌘3         | Rings: the repository as a cut through a tree trunk                |
| ⇧⌘B        | New branch, from the commit you're on                              |
| ⌘↩         | Commit, and go back to the history to see it                       |
| ⇧⌘P        | Push the current branch, or force push it                          |
| ⇧⌘L        | Pull into the current branch, choosing from where and how          |
| ⇧⌘M        | Merge the selected commit's branch into yours                      |
| ⇧⌘F        | Fetch, from every remote or the one you choose                     |
| ⌘⌫         | In the history, delete the selected commit's branch                |
| ⇧⌘A        | Recent activity: what git has done in this tab lately              |
| ⌘R         | Refresh                                                            |
| ⌘O         | Open a repository in this tab                                      |
| ⌘T         | Open a repository in a new tab                                     |
| ⌘W         | Close the tab                                                      |
| ⌘,         | Settings: colours, light or dark, the `graft` command, and updates |
| ⌃Tab ⌃⇧Tab | Next or previous tab (⇧⌘] and ⇧⌘[ work too)                        |
| ↑ ↓        | Move through the commits, or the changed files                     |
| ← →        | In the history, move between the commits and their files           |
| ⇧↑ ⇧↓      | Select more changed files                                          |
| ⌘A         | Select every file in the list                                      |
| ↩ or Space | Stage or unstage the selected files, or the chosen lines           |
| Esc        | Let go of the chosen lines                                         |
| ⌫ or ⌘⌫    | Discard the selected files' or chosen lines' changes, after asking |

Double-click a branch to switch to it, or a remote branch to fast-forward, merge or rebase your copy of it, or a remote's tag to move yours to it, or a file to stage or unstage it (with every other file selected). Shift-click selects a range of files, and ⌘-click adds or removes one. In a file's changes, each hunk has buttons to stage, unstage or discard it, and clicking line numbers chooses lines to stage, unstage or discard on their own: drag over them, shift-click for a range, or ⌘-click to add or take away one. Right-click **Pull** to choose fast-forward only, rebase or merge. Right-click a commit to merge it (or its branch) into yours, cherry-pick it onto your branch, make a branch from it, or push, rename or delete one of its branches.

## Opening Graft from a terminal

In Graft's settings (⌘,), choose **Terminal** and install the `graft` command. Then type `graft` in a repository to open it in Graft, or `graft some/folder`. It opens in the Graft that's already running, in a tab of its own.

- On macOS and Linux, the command goes in `~/.local/bin` if your terminal looks there, or else in `/usr/local/bin`, which may take your password.
- On Windows, it goes in `%LOCALAPPDATA%\Microsoft\WindowsApps`, and works in the Command Prompt, PowerShell and Git Bash.

Graft never replaces a `graft` command that isn't its own. To take the command away again, delete the file: the settings say where it is.

If it can't be installed, the settings also say how to set it up by hand. On a Mac, for example, add this to your `~/.zshrc`:

```sh
graft() { open -a Graft "${1:-.}"; }
```

On a Mac, you can also drop a folder on Graft's icon in the Dock.

## How it works

Graft is a [Tauri](https://tauri.app) app. Its window is HTML, CSS and JS, built with [klods](https://www.druewilding.com/klods/), and a thin layer of Rust runs `git` for it. Because it uses git itself rather than a git library, it works with any repository your git can open, with your own config, SSH keys and credentials.

It needs git 2.30 or later.

## Developing

Contributions are welcome! [CONTRIBUTING.md](CONTRIBUTING.md) says how to get started.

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

## The website

The website is in `site/`: a page made with klods-js builders (`site/page.js`), rendered to plain HTML when it's built.

```sh
npm run site:dev      # serves it while you work on it
npm run site:build    # builds it into _site
npm run screenshots   # retakes the screenshots of Graft, from made-up repositories
```
