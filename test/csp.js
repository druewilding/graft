import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

// The policy only holds in the built app, not in `npm run dev`, so something
// it blocks can go unnoticed until a release
const config = JSON.parse(await readFile(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const policy = new Map(
  config.app.security.csp.split(";").map((directive) => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name, sources];
  })
);

test("lets pictures held in memory be shown, and fetched for the Diff view", () => {
  assert.ok(policy.get("img-src").includes("blob:"));
  assert.ok(policy.get("connect-src").includes("blob:"));
});

test("lets the window talk to Tauri", () => {
  // connect-src is used instead of default-src, not as well as it
  for (const source of ["'self'", "ipc:", "http://ipc.localhost"]) {
    assert.ok(policy.get("connect-src").includes(source), source);
  }
});
