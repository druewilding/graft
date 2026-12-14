//! An app opened from the Dock or Finder on macOS (or from a desktop launcher
//! on Linux) gets a bare PATH, without Homebrew, fnm, nvm and the like. Git
//! itself is still found, but hooks that run `node`, and credential helpers
//! installed with Homebrew, aren't. So Graft asks the person's login shell for
//! the PATH it would have in a terminal, once, when it starts.

#[cfg(unix)]
pub fn use_login_shell_path() {
    use std::process::{Command, Stdio};

    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
    // Interactive, so it reads .zshrc and .bashrc too, where most people set
    // up their PATH. The markers find the PATH among anything else the shell
    // prints as it starts.
    let Ok(output) = Command::new(shell)
        .args(["-ilc", "printf '__GRAFT_PATH__%s__GRAFT_PATH__' \"$PATH\""])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
    else {
        return;
    };
    let output = String::from_utf8_lossy(&output.stdout);
    if let Some(path) = output.split("__GRAFT_PATH__").nth(1)
        && !path.is_empty()
    {
        // SAFETY: this runs first thing, before Tauri starts any other threads
        unsafe { std::env::set_var("PATH", path) };
    }
}

#[cfg(not(unix))]
pub fn use_login_shell_path() {}
