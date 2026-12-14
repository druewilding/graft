//! Graft's Rust side is deliberately thin: it runs git and hands back what git
//! prints, and the window's JS makes sense of it. Using git itself, rather than
//! a git library, means SHA-1 and SHA-256 repositories both just work, along
//! with the person's own config, SSH keys, credential helpers and hooks.
//!
//! The window can only ask for the commands below, never run git with
//! arguments of its own.

use std::process::Command;

/// Runs git in `repo`, returning what it prints, or what it complained about
fn git(repo: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        // Don't take locks just to read, so Graft never gets in the way of git
        // running in a terminal at the same time
        .env("GIT_OPTIONAL_LOCKS", "0")
        .output()
        .map_err(|error| format!("Couldn't run git: {error}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![open_repo, log])
        .run(tauri::generate_context!())
        .expect("error while running Graft");
}
