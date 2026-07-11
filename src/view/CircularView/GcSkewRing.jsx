import React from "react";

import getAngleForPositionMidpoint from "./getAngleForPositionMidpoint";

// GC-skew ring: the CUMULATIVE (G-C)/(G+C) curve drawn as a thin line just
// inside the GC-content band. Its global minimum and maximum classically mark
// the replication origin / terminus for bacterial replicons — shown here as
// small green (min) and coral (max) markers, no biological label asserted.
// `skewData` is the golden-tested cumulativeGcSkew windows [{end, cumulative}].
// Geometry origin-centered; parent applies rotation, so raw angles.
const RING_AMP = 11;

export default function GcSkewRing({
  radius = 0,
  sequenceLength = 0,
  skewData = [],
}) {
  if (skewData.length < 2 || !sequenceLength) {
    return { component: null, height: 0 };
  }
  const base = radius + RING_AMP + 2;
  const vals = skewData.map((w) => w.cumulative);
  const maxAbs = Math.max(1e-9, ...vals.map((v) => Math.abs(v)));
  const angleOf = (w) =>
    getAngleForPositionMidpoint(Math.max(0, w.end - 1), sequenceLength);
  const radiusOf = (w) => base + (w.cumulative / maxAbs) * RING_AMP;
  const xy = (r, th) => [r * Math.sin(th), -r * Math.cos(th)];

  let d = "";
  skewData.forEach((w, i) => {
    const [x, y] = xy(radiusOf(w), angleOf(w));
    d += `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)} `;
  });

  let minI = 0;
  let maxI = 0;
  vals.forEach((v, i) => {
    if (v < vals[minI]) minI = i;
    if (v > vals[maxI]) maxI = i;
  });
  const marker = (i, color) => {
    const [x, y] = xy(radiusOf(skewData[i]), angleOf(skewData[i]));
    return (
      <circle
        cx={x}
        cy={y}
        r={2.3}
        style={{ fill: color, stroke: "#ffffff", strokeWidth: 0.5 }}
      />
    );
  };

  return {
    component: (
      <g key="veGcSkewRing" className="veGcSkewRing">
        <circle
          r={base}
          style={{
            fill: "none",
            stroke: "#c9ccd4",
            strokeWidth: 0.4,
            strokeDasharray: "2 3",
          }}
        />
        <path
          d={d}
          fill="none"
          stroke="#8a5cc0"
          strokeWidth={1}
          strokeLinejoin="round"
        />
        {marker(minI, "#1d9e75")}
        {marker(maxI, "#d85a30")}
      </g>
    ),
    height: RING_AMP * 2 + 4,
  };
}
