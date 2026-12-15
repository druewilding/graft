// Writes latest.json, which tells Graft's updater about the newest release:
// its version and notes, and where each system's update is, with the
// signature Build please made for it.
//
//   node scripts/latest-json.js v1.2.0 <folder>
//
// The folder holds the signatures (Graft-macOS.app.tar.gz.sig and so on) and
// the release notes (notes.md). latest.json is written there too.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DOWNLOADS = "https://github.com/druewilding/graft/releases/download";

// Each kind of computer, and the file that updates it. The Mac app is one
// for both Apple silicon and Intel.
export const UPDATES = {
  "darwin-aarch64": "Graft-macOS.app.tar.gz",
  "darwin-x86_64": "Graft-macOS.app.tar.gz",
  "windows-x86_64": "Graft-Windows-setup.exe",
  "linux-x86_64": "Graft-Linux.AppImage",
};

// signatures: { "Graft-macOS.app.tar.gz": "…", … }
export function latestJson({ tag, notes, date, signatures }) {
  const platforms = Object.fromEntries(
    Object.entries(UPDATES).map(([platform, file]) => {
      const signature = signatures[file];
      if (!signature) throw new Error(`There's no signature for ${file}`);
      return [platform, { signature: signature.trim(), url: `${DOWNLOADS}/${tag}/${file}` }];
    })
  );
  return { version: tag.replace(/^v/, ""), notes: notes.trim(), pub_date: date.toISOString(), platforms };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tag, folder] = process.argv.slice(2);
  const read = (name) => readFileSync(join(folder, name), "utf8");
  const signatures = Object.fromEntries(
    [...new Set(Object.values(UPDATES))].map((file) => [file, read(`${file}.sig`)])
  );
  const json = latestJson({ tag, notes: read("notes.md"), date: new Date(), signatures });
  writeFileSync(join(folder, "latest.json"), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`Wrote latest.json for ${json.version}`);
}
