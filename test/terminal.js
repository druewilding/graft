import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { byHand, terminalStatus } from "../src/terminal.js";

const OURS = "/usr/local/bin/graft";

test("says nothing about the graft command until there's something to say", () => {
  assert.deepEqual(terminalStatus({ system: "macos", installed: null, runs: null }), { ok: false, text: null });
  // The one that comes with the .deb
  assert.equal(terminalStatus({ system: "linux", installed: null, runs: "/usr/bin/graft" }).text, null);
});

test("says whether typing graft runs Graft's own command", () => {
  assert.equal(terminalStatus({ system: "macos", installed: OURS, current: true, runs: OURS }).ok, true);

  // Installing it again puts this one right
  const old = terminalStatus({ system: "linux", installed: OURS, current: false, runs: OURS });
  assert.equal(old.ok, false);
  assert.ok(!old.stuck);
  assert.match(old.text, /Install it again/);

  const lost = terminalStatus({ system: "macos", installed: OURS, runs: null });
  assert.equal(lost.ok, false);
  assert.equal(lost.stuck, true);
  assert.match(lost.text, /doesn't look in that folder/);

  const second = terminalStatus({ system: "macos", installed: OURS, runs: "/opt/other/graft" });
  assert.equal(second.ok, false);
  assert.match(second.text, /runs \/opt\/other\/graft instead/);

  const other = terminalStatus({ system: "linux", installed: null, runs: "/opt/other/graft" });
  assert.match(other.text, /a different command/);
});

test("doesn't mind about capitals in a Windows path", () => {
  const status = terminalStatus({
    system: "windows",
    installed: String.raw`C:\Users\Sam\WindowsApps\graft.cmd`,
    current: true,
    runs: String.raw`c:\users\sam\windowsapps\graft.cmd`,
  });
  assert.equal(status.ok, true);
});

test("gives a line for a shell, or the app's folder on Windows", () => {
  assert.equal(byHand({ system: "macos", app: "/x" }).copy, 'graft() { open -a Graft "${1:-.}"; }');
  assert.equal(
    byHand({ system: "windows", app: String.raw`C:\Program Files\Graft\graft.exe` }).copy,
    String.raw`C:\Program Files\Graft`
  );
});

test("hands the app a whole path from the line for Linux", { skip: process.platform === "win32" }, () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "graft-terminal-")));
  try {
    // An app with a quote and a space in its path, which writes down its folder
    const app = join(folder, "Sam's apps");
    writeFileSync(app, `#!/bin/sh\nprintf %s "$1" > "${folder}/part"; mv "${folder}/part" "${folder}/opened"\n`);
    chmodSync(app, 0o755);
    mkdirSync(join(folder, "some folder"));
    const { copy } = byHand({ system: "linux", app });
    const type = (line) => execFileSync("bash", ["-c", `${copy}\n${line}`], { cwd: folder, stdio: "pipe" });

    // The function doesn't wait for the app, so this does
    type("graft 'some folder'; for i in $(seq 100); do [ -e opened ] && break; sleep 0.05; done");
    assert.equal(readFileSync(join(folder, "opened"), "utf8"), join(folder, "some folder"));
    assert.throws(() => type("graft nowhere"));
  } finally {
    rmSync(folder, { recursive: true });
  }
});
