// Makes the picture that shows when the website is shared (its og:image):
// site/public/social.png, 1200 × 630, from Graft's icon and the history
// screenshot. `npm run screenshots` runs it after retaking the screenshots.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const dataUrl = (path, type) => `data:${type};base64,${readFileSync(join(root, path)).toString("base64")}`;
const icon = dataUrl("assets/icon.svg", "image/svg+xml");
const history = dataUrl("site/public/screenshots/history.png", "image/png");

const card = `<!doctype html>
<style>
  body {
    display: flex;
    align-items: center;
    gap: 56px;
    width: 1200px;
    height: 630px;
    margin: 0;
    padding: 0 0 0 80px;
    box-sizing: border-box;
    overflow: hidden;
    background:
      radial-gradient(900px 500px at 20% -10%, rgb(47 107 69 / 55%), transparent 70%),
      #0e1712;
    color: #eef0e8;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  }
  .words { flex: 0 0 400px; }
  img.icon { width: 112px; height: 112px; }
  h1 { margin: 20px 0 12px; font-size: 88px; line-height: 1; letter-spacing: -2px; }
  p { margin: 0; color: #a3b0a6; font-size: 32px; line-height: 1.3; }
  p strong { color: #f2b35a; font-weight: 600; }
  img.shot {
    align-self: flex-start;
    width: 960px;
    margin-top: 72px;
    border: 1px solid #24362b;
    border-radius: 14px;
    box-shadow: 0 30px 80px rgb(0 0 0 / 55%);
  }
</style>
<div class="words">
  <img class="icon" src="${icon}" alt="" />
  <h1>Graft</h1>
  <p>A friendly git client that draws your branches.</p>
  <p style="margin-top: 20px"><strong>Ready for SHA-256.</strong></p>
</div>
<img class="shot" src="${history}" alt="" />`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(card, { waitUntil: "load" });
  await page.screenshot({ path: join(root, "site/public/social.png") });
  console.log("Made social.png");
} finally {
  await browser.close();
}
