// The little the page does in the browser: offer the download for your
// system, make the sliders for swiping and fading between pictures work, and
// grow the leaves by each heading as it comes into view. Without it, the page
// still has every download, the pictures sit halfway, and the leaves are
// simply there.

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

// The sliders under swipe and onion skin, which are hidden until now, since
// they need this to work
for (const slider of document.querySelectorAll(".site-compare__slider")) {
  const pictures = slider.previousElementSibling;
  slider.hidden = false;
  slider.addEventListener("input", () => pictures.style.setProperty(slider.dataset.variable, `${slider.value}%`));
}

// The leaves by each heading grow in as it comes into view. Without this,
// they're simply there.
if ("IntersectionObserver" in window) {
  document.documentElement.classList.add("site-js");
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("site-heading--in");
        watcher.unobserve(entry.target);
      }
    },
    // Once it's a quarter of the way up the window, so the growing is seen
    { rootMargin: "0px 0px -25% 0px" }
  );
  for (const heading of document.querySelectorAll(".site-heading")) watcher.observe(heading);
}
