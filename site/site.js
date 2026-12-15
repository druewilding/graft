// The little the page does in the browser: offer the download for your system.
// Without it, the page still has every download.

import "klods-css";
import "./style.css";

const labels = {
  mac: "Download for macOS",
  windows: "Download for Windows",
  linux: "Download for Linux",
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
// Your system's card has the main download for it, of the version this page
// was built from, so the button at the top takes the same one
const card = system && document.querySelector(`[data-system="${system}"]`);
const link = card?.querySelector("a.klods-button");
if (download && link) {
  download.textContent = labels[system];
  download.href = link.href;
  card.classList.add("site-download--yours");
}
