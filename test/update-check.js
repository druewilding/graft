import assert from "node:assert/strict";
import { test } from "node:test";

import { canInstall } from "../src/update-check.js";

const everyKind = {
  "darwin-aarch64": {},
  "darwin-x86_64": {},
  "windows-x86_64": {},
  "windows-x86_64-msi": {},
  "linux-x86_64": {},
  "linux-x86_64-deb": {},
};
const { "windows-x86_64-msi": _msi, "linux-x86_64-deb": _deb, ...plainOnly } = everyKind;

test("the Mac app, the setup .exe and the AppImage take the plain update", () => {
  for (const kind of ["app", "nsis", "appimage"]) assert.equal(canInstall(kind, plainOnly), true, kind);
});

test("an .msi or .deb needs an update of its own kind", () => {
  assert.equal(canInstall("msi", everyKind), true);
  assert.equal(canInstall("deb", everyKind), true);
  assert.equal(canInstall("msi", plainOnly), false);
  assert.equal(canInstall("deb", plainOnly), false);
  assert.equal(canInstall("rpm", everyKind), false);
});
