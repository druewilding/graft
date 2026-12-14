//! Graft's Rust side is deliberately thin: it runs git and hands back what git
//! prints, and the window's JS makes sense of it. Using git itself, rather than
//! a git library, means SHA-1 and SHA-256 repositories both just work, along
//! with the person's own config, SSH keys, credential helpers and hooks.
//!
//! The window can only ask for the commands below, never run git with
//! arguments of its own. Paths always come after `--`, with
//! `--literal-pathspecs` so a file called `:(glob)*` is just a file, and
//! branch names and commits are checked before they reach git.

use std::io::Write;
use std::process::{Command, Stdio};

/// Runs git in `repo`, returning what it prints, or what it complained about.
/// `input` is sent to git's standard input. Exit codes in `ok` count as
/// success as well as 0.
fn run(repo: &str, args: &[&str], input: Option<&str>, ok: &[i32]) -> Result<String, String> {
    let mut child = Command::new("git")
        .arg("-C")
        .arg(repo)
        .arg("--literal-pathspecs")
        .args(args)
        // Don't take locks just to read, so Graft never gets in the way of git
        // running in a terminal at the same time
        .env("GIT_OPTIONAL_LOCKS", "0")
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
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        } else {
            stderr
        })
    }
}

fn git(repo: &str, args: &[&str]) -> Result<String, String> {
    run(repo, args, None, &[])
}

/// Branch names and commits reach git as arguments, so one starting with a
/// dash could be taken for an option
fn check_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.starts_with('-') {
        Err(format!("“{name}” isn't a branch name git can use"))
    } else {
        Ok(())
    }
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

/// Every commit on every branch and tag, newest first, in the format that
/// src/git/log.js reads (keep the two in step)
#[tauri::command]
async fn log(repo: String) -> Result<String, String> {
    git(
        &repo,
        &[
            "log",
            "--all",
            "--topo-order",
            "--decorate=full",
            "--max-count=5000",
            "-z",
            "--format=%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ae%x1f%at%x1f%s",
        ],
    )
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

/// One file's changes: staged ones, unstaged ones, or the whole of a new file
#[tauri::command]
async fn diff(repo: String, path: String, staged: bool, untracked: bool) -> Result<String, String> {
    if untracked {
        // Exits with 1 when the files differ, which a new file always does
        let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
        return run(
            &repo,
            &["diff", "--no-color", "--no-index", "--", null, &path],
            None,
            &[1],
        );
    }
    let mut args = vec!["diff", "--no-color", "--no-ext-diff"];
    if staged {
        args.push("--cached");
    }
    args.extend(["--", &path]);
    git(&repo, &args)
}

#[tauri::command]
async fn stage(repo: String, paths: Vec<String>) -> Result<(), String> {
    let mut args = vec!["add", "--all", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// `reset` rather than `restore --staged`, which can't unstage before the
/// first commit
#[tauri::command]
async fn unstage(repo: String, paths: Vec<String>) -> Result<(), String> {
    let mut args = vec!["reset", "--quiet", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(&repo, &args).map(|_| ())
}

/// Commits what's staged. The message goes through standard input, so it can
/// say anything. Hooks run as they would in a terminal.
#[tauri::command]
async fn commit(repo: String, message: String) -> Result<String, String> {
    run(&repo, &["commit", "--file=-"], Some(&message), &[])
}

/// Makes a branch at `start`, and switches to it if asked
#[tauri::command]
async fn create_branch(
    repo: String,
    name: String,
    start: String,
    switch: bool,
) -> Result<(), String> {
    check_name(&name)?;
    check_commit(&start)?;
    git(&repo, &["check-ref-format", "--branch", &name])
        .map_err(|_| format!("“{name}” isn't a branch name git can use"))?;
    if switch {
        git(&repo, &["switch", "--create", &name, &start])
    } else {
        git(&repo, &["branch", &name, &start])
    }
    .map(|_| ())
}

/// Switches to a local branch, or makes a local branch to track a remote one
#[tauri::command]
async fn switch_branch(repo: String, name: String, remote: bool) -> Result<(), String> {
    check_name(&name)?;
    if remote {
        git(&repo, &["switch", "--track", &name])
    } else {
        git(&repo, &["switch", &name])
    }
    .map(|_| ())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run_app() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            open_repo,
            log,
            status,
            diff,
            stage,
            unstage,
            commit,
            create_branch,
            switch_branch
        ])
        .run(tauri::generate_context!())
        .expect("error while running Graft");
}
