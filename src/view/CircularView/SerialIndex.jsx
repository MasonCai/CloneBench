import React from 'react'
import isNumber from "lodash/isNumber";
import { getRangeAngles } from "@teselagen/range-utils";
import positionAnnotationOnCircle from "./positionAnnotationOnCircle";
import shouldFlipText from "./shouldFlipText";

const SerialIndex = (({
  serialPosition = 1,
  sequenceLength = 1,
  onClick,
  innerRadius,
  outerRadius,
  rotationRadians = 0
}) => {
  const serialIndex = serialPosition - 0.5
  const { startAngle, endAngle } = getRangeAngles(
    { start: serialIndex, end: serialIndex },
    sequenceLength
  );
  if (!isNumber(startAngle)) {
    console.error("we've got a problem!");
  }
  const { transform } = positionAnnotationOnCircle({
    sAngle: startAngle,
    eAngle: endAngle,
    height: 0
  });
  const shouldFlip = shouldFlipText(startAngle + rotationRadians);
  return (
    <g
      onClick={onClick}
      transform={transform}
      className="veSerial veLabels"
    >
      <text
        transform={`translate(${0},${(outerRadius + 10) * (-1)}) ${(shouldFlip ? "rotate(180)" : "")}`}
        style={{
          textAnchor: "middle",
          dominantBaseline: "central",
          fontSize: "small"
        }}
      >
        {serialPosition}
      </text>
      <line
        strokeWidth="1.5px"
        x1={0}
        y1={-innerRadius}
        x2={0}
        y2={-outerRadius}
        strokeDasharray="2 2"
        // stroke="black"
      />
    </g>
  );
})

export default (SerialIndex);
