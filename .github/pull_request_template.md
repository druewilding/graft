<!--
Thank you! The title becomes the commit, so give it a conventional commit
type, with the description starting with a capital letter:
  feat: Show tags in the branch menu
  fix: Keep the selection after a fetch
CONTRIBUTING.md has more.
-->

## What this changes

<!-- What it does, and why. "Closes #123" links the issue it fixes. -->

## Checks

- [ ] `npm test`, `npm run lint:check`, `npm run format:check` and `npm run package:lint` pass
- [ ] `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings` pass in `src-tauri`, if the Rust changed
- [ ] I've tried it in Graft (`npm run dev`)
- [ ] The website's screenshots are retaken (`npm run screenshots`), if how Graft looks changed

<!-- If it breaks something people rely on, add a line like:
BREAKING CHANGE: What changes for them. -->
