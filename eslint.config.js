import pluginJs from "@eslint/js";
import pluginImport from "eslint-plugin-import";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import pluginImportSort from "eslint-plugin-simple-import-sort";
import pluginUnusedImport from "eslint-plugin-unused-imports";
import globals from "globals";
import tseslint from "typescript-eslint";

const flatConfig = [
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  eslintPluginPrettierRecommended,
];

const reactConfig = {
  name: "react-eslint",
  files: ["**/*.{js,jsx,mjs,cjs,ts,tsx}"],
  plugins: {
    react: reactPlugin,
    "react-hooks": reactHooksPlugin,
  },
  languageOptions: {
    ...reactPlugin.configs.recommended.languageOptions,
    // parserOptions: {
    //   ecmaFeatures: {
    //     jsx: true,
    //   },
    // },
  },
  rules: {
    ...reactPlugin.configs.recommended.rules,
    "react/react-in-jsx-scope": 0,
    "react/require-default-props": "off", // Allow non-defined react props as undefined
    "react/jsx-props-no-spreading": "off", // _app.tsx uses spread operator and also, react-hook-form
    "react-hooks/exhaustive-deps": "off", // Incorrectly report needed dependency with Next.js router
    "react/jsx-filename-extension": "off",
    "react/destructuring-assignment": "off", // Vscode doesn't support automatically destructuring, it's a pain to add a new variable
    "react/prop-types": "off", // TypeScript validates props; prop-types is redundant in this TS codebase
  },
  settings: {
    react: {
      // 需要显示安装 react
      version: "detect",
    },
  },
};

const customConfig = {
  files: ["**/*.{js,jsx,mjs,cjs,ts,tsx}"],
  plugins: {
    import: pluginImport,
    "unused-imports": pluginUnusedImport,
    "simple-import-sort": pluginImportSort,
  },
  rules: {
    "jsx-a11y/anchor-is-valid": "off", // Next.js use his own internal link system
    "@typescript-eslint/comma-dangle": "off", // Avoid conflict rule between Eslint and Prettier
    "@typescript-eslint/consistent-type-imports": "error", // Ensure `import type` is used when it's necessary
    "@typescript-eslint/lines-between-class-members": "off",
    "@typescript-eslint/no-throw-literal": "off",
    "simple-import-sort/imports": "error", // Import configuration for `eslint-plugin-simple-import-sort`
    "simple-import-sort/exports": "error", // Export configuration for `eslint-plugin-simple-import-sort`
    "@typescript-eslint/no-unused-vars": "off",
    "unused-imports/no-unused-imports": "error",
    "unused-imports/no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
      },
    ],
    "no-useless-escape": "off",
    "no-underscore-dangle": "off",
    "import/prefer-default-export": "off", // Named export is easier to refactor automatically
    "import/extensions": "off",
    // Disabled (P-0.2): with the vendored OVE port (src/view) in the import graph, cycle
    // detection at maxDepth 10 is a severe perf sink — project-wide `eslint .` never terminates.
    // Re-enable once OVE sits behind a clean adapter boundary.
    "import/no-cycle": "off",
  },
};

const ignoresConfig = {
  // Lint the code we author and will add. Excluded: the vendored OVE port (src/view), scratch
  // and example data, and the soon-retired EditorDemo (T1). src/services is intentionally NOT
  // ignored — new typed Tauri clients live there and must be linted.
  ignores: [
    "node_modules",
    "out",
    "dist",
    "dist-ssr",
    "src-tauri",
    "plasmidpro-visualizer/**", // local product reference; gitignored and never shipped
    "pontEngine",
    "src/view/**",
    "src/scratch/**",
    "src/exampleData/**",
    "src/pages/EditorDemo/**",
    "src/utils/renderToggle.jsx", // demo-only helper, used solely by EditorDemo (retired in T1)
    "src/lang/*/index.js", // bulk i18n string dictionaries (data, not logic); src/lang/index.ts is linted
  ],
};

// Config/build scripts run in Node (need __dirname, module, process, ...), not the browser.
const nodeFilesConfig = {
  name: "node-config-files",
  files: [
    "*.config.{js,mjs,cjs}",
    "vite.config.js",
    "tool.js",
    "scripts/**/*.{js,mjs,cjs}",
  ],
  languageOptions: { globals: globals.node },
};

/** @type {import('eslint').Linter.Config[]} */
export default [
  { files: ["**/*.{js,mjs,cjs,ts,jsx,tsx}"] },
  { languageOptions: { globals: globals.browser } },
  ...flatConfig,
  reactConfig,
  customConfig,
  nodeFilesConfig,
  ignoresConfig,
];
