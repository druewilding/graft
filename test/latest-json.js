import assert from "node:assert/strict";
import { test } from "node:test";

import { latestJson } from "../scripts/latest-json.js";

const signatures = {
  "Graft-macOS.app.tar.gz": "mac-signature\n",
  "Graft-Windows-setup.exe": "windows-signature",
  "Graft-Linux.AppImage": "linux-signature",
};

test("says where each system's update is, signed", () => {
  const json = latestJson({
    tag: "v1.2.0",
    notes: "## 1.2.0\n\n* Check for updates\n",
    date: new Date("2026-12-16T09:00:00Z"),
    signatures,
  });
  assert.deepEqual(json, {
    version: "1.2.0",
    notes: "## 1.2.0\n\n* Check for updates",
    pub_date: "2026-12-16T09:00:00.000Z",
    platforms: {
      "darwin-aarch64": {
        signature: "mac-signature",
        url: "https://github.com/druewilding/graft/releases/download/v1.2.0/Graft-macOS.app.tar.gz",
      },
      "darwin-x86_64": {
        signature: "mac-signature",
        url: "https://github.com/druewilding/graft/releases/download/v1.2.0/Graft-macOS.app.tar.gz",
      },
      "windows-x86_64": {
        signature: "windows-signature",
        url: "https://github.com/druewilding/graft/releases/download/v1.2.0/Graft-Windows-setup.exe",
      },
      "linux-x86_64": {
        signature: "linux-signature",
        url: "https://github.com/druewilding/graft/releases/download/v1.2.0/Graft-Linux.AppImage",
      },
    },
  });
});

test("adds the .msi and .deb when they're signed", () => {
  const json = latestJson({
    tag: "v1.2.0",
    notes: "",
    date: new Date(),
    signatures: { ...signatures, "Graft-Windows.msi": "msi-signature", "Graft-Linux.deb": "deb-signature" },
  });
  assert.deepEqual(json.platforms["windows-x86_64-msi"], {
    signature: "msi-signature",
    url: "https://github.com/druewilding/graft/releases/download/v1.2.0/Graft-Windows.msi",
  });
  assert.equal(json.platforms["linux-x86_64-deb"].signature, "deb-signature");
});

test("leaves out a system whose build failed, so the others can still update", () => {
  const { "Graft-Linux.AppImage": _, ...rest } = signatures;
  const json = latestJson({ tag: "v1.2.0", notes: "", date: new Date(), signatures: rest });
  assert.deepEqual(Object.keys(json.platforms), ["darwin-aarch64", "darwin-x86_64", "windows-x86_64"]);
  assert.throws(() => latestJson({ tag: "v1.2.0", notes: "", date: new Date(), signatures: {} }), /no signed updates/);
});
