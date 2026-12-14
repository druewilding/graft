// The little the page does in the browser: offer the download for your system,
// and show the latest version. Without it, the page still has every download.

import "klods-css";
import "./style.css";

const systems = {
  mac: { label: "Download for macOS", file: "Graft-macOS.dmg" },
  windows: { label: "Download for Windows", file: "Graft-Windows-setup.exe" },
  linux: { label: "Download for Linux", file: "Graft-Linux.AppImage" },
};

function yourSystem() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (platform.includes("mac")) return "mac";
  if (platform.includes("win")) return "windows";
  if (platform.includes("linux") && !/android/i.test(navigator.userAgent)) return "linux";
  return null;
}

const system = yourSystem();
const download = document.getElementById("download-yours");
if (system && download) {
  download.textContent = systems[system].label;
  download.href = `https://github.com/druewilding/graft/releases/latest/download/${systems[system].file}`;
  document.querySelector(`[data-system="${system}"]`)?.classList.add("site-download--yours");
}

// The page was built with the version of its release; a newer one may be out
fetch("https://api.github.com/repos/druewilding/graft/releases/latest")
  .then((response) => (response.ok ? response.json() : null))
  .then((release) => {
    const version = release?.tag_name?.replace(/^v/, "");
    if (version) for (const el of document.querySelectorAll("[data-version]")) el.textContent = version;
  })
  .catch(() => {});
