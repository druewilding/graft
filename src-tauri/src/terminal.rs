//! The `graft` command, which opens a folder in Graft from a terminal. It's a
//! small script that Settings can install:
//!
//! - on macOS and Linux, in ~/.local/bin if the person's terminal looks there,
//!   or else /usr/local/bin, asking for a password if it takes one
//! - on Windows, in the person's own WindowsApps folder, which is on the Path
//!   already and needs no password
//!
//! Graft never replaces a `graft` command that isn't its own.

use std::path::{Path, PathBuf};

/// A line in each script, which says it's Graft's own
const MARK: &str = "Installed by Graft";

#[derive(serde::Serialize)]
pub struct TerminalCommand {
    /// macos, windows or linux
    system: &'static str,
    /// The app itself, for setting the command up by hand
    app: String,
    /// Where Graft's own command is, if it's installed
    installed: Option<String>,
    /// What typing `graft` runs, if anything: not always Graft's own command,
    /// if another comes first or its folder isn't one the terminal looks in
    runs: Option<String>,
}

#[tauri::command]
pub async fn terminal_command() -> Result<TerminalCommand, String> {
    Ok(TerminalCommand {
        system: std::env::consts::OS,
        app: text(&app()?),
        installed: installed().map(|path| text(&path)),
        runs: on_path().map(|path| text(&path)),
    })
}

/// Installs the command, or brings it up to date. False means the person
/// closed the question about their password.
#[tauri::command]
pub async fn install_terminal_command() -> Result<bool, String> {
    // It can wait a long time for a password, so not on the threads that the
    // other commands share
    tauri::async_runtime::spawn_blocking(|| {
        let target = match installed() {
            Some(path) => path,
            None => places()
                .into_iter()
                .next()
                .ok_or("Couldn't find a folder for the command")?,
        };
        if target.symlink_metadata().is_ok() && !is_ours(&target) {
            return Err(format!(
                "There's already a different graft command at {}, so Graft left it alone",
                target.display()
            ));
        }
        install(&target, &app()?)
    })
    .await
    .map_err(|error| format!("Couldn't install the command: {error}"))?
}

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn is_ours(path: &Path) -> bool {
    std::fs::read_to_string(path).is_ok_and(|script| script.contains(MARK))
}

fn installed() -> Option<PathBuf> {
    places().into_iter().find(|path| is_ours(path))
}

fn path_folders() -> Vec<PathBuf> {
    std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default()
}

/// The first `graft` in the folders a terminal looks in
fn on_path() -> Option<PathBuf> {
    let names: &[&str] = if cfg!(windows) {
        &["graft.exe", "graft.bat", "graft.cmd"]
    } else {
        &["graft"]
    };
    path_folders()
        .iter()
        .flat_map(|folder| names.iter().map(move |name| folder.join(name)))
        .find(|path| path.is_file())
}

/// The app to open. An AppImage runs from a folder that's gone once it closes,
/// so there it's the AppImage's own file.
fn app() -> Result<PathBuf, String> {
    let exe =
        std::env::current_exe().map_err(|error| format!("Couldn't find Graft itself: {error}"))?;
    if cfg!(target_os = "linux")
        && text(&exe).contains("/.mount_")
        && let Some(image) = std::env::var_os("APPIMAGE")
    {
        return Ok(image.into());
    }
    Ok(exe)
}

/// Where the command can go, best first
#[cfg(unix)]
fn places() -> Vec<PathBuf> {
    let own = std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/bin"));
    let folders = path_folders();
    own.filter(|folder| folders.contains(folder))
        .into_iter()
        .chain([PathBuf::from("/usr/local/bin")])
        .map(|folder| folder.join("graft"))
        .collect()
}

#[cfg(windows)]
fn places() -> Vec<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(|local| PathBuf::from(local).join(r"Microsoft\WindowsApps\graft.cmd"))
        .into_iter()
        .collect()
}

/// A shell's single-quoted text
fn quoted(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

/// The script for a Unix shell. The folder is worked out in the script, so a
/// wrong one is an error in the terminal, where it was typed.
fn shell_script(open: &str) -> String {
    format!(
        "#!/bin/sh
# {MARK}, from its settings. Opens a folder in Graft: the one you're in,
# or the one you name.
folder=$(CDPATH= cd -- \"${{1:-.}}\" && pwd) || exit 1
{open}
"
    )
}

/// Opens the app and lets go of the terminal, so it can be closed
fn shell_open(app: &str) -> String {
    format!("nohup {} \"$folder\" >/dev/null 2>&1 &", quoted(app))
}

#[cfg(unix)]
fn install(target: &Path, app: &Path) -> Result<bool, String> {
    use std::io::ErrorKind;
    use std::os::unix::fs::PermissionsExt;

    // A Mac finds the app by its identifier, wherever it's been moved to, and
    // hands the folder to the Graft that's open
    let script = shell_script(&if cfg!(target_os = "macos") {
        "exec open -b com.druewilding.graft \"$folder\"".to_string()
    } else {
        shell_open(&text(app))
    });
    let folder = target.parent().unwrap_or(Path::new("/"));
    let written = std::fs::create_dir_all(folder)
        .and_then(|()| std::fs::write(target, &script))
        .and_then(|()| std::fs::set_permissions(target, std::fs::Permissions::from_mode(0o755)));
    match written {
        Ok(()) => Ok(true),
        // Only ever /usr/local/bin, the one place that isn't the person's own
        Err(error)
            if error.kind() == ErrorKind::PermissionDenied
                && target == Path::new("/usr/local/bin/graft") =>
        {
            install_with_password(&script)
        }
        Err(error) => Err(format!("Couldn't write {}: {error}", target.display())),
    }
}

/// What runs with the person's password: always the same, with the script to
/// write as its argument
#[cfg(unix)]
const WRITE_IT: &str = "umask 022 && mkdir -p /usr/local/bin && rm -f /usr/local/bin/graft && \
    printf %s \"$1\" > /usr/local/bin/graft && chmod 755 /usr/local/bin/graft";

/// Has the system ask for the password, so Graft never sees it
#[cfg(unix)]
fn install_with_password(script: &str) -> Result<bool, String> {
    use std::process::{Command, Stdio};

    let mut command = if cfg!(target_os = "macos") {
        let mut command = Command::new("/usr/bin/osascript");
        command.args([
            "-e",
            "on run argv",
            "-e",
            "do shell script \"/bin/sh -c \" & quoted form of item 1 of argv & \" graft \" & \
             quoted form of item 2 of argv with prompt \
             \"Graft wants to install the graft command in /usr/local/bin.\" \
             with administrator privileges",
            "-e",
            "end run",
            WRITE_IT,
            script,
        ]);
        command
    } else {
        let mut command = Command::new("pkexec");
        command.args(["/bin/sh", "-c", WRITE_IT, "graft", script]);
        command
    };
    let output = command
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("Couldn't ask for your password: {error}"))?;
    let complaint = String::from_utf8_lossy(&output.stderr).trim().to_string();
    // How each says that the question was closed without an answer
    let cancelled = if cfg!(target_os = "macos") {
        complaint.contains("(-128)")
    } else {
        output.status.code() == Some(126)
    };
    if output.status.success() {
        Ok(true)
    } else if cancelled {
        Ok(false)
    } else {
        Err(format!("Couldn't install the command: {complaint}"))
    }
}

/// Two scripts, as npm and VS Code do: graft.cmd for the Command Prompt and
/// PowerShell, and one without an ending for Git Bash
#[cfg(windows)]
fn install(target: &Path, app: &Path) -> Result<bool, String> {
    let app = text(app);
    // The Command Prompt can misread accents in a script, and a person's name
    // is often in this folder's, so let it fill that part in
    let named = match std::env::var("LOCALAPPDATA") {
        Ok(local) if app.starts_with(&local) => {
            format!("%LOCALAPPDATA%{}", app[local.len()..].replace('%', "%%"))
        }
        _ => app.replace('%', "%%"),
    };
    let bash = target.with_extension("");
    if bash.exists() && !is_ours(&bash) {
        return Err(format!(
            "There's already a different graft command at {}, so Graft left it alone",
            bash.display()
        ));
    }
    let folder = target.parent().unwrap_or(target);
    std::fs::create_dir_all(folder)
        .and_then(|()| std::fs::write(target, batch_script(&named)))
        .and_then(|()| std::fs::write(&bash, shell_script(&shell_open(&app.replace('\\', "/")))))
        .map_err(|error| format!("Couldn't write {}: {error}", target.display()))?;
    Ok(true)
}

/// The `\.` keeps a drive's own folder, C:\, from ending in a backslash, which
/// would escape the quote after it
#[cfg(windows)]
fn batch_script(app: &str) -> String {
    format!(
        "@echo off
rem {MARK}, from its settings. Opens a folder in Graft: the one you're in,
rem or the one you name.
setlocal
set \"folder=%~f1\"
if \"%~1\"==\"\" set \"folder=%CD%\"
if not exist \"%folder%\\.\" (
  echo There's no folder at \"%folder%\">&2
  exit /b 1
)
start \"\" \"{app}\" \"%folder%\\.\"
"
    )
    .replace('\n', "\r\n")
}
