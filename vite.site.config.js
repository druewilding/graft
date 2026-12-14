import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import { defineConfig } from "vite";

// The website (site/), built into _site for GitHub Pages. `npm run site:dev`
// serves it while you work on it, and `npm run site:build` builds it.
//
// The page is made with klods-js builders in site/page.js, rendered to HTML
// here at build time, so what's deployed is plain HTML.

const icon = fileURLToPath(new URL("assets/icon.svg", import.meta.url));

function graftSite() {
  return {
    name: "graft-site",
    async transformIndexHtml(html) {
      // A fresh copy each time, so changes show while serving
      const page = pathToFileURL(fileURLToPath(new URL("site/page.js", import.meta.url)));
      const { renderPage } = await import(`${page.href}?t=${Date.now()}`);
      return html.replace("<!--page-->", renderPage());
    },
    // Graft's icon lives in assets/, for the app; the site uses the same one
    configureServer(server) {
      server.middlewares.use("/icon.svg", (_, response) => {
        response.setHeader("Content-Type", "image/svg+xml");
        response.end(readFileSync(icon));
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "icon.svg", source: readFileSync(icon) });
    },
  };
}

export default defineConfig({
  root: "site",
  base: "./",
  clearScreen: false,
  plugins: [graftSite()],
  server: { port: 6774 },
  build: { outDir: "../_site", emptyOutDir: true },
});
