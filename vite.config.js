import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vite";

// https://vitejs.dev/config/
export default defineConfig(async () => ({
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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("/node_modules/")) return undefined;

          if (
            /node_modules\/(?:react(?:-dom|-redux|-router-dom|-transition-group)?|redux(?:-form|-thunk|-act|-ignore)?|reselect|immer)\//.test(
              id,
            )
          ) {
            return "framework";
          }

          const blueprintPackage = id.match(
            /node_modules\/@blueprintjs\/([^/]+)\//,
          );
          if (blueprintPackage) {
            return `blueprint-${blueprintPackage[1]}`;
          }

          if (/node_modules\/(?:popper\.js|tippy\.js)\//.test(id)) {
            return "blueprint-positioning";
          }

          const teselagenPackage = id.match(
            /node_modules\/@teselagen\/([^/]+)\//,
          );
          if (teselagenPackage) {
            return `teselagen-${teselagenPackage[1]}`;
          }

          if (
            /node_modules\/(?:biomsa|papaparse|jszip|write-excel-file)\//.test(
              id,
            )
          ) {
            return "bio-io";
          }

          return undefined;
        },
      },
    },
  },
}));
