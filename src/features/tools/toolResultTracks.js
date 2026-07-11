import { isDocumentContext } from "./resultArtifactContext.js";
import { isToolRunProvenance } from "./toolRunProvenance.js";

const TRACK_STYLES = Object.freeze({
  comparison: Object.freeze({
    color: "#db2777",
    background: "rgba(219, 39, 119, 0.3)",
    fill: "rgba(219, 39, 119, 0.46)",
  }),
  coverage: Object.freeze({
    color: "#059669",
    background: "rgba(5, 150, 105, 0.3)",
    fill: "rgba(5, 150, 105, 0.46)",
  }),
  digest: Object.freeze({
    color: "#2563eb",
    background: "rgba(37, 99, 235, 0.3)",
    fill: "rgba(37, 99, 235, 0.46)",
  }),
  junction: Object.freeze({
    color: "#d97706",
    background: "rgba(217, 119, 6, 0.42)",
    fill: "rgba(217, 119, 6, 0.62)",
  }),
  pcr: Object.freeze({
    color: "#7c3aed",
    background: "rgba(124, 58, 237, 0.3)",
    fill: "rgba(124, 58, 237, 0.46)",
  }),
  variant: Object.freeze({
    color: "#dc2626",
    background: "rgba(220, 38, 38, 0.4)",
    fill: "rgba(220, 38, 38, 0.62)",
  }),
});

const mod = (value, length) => ((value % length) + length) % length;

/**
 * @param {{
 *   circular?: boolean,
 *   color?: string,
 *   context: import("./resultArtifactContext.js").DocumentContext,
 *   end: number,
 *   group?: string,
 *   id: string,
 *   kind: string,
 *   label: string,
 *   provenance?: object,
 *   sequenceLength: number,
 *   start: number
 * }} options
 */
export const createToolResultTrack = ({
  circular = false,
  color,
  context,
  end,
  group,
  id,
  kind,
  label,
  provenance,
  sequenceLength,
  start,
}) => {
  if (
    !id ||
    !label ||
    !isDocumentContext(context) ||
    !TRACK_STYLES[kind] ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    !Number.isInteger(sequenceLength) ||
    sequenceLength <= 0
  ) {
    return null;
  }

  const normalizedStart = circular
    ? mod(start, sequenceLength)
    : Math.max(0, Math.min(sequenceLength - 1, start));
  const normalizedEnd = circular
    ? mod(end, sequenceLength)
    : Math.max(0, Math.min(sequenceLength - 1, end));
  if (!circular && normalizedEnd < normalizedStart) return null;

  return Object.freeze({
    color:
      typeof color === "string" && color.trim()
        ? color.trim()
        : TRACK_STYLES[kind].color,
    end: normalizedEnd,
    group: typeof group === "string" && group.trim() ? group.trim() : undefined,
    id: String(id),
    kind,
    label: String(label),
    provenance: isToolRunProvenance(provenance) ? provenance : undefined,
    context,
    start: normalizedStart,
    visible: true,
  });
};

/**
 * @param {{
 *   circular?: boolean,
 *   context: object,
 *   junctions?: Array<{pos?: number}>,
 *   label: string,
 *   provenance?: object,
 *   sequenceLength: number
 * }} options
 */
export const junctionResultTracks = ({
  circular = false,
  context,
  junctions = [],
  label,
  provenance,
  sequenceLength,
}) => {
  if (!Number.isInteger(sequenceLength) || sequenceLength <= 0) return [];
  return junctions.flatMap((junction, index) => {
    const position = Number(junction?.pos);
    if (!Number.isInteger(position) || position < 0) return [];
    // Junction positions are inter-base boundaries. Anchor the visual marker to
    // the upstream base so a boundary at 0/length is shown at the circular
    // origin without pretending the junction is a full nucleotide interval.
    const anchor = position === 0 ? sequenceLength - 1 : position - 1;
    const track = createToolResultTrack({
      circular,
      context,
      end: anchor,
      id: `clone-junction-${index + 1}-${position}`,
      kind: "junction",
      label: `${label} ${index + 1}`,
      provenance,
      sequenceLength,
      start: anchor,
    });
    return track ? [track] : [];
  });
};

export const upsertToolResultTrack = (tracks, nextTrack) => {
  const next = Array.isArray(tracks) ? tracks.slice() : [];
  const index = next.findIndex((track) => track.id === nextTrack.id);
  if (index === -1) next.push(nextTrack);
  else next[index] = nextTrack;
  return next;
};

export const toOveSelectionLayer = (track) => {
  const visual = TRACK_STYLES[track.kind] || TRACK_STYLES.pcr;
  return {
    className: `clonebench-tool-result clonebench-tool-result--${track.kind}`,
    color: track.color || visual.color,
    customTitle: track.label,
    end: track.end,
    hideCarets: true,
    height:
      track.kind === "digest" || track.kind === "coverage"
        ? 4
        : track.kind === "junction" || track.kind === "variant"
          ? 8
          : undefined,
    id: track.id,
    start: track.start,
    style: {
      background: visual.background,
      fill: track.color || visual.color,
      opacity:
        track.kind === "digest" || track.kind === "coverage"
          ? 0.34
          : track.kind === "junction" || track.kind === "variant"
            ? 0.74
            : 0.5,
    },
  };
};
