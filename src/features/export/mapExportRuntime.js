import "svg2pdf.js";

import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { jsPDF } from "jspdf";

import {
  buildMapExportFileName,
  DEFAULT_LINEAR_MAP_HEIGHT,
  DEFAULT_LINEAR_MAP_WIDTH,
  getRasterDimensions,
  resolveSvgSize,
  sequenceLengthLabel,
} from "./mapExportCore";

const SVG_NS = "http://www.w3.org/2000/svg";
const XMLNS = "http://www.w3.org/2000/xmlns/";
const XLINK_NS = "http://www.w3.org/1999/xlink";

const EXPORT_STYLE = `
svg { background: #ffffff; color: #202b33; }
text, .veLabelText, .veLabels { fill: #202b33; font-family: "Source Code Pro", Consolas, "Liberation Mono", monospace; }
.veAxisLine, .veSelectionLayer { stroke: #202b33; }
.veCircularViewMiddleOfVectorText { fill: #202b33; }
`;

const isTauriRuntime = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const blobToUint8Array = async (blob) =>
  new Uint8Array(await blob.arrayBuffer());

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export const saveExportBlob = async ({
  blob,
  extension,
  fileName,
  mimeName,
}) => {
  if (!isTauriRuntime()) {
    downloadBlob(blob, fileName);
    return fileName;
  }

  const filePath = await save({
    title: "Export map",
    defaultPath: fileName,
    filters: [{ name: mimeName, extensions: [extension] }],
  });
  if (!filePath) return null;

  await writeFile(filePath, await blobToUint8Array(blob));
  return filePath;
};

export const getSvgElementSize = (svgElement) =>
  resolveSvgSize({
    height: svgElement.getAttribute("height"),
    viewBox: svgElement.getAttribute("viewBox"),
    width: svgElement.getAttribute("width"),
  });

export const getDomElementSize = (element) => ({
  height: Math.max(
    1,
    Math.ceil(
      element.scrollHeight ||
        element.getBoundingClientRect().height ||
        DEFAULT_LINEAR_MAP_HEIGHT,
    ),
  ),
  width: Math.max(
    1,
    Math.ceil(
      element.scrollWidth ||
        element.getBoundingClientRect().width ||
        DEFAULT_LINEAR_MAP_WIDTH,
    ),
  ),
});

const hasVisibleBox = (element) => {
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

const relativeRect = (element, rootRect) => {
  const rect = element.getBoundingClientRect();
  return {
    height: rect.height,
    width: rect.width,
    x: rect.left - rootRect.left,
    y: rect.top - rootRect.top,
  };
};

const inlineSvgComputedStyles = (source, target) => {
  if (!(source instanceof Element) || !(target instanceof Element)) return;
  const computed = window.getComputedStyle(source);
  [
    "color",
    "display",
    "fill",
    "font-family",
    "font-size",
    "font-style",
    "font-weight",
    "opacity",
    "stroke",
    "stroke-width",
    "text-anchor",
  ].forEach((property) => {
    const value = computed.getPropertyValue(property);
    if (value) target.style.setProperty(property, value);
  });

  const sourceChildren = Array.from(source.children);
  const targetChildren = Array.from(target.children);
  sourceChildren.forEach((child, index) => {
    const targetChild = targetChildren[index];
    if (targetChild) inlineSvgComputedStyles(child, targetChild);
  });
};

const appendNestedSvgFragments = (sourceRoot, targetSvg, rootRect) => {
  sourceRoot.querySelectorAll("svg").forEach((sourceSvg) => {
    if (sourceSvg.parentElement?.closest("svg")) return;
    if (!hasVisibleBox(sourceSvg)) return;

    const box = relativeRect(sourceSvg, rootRect);
    const clone = sourceSvg.cloneNode(true);
    inlineSvgComputedStyles(sourceSvg, clone);
    clone.removeAttribute("style");
    clone.setAttribute("x", String(box.x));
    clone.setAttribute("y", String(box.y));
    clone.setAttribute("width", String(box.width));
    clone.setAttribute("height", String(box.height));
    clone.setAttribute("overflow", "visible");
    targetSvg.appendChild(clone);
  });
};

const appendTextElement = (source, targetSvg, rootRect) => {
  if (!hasVisibleBox(source)) return;
  const text = String(source.textContent || "").trim();
  if (!text) return;

  const box = relativeRect(source, rootRect);
  const computed = window.getComputedStyle(source);
  const node = document.createElementNS(SVG_NS, "text");
  node.setAttribute("x", String(box.x));
  node.setAttribute("y", String(box.y));
  node.setAttribute("dominant-baseline", "hanging");
  node.setAttribute("fill", computed.color || "#202b33");
  node.setAttribute(
    "font-family",
    computed.fontFamily || "Source Code Pro, Consolas, monospace",
  );
  node.setAttribute("font-size", computed.fontSize || "10px");
  node.setAttribute("font-style", computed.fontStyle || "normal");
  node.setAttribute("font-weight", computed.fontWeight || "400");
  node.textContent = text;
  targetSvg.appendChild(node);
};

const appendHtmlTextFragments = (sourceRoot, targetSvg, rootRect) => {
  sourceRoot
    .querySelectorAll(".veLabelText, .sequenceNameText span, .veEmptySeqText")
    .forEach((source) => appendTextElement(source, targetSvg, rootRect));
};

const appendRectElement = (source, targetSvg, rootRect) => {
  if (!hasVisibleBox(source)) return;
  const box = relativeRect(source, rootRect);
  const computed = window.getComputedStyle(source);
  const fill =
    computed.backgroundColor && computed.backgroundColor !== "rgba(0, 0, 0, 0)"
      ? computed.backgroundColor
      : computed.color || "#202b33";
  const node = document.createElementNS(SVG_NS, "rect");
  node.setAttribute("x", String(box.x));
  node.setAttribute("y", String(box.y));
  node.setAttribute("width", String(box.width));
  node.setAttribute("height", String(box.height));
  node.setAttribute("fill", fill);
  node.setAttribute("opacity", computed.opacity || "1");
  targetSvg.appendChild(node);
};

const appendHtmlShapeFragments = (sourceRoot, targetSvg, rootRect) => {
  sourceRoot
    .querySelectorAll(
      [
        ".cutsiteLabelSelectionLayer",
        ".veCaret",
        ".veLabelLine",
        ".veRowViewCutsite",
        ".veRowViewSelectionLayer",
        ".veSerial",
        ".ve_sequence_strikethrough",
      ].join(", "),
    )
    .forEach((source) => appendRectElement(source, targetSvg, rootRect));
};

const createSvgText = ({ className, fontSize, text, y }) => {
  const node = document.createElementNS(SVG_NS, "text");
  node.setAttribute("class", className);
  node.setAttribute("fill", "#202b33");
  node.setAttribute("font-family", "Source Code Pro, Consolas, monospace");
  node.setAttribute("font-size", String(fontSize));
  node.setAttribute("text-anchor", "middle");
  node.setAttribute("x", "0");
  node.setAttribute("y", String(y));
  node.textContent = text;
  return node;
};

const shortenCenterTitle = (title) => {
  const normalized = String(title || "").trim();
  if (normalized.length <= 32) return normalized;
  return `${normalized.slice(0, 29)}...`;
};

const replaceForeignObjects = (svgElement, { lengthLabel, title }) => {
  svgElement.querySelectorAll("foreignObject").forEach((node) => {
    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("class", "ibf-map-export-center-label");
    group.appendChild(
      createSvgText({
        className: "veCircularViewMiddleOfVectorText",
        fontSize: 14,
        text: shortenCenterTitle(title),
        y: -5,
      }),
    );
    group.appendChild(
      createSvgText({
        className: "veCircularViewMiddleOfVectorText",
        fontSize: 10,
        text: lengthLabel,
        y: 12,
      }),
    );
    node.replaceWith(group);
  });
};

const addExportMetadata = (svgElement, { lengthLabel, title }) => {
  svgElement.setAttributeNS(XMLNS, "xmlns", SVG_NS);
  svgElement.setAttributeNS(XMLNS, "xmlns:xlink", XLINK_NS);
  svgElement.setAttribute("data-ibioflow-export", "circular-map");
  svgElement.setAttribute("role", "img");

  const existingTitle = svgElement.querySelector(":scope > title");
  existingTitle?.remove();
  const titleNode = document.createElementNS(SVG_NS, "title");
  titleNode.textContent = `${title || "ibioflow map"} ${lengthLabel}`;
  svgElement.insertBefore(titleNode, svgElement.firstChild);

  const defs = document.createElementNS(SVG_NS, "defs");
  const style = document.createElementNS(SVG_NS, "style");
  style.setAttribute("type", "text/css");
  style.textContent = EXPORT_STYLE;
  defs.appendChild(style);
  svgElement.insertBefore(defs, titleNode.nextSibling);
};

export const cloneCircularSvgForExport = (
  svgElement,
  { sequenceData = {} } = {},
) => {
  const clone = svgElement.cloneNode(true);
  const size = getSvgElementSize(clone);
  const title = sequenceData.name || "ibioflow map";
  const lengthLabel = sequenceLengthLabel(sequenceData);

  clone.setAttribute("width", String(size.width));
  clone.setAttribute("height", String(size.height));
  clone.setAttribute("preserveAspectRatio", "xMidYMid meet");
  clone.style.background = "#ffffff";
  replaceForeignObjects(clone, { lengthLabel, title });
  addExportMetadata(clone, { lengthLabel, title });

  return { size, svgElement: clone, title };
};

export const serializeSvgElement = (svgElement) => {
  const serialized = new XMLSerializer().serializeToString(svgElement);
  return serialized.startsWith("<?xml")
    ? serialized
    : `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;
};

export const svgTextToPngBlob = async ({ dpi, svgText, size }) => {
  const raster = getRasterDimensions({ dpi, ...size });
  const svgBlob = new Blob([svgText], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const image = new Image();
    image.decoding = "async";
    const loaded = new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Could not render SVG image"));
    });
    image.src = url;
    await loaded;

    const canvas = document.createElement("canvas");
    canvas.width = raster.width;
    canvas.height = raster.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context is unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not encode PNG"));
        },
        "image/png",
        1,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const domElementToStandaloneSvgText = (
  element,
  { sequenceData = {} },
) => {
  const size = getDomElementSize(element);
  const rootRect = element.getBoundingClientRect();
  const title = sequenceData.name || "ibioflow linear map";
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttributeNS(XMLNS, "xmlns", SVG_NS);
  svg.setAttribute("width", String(size.width));
  svg.setAttribute("height", String(size.height));
  svg.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("data-ibioflow-export", "linear-map");

  const titleNode = document.createElementNS(SVG_NS, "title");
  titleNode.textContent = `${title} ${sequenceLengthLabel(sequenceData)}`;
  svg.appendChild(titleNode);

  const background = document.createElementNS(SVG_NS, "rect");
  background.setAttribute("x", "0");
  background.setAttribute("y", "0");
  background.setAttribute("width", String(size.width));
  background.setAttribute("height", String(size.height));
  background.setAttribute("fill", "#ffffff");
  svg.appendChild(background);

  appendNestedSvgFragments(element, svg, rootRect);
  appendHtmlShapeFragments(element, svg, rootRect);
  appendHtmlTextFragments(element, svg, rootRect);

  return { size, svgText: serializeSvgElement(svg) };
};

export const svgTextToSvgElement = (svgText) => {
  const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const parserError = parsed.querySelector("parsererror");
  if (parserError) {
    throw new Error(parserError.textContent || "Could not parse SVG export");
  }
  return parsed.documentElement;
};

export const svgElementToPdfBlob = async ({ svgElement, size }) => {
  const orientation = size.width > size.height ? "l" : "p";
  const doc = new jsPDF(orientation, "pt", [size.width, size.height]);
  await doc.svg(svgElement, {
    height: size.height,
    width: size.width,
    x: 0,
    y: 0,
  });
  return new Blob([doc.output("arraybuffer")], {
    type: "application/pdf",
  });
};

export const exportCircularMap = async ({
  dpi,
  format,
  sequenceData,
  svgElement,
}) => {
  const exportSvg = cloneCircularSvgForExport(svgElement, { sequenceData });
  const baseFileName = buildMapExportFileName(
    sequenceData?.name || "ibioflow-map",
    format,
  );
  const svgText = serializeSvgElement(exportSvg.svgElement);

  if (format === "svg") {
    return await saveExportBlob({
      blob: new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }),
      extension: "svg",
      fileName: baseFileName,
      mimeName: "SVG",
    });
  }

  if (format === "png") {
    const pngBlob = await svgTextToPngBlob({
      dpi,
      size: exportSvg.size,
      svgText,
    });
    return await saveExportBlob({
      blob: pngBlob,
      extension: "png",
      fileName: baseFileName,
      mimeName: "PNG",
    });
  }

  if (format === "pdf") {
    const pdfBlob = await svgElementToPdfBlob({
      size: exportSvg.size,
      svgElement: exportSvg.svgElement,
    });
    return await saveExportBlob({
      blob: pdfBlob,
      extension: "pdf",
      fileName: baseFileName,
      mimeName: "PDF",
    });
  }

  throw new Error(`Unsupported map export format: ${format}`);
};

export const exportLinearMap = async ({
  dpi,
  element,
  format,
  sequenceData,
}) => {
  const { size, svgText } = domElementToStandaloneSvgText(element, {
    sequenceData,
  });
  const fileName = buildMapExportFileName(
    sequenceData?.name || "ibioflow-map",
    format,
    "linear-map",
  );

  if (format === "svg") {
    return await saveExportBlob({
      blob: new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }),
      extension: "svg",
      fileName,
      mimeName: "SVG",
    });
  }

  if (format === "png") {
    return await saveExportBlob({
      blob: await svgTextToPngBlob({ dpi, size, svgText }),
      extension: "png",
      fileName,
      mimeName: "PNG",
    });
  }

  if (format === "pdf") {
    return await saveExportBlob({
      blob: await svgElementToPdfBlob({
        size,
        svgElement: svgTextToSvgElement(svgText),
      }),
      extension: "pdf",
      fileName,
      mimeName: "PDF",
    });
  }

  throw new Error(`Unsupported map export format: ${format}`);
};
