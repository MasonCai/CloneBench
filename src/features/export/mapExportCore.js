export const CSS_DPI = 96;
export const DEFAULT_CIRCULAR_MAP_SIZE = 720;
export const DEFAULT_EXPORT_DPI = 300;
export const DEFAULT_LINEAR_MAP_HEIGHT = 360;
export const DEFAULT_LINEAR_MAP_WIDTH = 1200;
export const MAX_EXPORT_DPI = 1200;
export const MIN_EXPORT_DPI = 300;
// Conservative cross-browser <canvas> dimension cap. Beyond this a PNG raster
// silently comes back blank/truncated, so the DPI scale is reduced to fit.
export const MAX_CANVAS_DIMENSION = 16384;

const RESERVED_FILE_CHARS = new Set([
  "<",
  ">",
  ":",
  '"',
  "/",
  "\\",
  "|",
  "?",
  "*",
]);

const safeFileChar = (char) => {
  if (char.charCodeAt(0) < 32 || RESERVED_FILE_CHARS.has(char)) return "-";
  return char;
};

export const normalizeExportDpi = (value) => {
  const dpi = Number(value);
  if (!Number.isFinite(dpi)) return DEFAULT_EXPORT_DPI;
  return Math.min(MAX_EXPORT_DPI, Math.max(MIN_EXPORT_DPI, Math.round(dpi)));
};

export const sanitizeExportBaseName = (name, fallback = "ibioflow-map") => {
  const cleaned = String(name || "")
    .split("")
    .map(safeFileChar)
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 96);
  return cleaned.replace(/[-_. ]/g, "") ? cleaned : fallback;
};

export const buildMapExportFileName = (sequenceName, format, suffix = "map") =>
  `${sanitizeExportBaseName(sequenceName)}-${suffix}.${String(
    format,
  ).toLowerCase()}`;

export const parseSvgLength = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = String(value)
    .trim()
    .match(/^([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const parseViewBoxSize = (viewBox) => {
  const parts = String(viewBox || "")
    .trim()
    .split(/[,\s]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  const [, , width, height] = parts;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
};

export const resolveSvgSize = ({
  height,
  viewBox,
  width,
  fallback = DEFAULT_CIRCULAR_MAP_SIZE,
} = {}) => {
  const parsedWidth = parseSvgLength(width);
  const parsedHeight = parseSvgLength(height);
  if (parsedWidth && parsedHeight) {
    return { width: parsedWidth, height: parsedHeight };
  }

  const viewBoxSize = parseViewBoxSize(viewBox);
  if (viewBoxSize) return viewBoxSize;

  return { width: fallback, height: fallback };
};

export const getRasterDimensions = ({ dpi, height, width }) => {
  const requestedScale = normalizeExportDpi(dpi) / CSS_DPI;
  // Reduce the scale uniformly if the requested DPI would push either dimension
  // past the canvas cap (which yields a blank/truncated PNG). A lower-effective
  // -DPI image that actually renders beats a silent blank one.
  const longest = Math.max(width || 0, height || 0, 1);
  const scale = Math.min(requestedScale, MAX_CANVAS_DIMENSION / longest);
  return {
    height: Math.max(1, Math.round(height * scale)),
    scale,
    width: Math.max(1, Math.round(width * scale)),
  };
};

export const sequenceLengthLabel = (sequenceData = {}) => {
  const length =
    typeof sequenceData.sequence === "string"
      ? sequenceData.sequence.length
      : Number(sequenceData.size || 0);
  return `${Math.max(0, length)} bp`;
};
