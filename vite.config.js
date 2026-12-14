import { defineConfig } from "vite";

// The window's page. Tauri runs `npm run web:dev` and loads it from the dev
// server, and `npm run tauri build` bundles what `npm run web:build` puts in dist
export default defineConfig({
  root: "src",
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: true },
});
