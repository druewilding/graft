// Whether Graft can install an update itself, from how it was installed
// (Tauri's bundle type) and the systems latest.json has updates for.
//
// The updater looks for an update for this kind of install first, like
// windows-x86_64-msi, and otherwise takes the plain one, like windows-x86_64,
// which is the setup .exe or the AppImage. An .msi, .deb or .rpm can't install
// those, so it needs one of its own.

const OWN_KIND = ["msi", "deb", "rpm"];

export function canInstall(bundleType, platforms = {}) {
  if (!OWN_KIND.includes(bundleType)) return true;
  return Object.keys(platforms).some((platform) => platform.endsWith(`-${bundleType}`));
}
