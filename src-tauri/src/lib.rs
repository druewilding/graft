//! Graft's Rust side is deliberately thin: it runs git and hands back what git
//! prints, and the window's JS makes sense of it. Using git itself, rather than
//! a git library, means SHA-1 and SHA-256 repositories both just work, along
//! with the person's own config, SSH keys, credential helpers and hooks.
//!
//! The window can only ask for the commands below, never run git with
//! arguments of its own. Paths always come after `--`, with
//! `--literal-pathspecs` so a file called `:(glob)*` is just a file, and
//! branch names, remotes and commits are checked before they reach git.

mod shell_path;
mod terminal;

use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;

use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, RunEvent};

/// Runs git in `repo`, returning what it prints, or what it complained about.
/// `input` is sent to git's standard input. Exit codes in `ok` count as
/// success as well as 0.
fn run_bytes(
    repo: &str,
    args: &[&str],
    input: Option<&str>,
    ok: &[i32],
) -> Result<Vec<u8>, String> {
    let mut child = Command::new("git")
        .arg("-C")
        .arg(repo)
        .arg("--literal-pathspecs")
        .args(args)
        // Don't take locks just to read, so Graft never gets in the way of git
        // running in a terminal at the same time
        .env("GIT_OPTIONAL_LOCKS", "0")
        // There's no terminal to ask for a password in, so fail rather than
        // wait for an answer that can't come
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Couldn't run git: {error}"))?;
    if let (Some(input), Some(mut stdin)) = (input, child.stdin.take()) {
        stdin
            .write_all(input.as_bytes())
            .map_err(|error| format!("Couldn't talk to git: {error}"))?;
    }
    let output = child
        .wait_with_output()
        .map_err(|error| format!("Couldn't run git: {error}"))?;
    let code = output.status.code().unwrap_or(-1);
    if code == 0 || ok.contains(&code) {
        Ok(output.stdout)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        } else {
            stderr
        })
    }
}

fn run(repo: &str, args: &[&str], input: Option<&str>, ok: &[i32]) -> Result<String, String> {
    run_bytes(repo, args, input, ok).map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
}

fn git(repo: &str, args: &[&str]) -> Result<String, String> {
    run(repo, args, None, &[])
}

/// Like `git`, but for questions git answers with exit code 1 for "no", such
/// as a config setting that isn't there
fn git_maybe(repo: &str, args: &[&str]) -> Result<Option<String>, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("Couldn't run git: {error}"))?;
    match output.status.code() {
        Some(0) => Ok(Some(
            String::from_utf8_lossy(&output.stdout).trim().to_string(),
        )),
        Some(1) => Ok(None),
        _ => Err(String::from_utf8_lossy(&output.stderr).trim().to_string()),
    }
}

/// Branch names and remotes reach git as arguments, so one starting with a
/// dash could be taken for an option
fn check_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.starts_with('-') || name.contains(':') {
        Err(format!("“{name}” isn't a name git can use"))
    } else {
        Ok(())
    }
}

fn check_branch(repo: &str, name: &str) -> Result<(), String> {
    check_name(name)?;
    git(repo, &["check-ref-format", "--branch", name])
        .map(|_| ())
        .map_err(|_| format!("“{name}” isn't a branch name git can use"))
}

fn check_commit(commit: &str) -> Result<(), String> {
    if !commit.is_empty() && commit.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(format!("“{commit}” isn't a commit"))
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Repo {
    root: String,
    /// sha1 or sha256
    object_format: String,
}

/// Finds the repository a folder is in
#[tauri::command]
async fn open_repo(path: String) -> Result<Repo, String> {
    let output = git(
        &path,
        &["rev-parse", "--show-toplevel", "--show-object-format"],
    )?;
    let mut lines = output.lines();
    match (lines.next(), lines.next()) {
        (Some(root), Some(object_format)) => Ok(Repo {
            root: root.to_string(),
            object_format: object_format.to_string(),
        }),
        _ => Err(format!("{path} isn't in a git repository")),
    }
}

/// An address to clone or fetch from, which git mustn't take for an option
fn check_address(url: &str) -> Result<(), String> {
    if url.is_empty() || url.starts_with('-') || url.contains(['\n', '\r']) {
        Err(format!("“{url}” isn't an address git can use"))
    } else {
        Ok(())
    }
}

/// Clones `url` into a new folder called `name` in `parent`, and returns the
/// new folder's path. It can take a while, so it runs on the thread for work
/// that waits. If it fails, git tidies away the folder it started.
#[tauri::command]
async fn clone_repo(url: String, parent: String, name: String) -> Result<String, String> {
    check_address(&url)?;
    // Nothing Windows doesn't allow either, such as "D:proj", which would
    // take the clone to another drive
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.starts_with('-')
        || name.contains(['/', '\\', ':', '<', '>', '"', '|', '?', '*'])
    {
        return Err(format!("“{name}” isn't a name a folder can have"));
    }
    let target = Path::new(&parent).join(&name);
    if target.exists() {
        return Err(format!("There's already a {name} in {parent}"));
    }
    run_waiting(parent, owned(&["clone", "--", &url, &name]), &[]).await?;
    Ok(target.to_string_lossy().into_owned())
}

/// Every commit on every branch and tag, newest first, in the format that
/// src/git/log.js reads (keep the two in step), up to LOG_LIMIT there.
///
/// Of Graft's own refs (`note_tags`), only the tags of remotes that are still
/// there. git only decorates commits with those if they're asked for, and then
/// only with what's asked for, so everything is.
#[tauri::command]
async fn log(repo: String) -> Result<String, String> {
    let mut args = owned(&["log", "--exclude=refs/graft/*", "--all"]);
    for remote in remote_names(&repo)? {
        args.push(format!("--glob={REMOTE_TAGS}/{remote}/*"));
        args.push(format!("--decorate-refs={REMOTE_TAGS}/{remote}/"));
    }
    args.extend(owned(&[
        "--decorate-refs=HEAD",
        "--decorate-refs=refs/heads/",
        "--decorate-refs=refs/remotes/",
        "--decorate-refs=refs/tags/",
        "--decorate-refs=refs/stash",
        "--topo-order",
        "--decorate=full",
        "--max-count=50000",
        "-z",
        "--format=%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ae%x1f%at%x1f%s",
    ]));
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    git(&repo, &args)
}

/// Runs git on a thread kept for work that waits, so the rings view, which
/// asks for many blames at once, never holds up the commands the rest of the
/// window is waiting for
async fn run_waiting(
    repo: String,
    args: Vec<String>,
    ok: &'static [i32],
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        run(&repo, &args, None, ok)
    })
    .await
    .map_err(|error| format!("Couldn't run git: {error}"))?
}

fn owned(args: &[&str]) -> Vec<String> {
    args.iter().map(|arg| arg.to_string()).collect()
}

/// Each text file in the last commit and how many lines it has, for the rings
/// view, which src/git/blame.js reads. Exit code 1 means there are none.
#[tauri::command]
async fn text_files(repo: String) -> Result<String, String> {
    let args = owned(&["grep", "--no-color", "-z", "-I", "-c", "-e", "", "HEAD"]);
    run_waiting(repo, args, &[1]).await
}

/// Every file in the last commit, with its blob, which src/git/blame.js reads,
/// so the rings view only reads again the files that have changed
#[tauri::command]
async fn tree(repo: String) -> Result<String, String> {
    run_waiting(repo, owned(&["ls-tree", "-r", "-z", "HEAD"]), &[]).await
}

/// Which commit wrote each line of a file, as of the last commit, which
/// src/git/blame.js reads
#[tauri::command]
async fn blame(repo: String, path: String) -> Result<String, String> {
    let mut args = owned(&["blame", "--incremental", "HEAD", "--"]);
    args.push(path);
    run_waiting(repo, args, &[]).await
}

/// The current branch and every changed file, which src/git/status.js reads
#[tauri::command]
async fn status(repo: String) -> Result<String, String> {
    git(
        &repo,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "--untracked-files=all",
            "-z",
        ],
    )
}

/// The remotes and their addresses, which src/git/remotes.js reads
#[tauri::command]
async fn remotes(repo: String) -> Result<String, String> {
    git(&repo, &["remote", "--verbose"])
}

/// Adds a remote. Fetching from it is a separate step (`fetch`), so a fetch
/// that fails doesn't look as if the remote wasn't added.
#[tauri::command]
async fn add_remote(repo: String, name: String, url: String) -> Result<(), String> {
    check_name(&name)?;
    check_address(&url)?;
    git(&repo, &["remote", "add", "--", &name, &url]).map(|_| ())
}

/// Every `graft.forge` setting in git's config, saying which kind of site a
/// server is ("github" or "gitlab"), like "graft.https://git.example.com.forge
/// gitlab", one a line, which src/git/remotes.js reads; nothing if there are none
#[tauri::command]
async fn forge_settings(repo: String) -> Result<String, String> {
    let settings = git_maybe(&repo, &["config", "--get-regexp", r"^graft\.(.*\.)?forge$"])?;
    Ok(settings.unwrap_or_default())
}

/// An empty tree, whose hash depends on whether the repository uses SHA-1 or
/// SHA-256
fn empty_tree(repo: &str) -> Result<String, String> {
    run(
        repo,
        &["hash-object", "-t", "tree", "--stdin"],
        Some(""),
        &[],
    )
    .map(|hash| hash.trim().to_string())
}

/// What amending compares the staged files with: the commit before the last
/// one, or nothing, when the last commit is the first
fn amend_base(repo: &str) -> Result<String, String> {
    match git_maybe(repo, &["rev-parse", "--verify", "--quiet", "HEAD^"])? {
        Some(parent) => Ok(parent),
        None => empty_tree(repo),
    }
}

/// The staged files while amending: everything the last commit changed, as
/// well as what's staged since, as `--name-status -z`
#[tauri::command]
async fn amend_staged(repo: String) -> Result<String, String> {
    let base = amend_base(&repo)?;
    git(
        &repo,
        &["diff", "--cached", "-z", "-M", "--name-status", &base],
    )
}

/// How the working tree's diffs are asked for, whatever the user's settings,
/// since src/git/patch.js makes patches from them for `git apply`: a/ and b/
/// before the paths, a space before every line of context, even an empty one,
/// and the file's own text, never one converted for showing.
const PATCHABLE: [&str; 8] = [
    "-c",
    "diff.suppressBlankEmpty=false",
    "diff",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--src-prefix=a/",
    "--dst-prefix=b/",
];

/// One file's changes in the working tree: staged ones, unstaged ones, or the
/// whole of a new file. While amending, staged changes include the last
/// commit's.
#[tauri::command]
async fn diff(
    repo: String,
    path: String,
    staged: bool,
    untracked: bool,
    amend: bool,
) -> Result<String, String> {
    if untracked {
        // Exits with 1 when the files differ, which a new file always does
        let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
        let mut args = PATCHABLE.to_vec();
        args.extend(["--no-index", "--", null, &path]);
        return run(&repo, &args, None, &[1]);
    }
    let base;
    let mut args = PATCHABLE.to_vec();
    if staged {
        args.push("--cached");
        if amend {
            base = amend_base(&repo)?;
            args.push(&base);
        }
    }
    args.extend(["--", &path]);
    git(&repo, &args)
}

/// A commit's details, in the format src/git/commit.js reads
#[tauri::command]
async fn commit_info(repo: String, commit: String) -> Result<String, String> {
    check_commit(&commit)?;
    git(
        &repo,
        &[
            "show",
            "--no-patch",
            "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ce%x1f%ct%x1f%B",
            &commit,
        ],
    )
}

/// The files a commit changed, compared with its first parent (or with nothing,
/// for the first commit), as `--name-status -z`
#[tauri::command]
async fn commit_files(
    repo: String,
    commit: String,
    parent: Option<String>,
) -> Result<String, String> {
    check_commit(&commit)?;
    let mut args = vec!["diff-tree", "-r", "-z", "-M", "--name-status"];
    match &parent {
        Some(parent) => {
            check_commit(parent)?;
            args.extend([parent.as_str(), &commit]);
        }
        None => args.extend(["--root", "--no-commit-id", &commit]),
    }
    git(&repo, &args)
}

/// One file's changes in a commit. A renamed file needs its old path too, so
/// git can match the two up.
#[tauri::command]
async fn commit_diff(
    repo: String,
    commit: String,
    parent: Option<String>,
    path: String,
    old_path: Option<String>,
) -> Result<String, String> {
    check_commit(&commit)?;
    let mut args = vec!["diff", "--no-color", "--no-ext-diff", "-M"];
    let root;
    match &parent {
        Some(parent) => {
            check_commit(parent)?;
            args.extend([parent.as_str(), &commit]);
        }
        None => {
            // Compare the first commit with an empty tree
            root = empty_tree(&repo)?;
            args.extend([root.as_str(), &commit]);
        }
    }
    args.push("--");
    if let Some(old_path) = &old_path {
        args.push(old_path);
    }
    args.push(&path);
    git(&repo, &args)
}

/// A file's bytes, for showing images: from a commit, from the index (staged),
/// or from the working tree
#[tauri::command]
async fn file_bytes(repo: String, source: String, path: String) -> Result<Response, String> {
    let bytes = match source.as_str() {
        "working" => {
            let root = Path::new(&repo)
                .canonicalize()
                .map_err(|error| error.to_string())?;
            let file = root
                .join(&path)
                .canonicalize()
                .map_err(|error| error.to_string())?;
            // Never read outside the repository
            if !file.starts_with(&root) {
                return Err(format!("{path} isn't in the repository"));
            }
            std::fs::read(file).map_err(|error| error.to_string())?
        }
        "index" => run_bytes(&repo, &["cat-file", "blob", &format!(":{path}")], None, &[])?,
        "HEAD" => run_bytes(
            &repo,
            &["cat-file", "blob", &format!("HEAD:{path}")],
            None,
            &[],
        )?,
        commit => {
            check_commit(commit)?;
            run_bytes(
                &repo,
                &["cat-file", "blob", &format!("{commit}:{path}")],
                None,
                &[],
            )?
        }
    };
    Ok(Response::new(bytes))
}

#[tauri::command]
async fn stage(repo: String, paths: Vec<String>) -> Result<(), String> {
    let mut args = vec!["add", "--all", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Stages or unstages part of a file. The patch, which the window makes from a
/// diff it was given (src/git/patch.js), goes through standard input. Unstaging
/// takes it back off the index, so it's applied in reverse.
#[tauri::command]
async fn apply_patch(repo: String, patch: String, reverse: bool) -> Result<(), String> {
    let mut args = vec!["apply", "--cached", "--whitespace=nowarn"];
    if reverse {
        args.push("--reverse");
    }
    args.push("-");
    run(&repo, &args, Some(&patch), &[]).map(|_| ())
}

/// Throws away part of a file's unstaged changes, for good. The patch, made
/// from the unstaged diff as for `apply_patch`, comes back off the working
/// tree, leaving those lines as they're staged.
#[tauri::command]
async fn discard_patch(repo: String, patch: String) -> Result<(), String> {
    run(
        &repo,
        &["apply", "--reverse", "--whitespace=nowarn", "-"],
        Some(&patch),
        &[],
    )
    .map(|_| ())
}

/// Stashes the changes to some files, staged or not and new ones too, with a
/// message, or git's own when it's empty
#[tauri::command]
async fn stash_files(repo: String, paths: Vec<String>, message: String) -> Result<(), String> {
    let mut args = vec!["stash", "push", "--include-untracked"];
    if !message.is_empty() {
        args.extend(["--message", &message]);
    }
    args.push("--");
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Deletes a stash
#[tauri::command]
async fn drop_stash(repo: String, commit: String) -> Result<String, String> {
    let name = stash_named(&repo, &commit)?;
    git(&repo, &["stash", "drop", &name])
}

/// Puts a stash's changes back in the working tree, and with `pop`, deletes
/// it once they're back. Git refuses if they'd overwrite changes you haven't
/// committed; if they clash with what's there, it marks the clashes and keeps
/// the stash, even when popping.
#[tauri::command]
async fn apply_stash(repo: String, commit: String, pop: bool) -> Result<String, String> {
    let name = stash_named(&repo, &commit)?;
    git(&repo, &["stash", if pop { "pop" } else { "apply" }, &name])
}

/// A stash's name (stash@{n}), found by its commit rather than trusting a
/// place in the list, so a stash made or dropped since the window last
/// looked can't make it act on the wrong one
fn stash_named(repo: &str, commit: &str) -> Result<String, String> {
    check_commit(commit)?;
    let list = git(repo, &["stash", "list", "--format=%H"])?;
    let place = list
        .lines()
        .position(|hash| hash == commit)
        .ok_or("That stash isn't there any more")?;
    Ok(format!("stash@{{{place}}}"))
}

/// `reset` rather than `restore --staged`, which can't unstage before the
/// first commit. While amending, it unstages back to the commit before the
/// last one, so the files come out of the amended commit.
#[tauri::command]
async fn unstage(repo: String, paths: Vec<String>, amend: bool) -> Result<(), String> {
    let base = if amend {
        Some(amend_base(&repo)?)
    } else {
        None
    };
    let mut args = vec!["reset", "--quiet"];
    if let Some(base) = &base {
        args.push(base);
    }
    args.push("--");
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Throws away changes to some files, for good. Unstaged, the files go back to
/// what's staged. Staged, they go back to the last commit, staged changes and
/// unstaged ones too, and a new file is deleted. Before the first commit,
/// that's the empty tree, which git knows without it being stored.
#[tauri::command]
async fn discard(repo: String, paths: Vec<String>, staged: bool) -> Result<(), String> {
    let source = if staged {
        Some(
            match git_maybe(&repo, &["rev-parse", "--verify", "--quiet", "HEAD"])? {
                Some(head) => head,
                None => empty_tree(&repo)?,
            },
        )
    } else {
        None
    };
    let source_arg = source.map(|source| format!("--source={source}"));
    let mut args = vec!["restore"];
    if let Some(source_arg) = &source_arg {
        args.extend([source_arg.as_str(), "--staged"]);
    }
    args.extend(["--worktree", "--"]);
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Deletes new files that git doesn't know about yet
#[tauri::command]
async fn clean(repo: String, paths: Vec<String>) -> Result<(), String> {
    let mut args = vec!["clean", "--force", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Commits what's staged. The message goes through standard input, so it can
/// say anything. Hooks run as they would in a terminal. With `amend`, it
/// replaces the last commit instead, with what's staged added to it.
#[tauri::command]
async fn commit(repo: String, message: String, amend: bool) -> Result<String, String> {
    let mut args = vec!["commit", "--file=-"];
    if amend {
        args.push("--amend");
    }
    run(&repo, &args, Some(&message), &[])
}

/// Makes a branch at `start`, and switches to it if asked
#[tauri::command]
async fn create_branch(
    repo: String,
    name: String,
    start: String,
    switch: bool,
) -> Result<(), String> {
    check_branch(&repo, &name)?;
    check_commit(&start)?;
    if switch {
        git(&repo, &["switch", "--create", &name, &start])
    } else {
        git(&repo, &["branch", &name, &start])
    }
    .map(|_| ())
}

/// Deletes a local branch. Without `force`, git refuses if the branch has
/// commits that aren't merged into its upstream (or HEAD); with it, git deletes
/// it anyway. Returns git's message, which says which commit it was on.
#[tauri::command]
async fn delete_branch(repo: String, name: String, force: bool) -> Result<String, String> {
    check_branch(&repo, &name)?;
    let mut args = vec!["branch", "--delete"];
    if force {
        args.push("--force");
    }
    args.push(&name);
    git(&repo, &args)
}

/// Renames a local branch. Git refuses if there's already a branch with the
/// new name. It goes on tracking the same remote branch, which keeps its name.
#[tauri::command]
async fn rename_branch(repo: String, name: String, new_name: String) -> Result<(), String> {
    check_branch(&repo, &name)?;
    check_branch(&repo, &new_name)?;
    git(&repo, &["branch", "--move", &name, &new_name]).map(|_| ())
}

/// The remote branch a local branch tracks, as its remote's name and its
/// full name there ("origin\x1frefs/heads/main"), or nothing
#[tauri::command]
async fn branch_upstream(repo: String, name: String) -> Result<String, String> {
    check_branch(&repo, &name)?;
    let format = "--format=%(upstream:remotename)%1f%(upstream:remoteref)";
    git(
        &repo,
        &["for-each-ref", format, &format!("refs/heads/{name}")],
    )
}

/// Every local and remote branch, one full name a line, which
/// src/git/branches.js reads
#[tauri::command]
async fn branches(repo: String) -> Result<String, String> {
    git(
        &repo,
        &[
            "for-each-ref",
            "--format=%(refname)",
            "refs/heads",
            "refs/remotes",
        ],
    )
}

/// Deletes a branch from a remote, for everyone who uses it, and with it the
/// remote branch here
#[tauri::command]
async fn delete_remote_branch(repo: String, remote: String, branch: String) -> Result<(), String> {
    check_name(&remote)?;
    check_branch(&repo, &branch)?;
    git(&repo, &["push", &remote, &format!(":refs/heads/{branch}")]).map(|_| ())
}

/// Runs `steps` with any uncommitted changes put aside in a stash, then brings
/// them back: so switching branches, or updating one, works whatever you're
/// in the middle of. Resolves to whether there were changes to carry.
///
/// If the changes clash with what came in, git marks the clashes in the files
/// and keeps the stash, so nothing is lost, and the error says so.
fn carrying_changes(
    repo: &str,
    what: &str,
    steps: impl FnOnce() -> Result<(), String>,
) -> Result<bool, String> {
    if git(repo, &["status", "--porcelain"])?.trim().is_empty() {
        return steps().map(|_| false);
    }
    let name = format!("Graft: your changes, while {what}");
    git(
        repo,
        &["stash", "push", "--include-untracked", "--message", &name],
    )?;
    // Bring them back whether or not the steps worked
    let done = steps();
    let back = git(repo, &["stash", "pop"]);
    match (done, back) {
        (Ok(()), Ok(_)) => Ok(true),
        (Err(error), Ok(_)) => Err(error),
        (done, Err(error)) => Err(format!(
            "{}Some of your changes clash with what came in. Git has marked the clashes in the files, and kept a copy of your changes in the stash \"{name}\".\n\n{error}",
            done.err().map(|e| format!("{e}\n\n")).unwrap_or_default()
        )),
    }
}

/// Switches to a local branch, or makes a local branch to track a remote one,
/// bringing any uncommitted changes along
#[tauri::command]
async fn switch_branch(repo: String, name: String, remote: bool) -> Result<bool, String> {
    check_name(&name)?;
    carrying_changes(&repo, &format!("switching to {name}"), || {
        if remote {
            git(&repo, &["switch", "--track", &name])
        } else {
            git(&repo, &["switch", &name])
        }
        .map(|_| ())
    })
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Pushed {
    remote: String,
    /// The branch on the remote, like refs/heads/main
    remote_branch: String,
}

/// Pushes a local branch to a branch of the same name on `remote`. If it
/// doesn't track that one yet, it does from then on. (A branch that tracks one
/// with another name, as one made from origin/main does, isn't pushed there,
/// as git's own push wouldn't: that would put its commits straight onto main.)
///
/// With `force`, it replaces the remote branch even if that has commits this
/// one doesn't, as after amending or rebasing. Only if they're commits this
/// repository has seen, though: anything pushed there since the last fetch
/// stops it (`--force-with-lease --force-if-includes`). With `tags`, every tag
/// goes too.
#[tauri::command]
async fn push(
    repo: String,
    branch: String,
    remote: String,
    force: bool,
    tags: bool,
) -> Result<Pushed, String> {
    check_branch(&repo, &branch)?;
    check_name(&remote)?;
    let local = format!("refs/heads/{branch}");
    let tracked_remote = git_maybe(
        &repo,
        &["config", "--get", &format!("branch.{branch}.remote")],
    )?;
    let tracked_branch = git_maybe(
        &repo,
        &["config", "--get", &format!("branch.{branch}.merge")],
    )?;
    let tracks_it =
        tracked_remote.as_deref() == Some(&remote) && tracked_branch.as_deref() == Some(&local);

    let refspec = format!("{local}:{local}");
    let mut args = vec!["push", "--porcelain"];
    if !tracks_it {
        args.push("--set-upstream");
    }
    if force {
        args.extend(["--force-with-lease", "--force-if-includes"]);
    }
    // Notes where the remote's tags are now, as fetching does
    let keep_tags = keep_tags(&remote);
    if tags {
        args.push("--tags");
        args.splice(0..0, ["-c", keep_tags.as_str()]);
    }
    args.extend([remote.as_str(), &refspec]);
    git(&repo, &args)?;
    Ok(Pushed {
        remote,
        remote_branch: local,
    })
}

#[derive(serde::Serialize)]
struct Comparison {
    /// Commits on the local branch that the remote branch hasn't got
    ahead: u32,
    /// Commits on the remote branch that the local branch hasn't got
    behind: u32,
}

/// How a local branch compares with a remote branch, or nothing if there's
/// no local branch of that name
#[tauri::command]
async fn compare_branch(
    repo: String,
    branch: String,
    remote_branch: String,
) -> Result<Option<Comparison>, String> {
    check_branch(&repo, &branch)?;
    check_name(&remote_branch)?;
    let local = format!("refs/heads/{branch}");
    if git_maybe(&repo, &["rev-parse", "--verify", "--quiet", &local])?.is_none() {
        return Ok(None);
    }
    let counts = git(
        &repo,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("{local}...refs/remotes/{remote_branch}"),
        ],
    )?;
    let mut counts = counts.split_whitespace().map(|n| n.parse().unwrap_or(0));
    Ok(Some(Comparison {
        ahead: counts.next().unwrap_or(0),
        behind: counts.next().unwrap_or(0),
    }))
}

/// Brings a local branch up to date with a remote branch. `how` is
/// "fast-forward", "merge" or "rebase", after switching to the branch if
/// `switch`; or "switch" to only switch to it. Uncommitted changes come along.
#[tauri::command]
async fn update_branch(
    repo: String,
    branch: String,
    remote_branch: String,
    how: String,
    switch: bool,
) -> Result<bool, String> {
    check_branch(&repo, &branch)?;
    check_name(&remote_branch)?;
    if !["switch", "fast-forward", "merge", "rebase"].contains(&how.as_str()) {
        return Err(format!("“{how}” isn't a way to update a branch"));
    }
    let remote = format!("refs/remotes/{remote_branch}");
    carrying_changes(&repo, &format!("updating {branch}"), || {
        if switch || how == "switch" {
            git(&repo, &["switch", &branch])?;
        }
        match how.as_str() {
            "fast-forward" => git(&repo, &["merge", "--ff-only", &remote]),
            // There's no terminal to edit the merge message in, so use git's own
            "merge" => git(&repo, &["merge", "--no-edit", &remote]),
            "rebase" => git(&repo, &["rebase", &remote]),
            _ => Ok(String::new()),
        }
        .map(|_| ())
    })
}

/// Where Graft keeps each remote's tags, as refs/graft/tags/<remote>/<tag>,
/// since git itself doesn't keep track of where they are
const REMOTE_TAGS: &str = "refs/graft/tags";

/// Where your tags and the remotes' were last the same: a ref to a blob, which
/// src/git/tags.js writes and reads
const AGREED_TAGS: &str = "refs/graft/agreed";

/// For a push to note where it leaves the remote's tags, as it does for
/// branches. It's only given to that command (`-c`), never saved in the config.
fn keep_tags(remote: &str) -> String {
    format!("remote.{remote}.fetch=+refs/tags/*:{REMOTE_TAGS}/{remote}/*")
}

fn remote_names(repo: &str) -> Result<Vec<String>, String> {
    Ok(git(repo, &["remote"])?.lines().map(String::from).collect())
}

fn remote_setting(repo: &str, remote: &str, name: &str) -> Result<Option<String>, String> {
    git_maybe(
        repo,
        &["config", "--get", &format!("remote.{remote}.{name}")],
    )
}

/// Whether a remote is left out of fetching from every remote, as
/// `git fetch --all` would
fn skipped(repo: &str, remote: &str) -> Result<bool, String> {
    for name in ["skipFetchAll", "skipDefaultUpdate"] {
        let key = format!("remote.{remote}.{name}");
        if git_maybe(repo, &["config", "--type=bool", "--get", &key])?.as_deref() == Some("true") {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Fetches from one remote, or from every remote when `remote` is empty, and
/// forgets remote branches that have been deleted there. Also notes where the
/// remotes have the tags you have (`note_tags`); yours stay where they are,
/// until `move_tags`. One remote that can't be reached doesn't stop the rest.
#[tauri::command]
async fn fetch(repo: String, remote: String) -> Result<(), String> {
    let remotes = remote_names(&repo)?;
    forget_tags(&repo, &remotes)?;
    if !remote.is_empty() {
        check_name(&remote)?;
        return fetch_one(&repo, &remote, &remotes);
    }
    let mut errors = Vec::new();
    for remote in &remotes {
        if skipped(&repo, remote)? {
            continue;
        }
        if let Err(error) = fetch_one(&repo, remote, &remotes) {
            errors.push(format!("{remote}: {error}"));
        }
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join("\n\n"))
    }
}

fn fetch_one(repo: &str, remote: &str, remotes: &[String]) -> Result<(), String> {
    git(repo, &["fetch", "--prune", "--", remote])?;
    note_tags(repo, remote, remotes)
}

/// Notes where a remote has the tags that you have too, as refs of Graft's own
/// (REMOTE_TAGS), and forgets the ones it hasn't got any more.
///
/// Only those: git copies any tag on a commit you have into your own tags the
/// next time it fetches, so getting them all would give you every tag of a
/// fork. A remote set to fetch no tags is left alone.
fn note_tags(repo: &str, remote: &str, remotes: &[String]) -> Result<(), String> {
    let noted: HashMap<String, String> = refs_in(repo, REMOTE_TAGS)?
        .into_iter()
        .filter(|(name, _)| owner(name, remotes) == Some(remote))
        .map(|(name, object)| (name[remote.len() + 1..].to_string(), object))
        .collect();
    let mut theirs = HashMap::new();
    if remote_setting(repo, remote, "tagOpt")?.as_deref() != Some("--no-tags") {
        let yours = refs_in(repo, "refs/tags")?;
        if !yours.is_empty() {
            let listed = git(repo, &["ls-remote", "--tags", "--", remote])?;
            for line in listed.lines() {
                // An annotated tag's commit is listed too, as "v1^{}", which
                // is never the name of a tag
                if let Some((object, name)) = line.split_once("\trefs/tags/")
                    && yours.contains_key(name)
                {
                    theirs.insert(name.to_string(), object.to_string());
                }
            }
        }
    }

    let gone: String = noted
        .keys()
        .filter(|name| !theirs.contains_key(*name))
        .map(|name| format!("delete {REMOTE_TAGS}/{remote}/{name}\n"))
        .collect();
    if !gone.is_empty() {
        run(repo, &["update-ref", "--stdin"], Some(&gone), &[])?;
    }
    let moved: String = theirs
        .iter()
        .filter(|(name, object)| noted.get(*name) != Some(object))
        .map(|(name, _)| format!("+refs/tags/{name}:{REMOTE_TAGS}/{remote}/{name}\n"))
        .collect();
    if !moved.is_empty() {
        // Through standard input, since there may be thousands
        let args = [
            "fetch",
            "--no-tags",
            "--no-prune",
            "--no-recurse-submodules",
            "--no-write-fetch-head",
            "--stdin",
            "--",
            remote,
        ];
        run(repo, &args, Some(&moved), &[])?;
    }
    Ok(())
}

/// The refs in a folder of them, by their names in it, with what each points to
fn refs_in(repo: &str, folder: &str) -> Result<HashMap<String, String>, String> {
    let refs = git(
        repo,
        &["for-each-ref", "--format=%(objectname) %(refname)", folder],
    )?;
    Ok(refs
        .lines()
        .filter_map(|line| line.split_once(' '))
        .map(|(object, name)| (name[folder.len() + 1..].to_string(), object.to_string()))
        .collect())
}

/// Which remote a name like "origin/v1" belongs to: the longest that fits,
/// since remotes can have slashes in their names too
fn owner<'a>(name: &str, remotes: &'a [String]) -> Option<&'a str> {
    remotes
        .iter()
        .filter(|remote| {
            name.strip_prefix(remote.as_str())
                .is_some_and(|rest| rest.starts_with('/'))
        })
        .max_by_key(|remote| remote.len())
        .map(String::as_str)
}

/// Forgets the tags of remotes that aren't there any more, which git only does
/// for their branches
fn forget_tags(repo: &str, remotes: &[String]) -> Result<(), String> {
    let gone: String = refs_in(repo, REMOTE_TAGS)?
        .keys()
        .filter(|name| owner(name, remotes).is_none())
        .map(|name| format!("delete {REMOTE_TAGS}/{name}\n"))
        .collect();
    if gone.is_empty() {
        return Ok(());
    }
    run(repo, &["update-ref", "--stdin"], Some(&gone), &[]).map(|_| ())
}

/// Where your tags and the remotes' were last the same, as `keep_agreed_tags`
/// was given it, or nothing
#[tauri::command]
async fn agreed_tags(repo: String) -> Result<String, String> {
    match git_maybe(&repo, &["rev-parse", "--verify", "--quiet", AGREED_TAGS])? {
        Some(blob) => git(&repo, &["cat-file", "blob", &blob]),
        None => Ok(String::new()),
    }
}

/// Keeps where your tags and the remotes' were last the same, in the
/// repository, so it's there however Graft is closed
#[tauri::command]
async fn keep_agreed_tags(repo: String, text: String) -> Result<(), String> {
    let blob = run(&repo, &["hash-object", "-w", "--stdin"], Some(&text), &[])?;
    git(&repo, &["update-ref", AGREED_TAGS, blob.trim()]).map(|_| ())
}

/// Every tag, yours and the remotes' (`note_tags`), with the object each
/// points to and the commit behind an annotated one, which src/git/tags.js reads
#[tauri::command]
async fn tag_refs(repo: String) -> Result<String, String> {
    git(
        &repo,
        &[
            "for-each-ref",
            "--format=%(refname)%1f%(objectname)%1f%(*objectname)",
            "refs/tags",
            REMOTE_TAGS,
        ],
    )
}

#[derive(serde::Deserialize)]
struct TagMove {
    name: String,
    from: String,
    to: String,
    /// Only if it would move forwards, to a commit that comes after its own
    forward: bool,
}

#[derive(Default, serde::Serialize)]
struct TagsMoved {
    moved: Vec<String>,
    /// The names of those git couldn't move
    failed: Vec<String>,
}

/// Moves your tags to where a remote has them (tagsToMove in src/git/tags.js).
/// One that's no longer at `from` fails, so a tag moved in a terminal meanwhile
/// isn't lost, and doesn't stop the others.
#[tauri::command]
async fn move_tags(repo: String, tags: Vec<TagMove>) -> Result<TagsMoved, String> {
    let mut done = TagsMoved::default();
    for TagMove {
        name,
        from,
        to,
        forward,
    } in tags
    {
        check_commit(&from)?;
        check_commit(&to)?;
        // A tag can be on something other than a commit, which git has no
        // answer for, so that one stays too
        let ahead = || {
            matches!(
                git_maybe(&repo, &["merge-base", "--is-ancestor", &from, &to]),
                Ok(Some(_))
            )
        };
        if forward && !ahead() {
            continue;
        }
        let tag = format!("refs/tags/{name}");
        match git(&repo, &["update-ref", &tag, &to, &from]) {
            Ok(_) => done.moved.push(name),
            Err(_) => done.failed.push(name),
        }
    }
    Ok(done)
}

/// Merges a branch, remote branch or commit into the current branch. `mode`
/// is "default" for the person's own settings (merge.ff), or "no-ff" to always
/// make a merge commit, or "ff-only". Uncommitted changes are put aside and
/// brought back after. Returns "merged", or "conflicts" when git stopped for
/// them to be fixed, which isn't a failure: the merge goes on until the fixed
/// files are committed, or it's aborted.
#[tauri::command]
async fn merge(repo: String, what: String, mode: String) -> Result<String, String> {
    check_name(&what)?;
    let how: &[&str] = match mode.as_str() {
        "default" => &[],
        "no-ff" => &["--no-ff"],
        "ff-only" => &["--ff-only"],
        _ => return Err(format!("“{mode}” isn't a way to merge")),
    };
    // There's no terminal to edit the merge message in, so use git's own
    let mut args = vec!["merge", "--autostash", "--no-edit"];
    args.extend(how);
    args.push(&what);
    match git(&repo, &args) {
        Ok(_) => Ok("merged".to_string()),
        Err(error) => match merge_head(&repo)? {
            Some(_) => Ok("conflicts".to_string()),
            None => Err(error),
        },
    }
}

fn merge_head(repo: &str) -> Result<Option<String>, String> {
    git_maybe(repo, &["rev-parse", "--quiet", "--verify", "MERGE_HEAD"])
}

fn cherry_pick_head(repo: &str) -> Result<Option<String>, String> {
    git_maybe(
        repo,
        &["rev-parse", "--quiet", "--verify", "CHERRY_PICK_HEAD"],
    )
}

/// While a merge or a cherry-pick is waiting for its conflicts to be fixed,
/// which one ("merge" or "cherry-pick") on the first line, then the message
/// git has written for its commit (with lines starting with # to leave out);
/// otherwise nothing
#[tauri::command]
async fn in_progress(repo: String) -> Result<Option<String>, String> {
    let kind = if merge_head(&repo)?.is_some() {
        "merge"
    } else if cherry_pick_head(&repo)?.is_some() {
        "cherry-pick"
    } else {
        return Ok(None);
    };
    let path = git(&repo, &["rev-parse", "--git-path", "MERGE_MSG"])?;
    // Relative to the repository, unless git gave a whole path
    let path = Path::new(&repo).join(path.trim());
    let message = std::fs::read_to_string(path).unwrap_or_default();
    Ok(Some(format!("{kind}\n{message}")))
}

/// Gives up on a merge that stopped for conflicts, putting everything back as
/// it was before, uncommitted changes too
#[tauri::command]
async fn merge_abort(repo: String) -> Result<(), String> {
    git(&repo, &["merge", "--abort"]).map(|_| ())
}

/// Copies a commit onto the current branch, as a new commit with the same
/// changes, message and author. Returns "picked"; "conflicts" when it stopped
/// for them, and committing finishes it; or "empty" when it stopped with
/// nothing to commit, because the changes are on the branch already.
///
/// Refusing to start because one is already in progress would look like
/// stopping, so that's checked first.
#[tauri::command]
async fn cherry_pick(repo: String, commit: String) -> Result<String, String> {
    check_commit(&commit)?;
    if merge_head(&repo)?.is_some() || cherry_pick_head(&repo)?.is_some() {
        return Err("Finish or abort the merge or cherry-pick that's waiting first".to_string());
    }
    match git(&repo, &["cherry-pick", &commit]) {
        Ok(_) => Ok("picked".to_string()),
        Err(error) => {
            if cherry_pick_head(&repo)?.is_none() {
                return Err(error);
            }
            // Exits with 1 when something's staged, which may be every
            // conflict fixed already by rerere, and git_maybe reads that as
            // None. Conflicted files aren't staged, so they're asked about too.
            let staged = git_maybe(&repo, &["diff", "--cached", "--quiet"])?.is_none();
            let unmerged = !git(&repo, &["ls-files", "--unmerged"])?.trim().is_empty();
            Ok(if staged || unmerged {
                "conflicts"
            } else {
                "empty"
            }
            .to_string())
        }
    }
}

/// Gives up on a cherry-pick that stopped for conflicts
#[tauri::command]
async fn cherry_pick_abort(repo: String) -> Result<(), String> {
    git(&repo, &["cherry-pick", "--abort"]).map(|_| ())
}

/// Pulls a remote branch into the current branch. `mode` is "default" for the
/// person's own settings (pull.rebase and pull.ff), or "ff-only", "rebase" or
/// "merge".
#[tauri::command]
async fn pull(
    repo: String,
    mode: String,
    remote: String,
    branch: String,
) -> Result<String, String> {
    check_name(&remote)?;
    check_name(&branch)?;
    let how: &[&str] = match mode.as_str() {
        "default" => &[],
        "ff-only" => &["--ff-only"],
        "rebase" => &["--rebase"],
        // There's no terminal to edit the merge message in, so use git's own
        "merge" => &["--no-rebase", "--no-edit"],
        _ => return Err(format!("“{mode}” isn't a way to pull")),
    };
    // Put uncommitted changes aside while pulling, and bring them back after
    let mut args = vec!["pull", "--autostash"];
    args.extend(how);
    let refspec = format!("refs/heads/{branch}");
    args.extend([remote.as_str(), &refspec]);
    git(&repo, &args)
}

/// Folders Graft has been asked to open, by the `graft` command in a terminal
/// (terminal.rs) or by dropping one on its Dock icon, kept until the window
/// takes them. They can arrive before the window has loaded.
#[derive(Default)]
struct Opened(Mutex<Vec<String>>);

/// Hands over the folders waiting to be opened, once each
#[tauri::command]
fn opened_folders(opened: tauri::State<Opened>) -> Vec<String> {
    std::mem::take(&mut *opened.0.lock().unwrap())
}

fn ask_for(app: &AppHandle, folders: Vec<String>) {
    if folders.is_empty() {
        return;
    }
    app.state::<Opened>().0.lock().unwrap().extend(folders);
    // Tells the window to come and get them
    let _ = app.emit("opened", ());
}

/// A Mac hands folders to the Graft that's open, or opens it with them
#[cfg(target_os = "macos")]
fn on_event(app: &AppHandle, event: RunEvent) {
    if let RunEvent::Opened { urls } = event {
        let folders = urls
            .iter()
            .filter_map(|url| url.to_file_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
            .collect();
        ask_for(app, folders);
    }
}

#[cfg(not(target_os = "macos"))]
fn on_event(_app: &AppHandle, _event: RunEvent) {}

/// Windows and Linux start Graft again with the folders as its arguments,
/// after the app's own name. `cwd` is where it was started.
#[cfg(not(target_os = "macos"))]
fn folders_in(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|arg| !arg.is_empty() && !arg.starts_with('-'))
        // Going through its components tidies away a `.` at the end
        .map(|arg| cwd.join(arg).components().collect::<PathBuf>())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

/// Keeps to one Graft on Windows and Linux, as a Mac does: a second one hands
/// its folders to the first and closes. Not while developing, or `npm run dev`
/// would only bring the installed Graft forward.
#[cfg(not(target_os = "macos"))]
fn one_graft(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    if tauri::is_dev() {
        return builder;
    }
    builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        ask_for(app, folders_in(args, Path::new(&cwd)));
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }))
}

#[cfg(target_os = "macos")]
fn one_graft(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
}

/// The folders this Graft was started with. A Mac sends an event for them
/// instead.
#[cfg(not(target_os = "macos"))]
fn started_with(app: &AppHandle) -> Vec<String> {
    // Updating starts Graft again with the arguments it had the first time,
    // perhaps long ago, so they aren't asking for anything now
    if just_updated(app) {
        return Vec::new();
    }
    let args = std::env::args_os().map(|arg| arg.to_string_lossy().into_owned());
    folders_in(args, &std::env::current_dir().unwrap_or_default())
}

#[cfg(target_os = "macos")]
fn started_with(_app: &AppHandle) -> Vec<String> {
    Vec::new()
}

/// A file that's there while Graft restarts to update. It's a file because the
/// Windows installer closes Graft before the window could save anything.
fn updating_note(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_cache_dir().ok()?.join("updating"))
}

/// Says that Graft is about to restart to update, or that it isn't after all
#[tauri::command]
fn updating(app: AppHandle, now: bool) {
    let Some(note) = updating_note(&app) else {
        return;
    };
    // Without it, the worst that happens is that a folder opens again
    let _ = if now {
        note.parent()
            .map_or(Ok(()), std::fs::create_dir_all)
            .and_then(|()| std::fs::write(&note, ""))
    } else {
        std::fs::remove_file(&note)
    };
}

/// Takes the note away, so it only counts once, and not at all if it's old:
/// then the update never finished
#[cfg(not(target_os = "macos"))]
fn just_updated(app: &AppHandle) -> bool {
    let Some(note) = updating_note(app) else {
        return false;
    };
    let recent = std::fs::metadata(&note)
        .and_then(|file| file.modified())
        .is_ok_and(|then| {
            then.elapsed()
                .is_ok_and(|age| age < std::time::Duration::from_secs(600))
        });
    let _ = std::fs::remove_file(&note);
    recent
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run_app() {
    shell_path::use_login_shell_path();
    // First of all the plugins, so a second Graft closes before it does anything
    one_graft(tauri::Builder::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Check for updates: see plugins.updater in tauri.conf.json
        .plugin(tauri_plugin_updater::Builder::new().build())
        // To restart after updating
        .plugin(tauri_plugin_process::init())
        .manage(Opened::default())
        // Only the Graft that stays gets this far, not a second one
        .setup(|app| {
            ask_for(app.handle(), started_with(app.handle()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            opened_folders,
            updating,
            terminal::terminal_command,
            terminal::install_terminal_command,
            open_repo,
            clone_repo,
            log,
            text_files,
            tree,
            blame,
            status,
            remotes,
            add_remote,
            forge_settings,
            diff,
            amend_staged,
            commit_info,
            commit_files,
            commit_diff,
            file_bytes,
            stage,
            unstage,
            apply_patch,
            discard_patch,
            discard,
            clean,
            stash_files,
            drop_stash,
            apply_stash,
            commit,
            create_branch,
            switch_branch,
            push,
            fetch,
            tag_refs,
            move_tags,
            agreed_tags,
            keep_agreed_tags,
            pull,
            compare_branch,
            update_branch,
            delete_branch,
            rename_branch,
            delete_remote_branch,
            branch_upstream,
            branches,
            merge,
            in_progress,
            merge_abort,
            cherry_pick,
            cherry_pick_abort
        ])
        .build(tauri::generate_context!())
        .expect("error while starting Graft")
        .run(on_event);
}
