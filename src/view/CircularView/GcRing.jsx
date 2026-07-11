import React from "react";

import getAngleForPositionMidpoint from "./getAngleForPositionMidpoint";

// GC-content ring for the circular map (SnapGene/Benchling-style). A FILLED
// band whose outer edge rises with the local (G+C) fraction, so it reads
// clearly even as an inner ring (thin per-window spokes were too faint).
// `gcData` is the golden-tested gcContentTrack windows [{start,end,gc}].
// Geometry is origin-centered like Axis.jsx; the parent CircularView applies
// map rotation, so we draw at raw position angles. A dashed circle marks the
// mean GC level.
const RING_THICKNESS = 18;

export default function GcRing({ radius = 0, sequenceLength = 0, gcData = [] }) {
  if (!gcData.length || !sequenceLength) {
    return { component: null, height: 0 };
  }
  const inner = radius + 2;
  const mean =
    gcData.reduce((sum, w) => sum + w.gc, 0) / Math.max(1, gcData.length);
  const angleOf = (w) =>
    getAngleForPositionMidpoint((w.start + w.end) / 2, sequenceLength);
  // Point on the origin-centered circle: 0 at 12 o'clock, clockwise.
  const pt = (r, theta) =>
    `${(r * Math.sin(theta)).toFixed(1)} ${(-r * Math.cos(theta)).toFixed(1)}`;
  const outerR = (w) => inner + w.gc * RING_THICKNESS;

  // Filled band: outer wiggle edge, then back along the inner baseline.
  let d = `M ${pt(outerR(gcData[0]), angleOf(gcData[0]))}`;
  for (let i = 1; i < gcData.length; i++) {
    d += ` L ${pt(outerR(gcData[i]), angleOf(gcData[i]))}`;
  }
  for (let i = gcData.length - 1; i >= 0; i--) {
    d += ` L ${pt(inner, angleOf(gcData[i]))}`;
  }
  d += " Z";

  return {
    component: (
      <g key="veGcRing" className="veGcRing">
        <path
          d={d}
          fill="rgba(29,158,117,0.18)"
          stroke="rgba(29,158,117,0.55)"
          strokeWidth={0.7}
          strokeLinejoin="round"
        />
        <circle
          r={inner}
          style={{ fill: "none", stroke: "#9aa0ad", strokeWidth: 0.5 }}
        />
        <circle
          r={inner + mean * RING_THICKNESS}
          style={{
            fill: "none",
            stroke: "#4f8f7a",
            strokeWidth: 0.5,
            strokeDasharray: "3 3",
          }}
        />
      </g>
    ),
    height: RING_THICKNESS + 4,
  };
}
