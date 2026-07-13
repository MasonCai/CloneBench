import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const themePath = "src/theme.css";
const theme = readFileSync(themePath, "utf8");

const palette = {
  light: {
    accent: "#245e63",
    accentFill: "#245e63",
    canvas: "#f3f5f3",
    ink: "#1e2725",
    muted: "#68746f",
    surface: "#ffffff",
  },
  dark: {
    accent: "#82c7be",
    accentFill: "#2b7774",
    canvas: "#19211f",
    ink: "#eef3f1",
    muted: "#a6b3ae",
    surface: "#242d2b",
  },
};

const relativeLuminance = (hex) => {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    .map((channel) => Number.parseInt(channel, 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrast = (foreground, background) => {
  const lighter = Math.max(
    relativeLuminance(foreground),
    relativeLuminance(background),
  );
  const darker = Math.min(
    relativeLuminance(foreground),
    relativeLuminance(background),
  );
  return (lighter + 0.05) / (darker + 0.05);
};

test("canonical light and dark mineral palette remains explicit", () => {
  for (const value of Object.values(palette.light))
    assert.match(theme, new RegExp(value));
  for (const value of Object.values(palette.dark))
    assert.match(theme, new RegExp(value));
  assert.match(theme, /--ibf-topology-linear: #946324/);
  assert.match(theme, /--ibf-topology-linear: #d6a563/);
});

test("primary text and actions meet WCAG AA contrast", () => {
  for (const [mode, colors] of Object.entries(palette)) {
    const checks = [
      ["ink", colors.ink, colors.surface],
      ["muted", colors.muted, colors.surface],
      ["accent", colors.accent, colors.surface],
      ["CTA", "#ffffff", colors.accentFill],
    ];
    for (const [role, foreground, background] of checks) {
      assert.ok(
        contrast(foreground, background) >= 4.5,
        `${mode} ${role} contrast must be at least 4.5:1`,
      );
    }
  }
});

test("product chrome no longer carries the legacy indigo palette", () => {
  const files = [
    "src/theme.css",
    "src/components/SideRail/style.css",
    "src/pages/Editor/style.css",
    "src/pages/Library/style.css",
    "src/pages/SequencingResults/style.css",
    "src/pages/Tools/style.css",
    "src/router/style.css",
  ];
  const legacyChromeColors = /#(?:4f46e5|4338ca|8b93ff|5b52e8|6d64f0|2c3350)/i;
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), legacyChromeColors, file);
  }
});

test("feature pages inherit the canonical palette", () => {
  for (const file of [
    "src/components/SideRail/style.css",
    "src/pages/Editor/style.css",
    "src/pages/Library/style.css",
    "src/pages/SequencingResults/style.css",
    "src/pages/Tools/style.css",
  ]) {
    assert.match(
      readFileSync(file, "utf8"),
      /var\(--ibf-palette-accent\)/,
      file,
    );
  }
});
