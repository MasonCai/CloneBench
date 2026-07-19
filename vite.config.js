import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vite";

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  // Tauri serves bundled frontend assets from its own app protocol. Relative URLs
  // keep release bundles independent of an HTTP server root such as `/assets`.
  base: "./",
  // @vitejs/plugin-legacy intentionally removed (P-0.2): ibioflow is a Tauri desktop app
  // targeting modern webviews (WebView2 / WKWebView / WebKitGTK), so legacy-browser bundles
  // and their `terser` requirement are unnecessary bloat. Re-add only for a real legacy target.
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@teselagen\/sequence-utils$/,
        replacement: path.resolve(
          __dirname,
          "./src/view/utils/sequenceUtilsSafe.js",
        ),
      },
      {
        find: /^@teselagen\/bio-parsers$/,
        replacement: path.resolve(
          __dirname,
          "./node_modules/@teselagen/bio-parsers/src/index.js",
        ),
      },
      {
        find: "@",
        replacement: path.resolve(__dirname, "./src"),
      },
    ],
  },
  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
