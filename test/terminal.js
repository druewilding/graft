import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

import { byHand, terminalStatus } from "../src/terminal.js";

const OURS = "/usr/local/bin/graft";

test("says nothing about the graft command until there's something to say", () => {
  assert.deepEqual(terminalStatus({ system: "macos", installed: null, runs: null }), { ok: false, text: null });
  // The one that comes with the .deb
  assert.equal(terminalStatus({ system: "linux", installed: null, runs: "/usr/bin/graft" }).text, null);
});

test("says whether typing graft runs Graft's own command", () => {
  assert.equal(terminalStatus({ system: "macos", installed: OURS, runs: OURS }).ok, true);

  const lost = terminalStatus({ system: "macos", installed: OURS, runs: null });
  assert.equal(lost.ok, false);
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

test(
  "writes a line for Linux that a shell can read, whatever the app is called",
  { skip: process.platform === "win32" },
  () => {
    const { copy } = byHand({ system: "linux", app: "/home/sam/Sam's apps/Graft.AppImage" });
    execFileSync("bash", ["-n"], { input: copy });
    assert.ok(copy.includes(String.raw`'/home/sam/Sam'\''s apps/Graft.AppImage'`));
  }
);
