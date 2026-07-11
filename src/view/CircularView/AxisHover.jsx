import React, { useMemo, useState } from "react";
import { getClientX, getClientY } from "../utils/editorUtils";
import { getPositionFromAngle, normalizePositionByRangeLength } from "@teselagen/range-utils";
import { isNumber, throttle } from "lodash";
import positionAnnotationOnCircle from "./positionAnnotationOnCircle";
import { normalizeAngle } from "./normalizeAngle";
import shouldFlipText from "./shouldFlipText";

const getNearestCursorPositionToMouseEvent = (
  event = {},
  sequenceLength = 1,
  rotationRadians = 0,
  isProtein = false
) => {
  const clientX = getClientX(event);
  const clientY = getClientY(event);
  if (!clientX) {
    return { position: -1, angle: 0, show: false };
  }
  const boundingRect = event.currentTarget.getBoundingClientRect();
  //get relative click positions
  const clickX = clientX - boundingRect.left - boundingRect.width / 2;
  const clickY = clientY - boundingRect.top - boundingRect.height / 2;
  const max_r = (document.getElementById(circle1Id)?.getBoundingClientRect().width ?? 0) / 2
  const min_r = (document.getElementById(circle2Id)?.getBoundingClientRect().width ?? 0) / 2
  const r = Math.sqrt((clickX) ** 2 + (clickY) ** 2)
  if (max_r && min_r && r >= min_r && r <= max_r) {
    //get angle
    let angle = Math.atan2(clickY, clickX) + Math.PI / 2 - rotationRadians;
    if (angle < 0) angle += Math.PI * 2; //normalize the angle if necessary
    let nearestCaretPos =
      sequenceLength === 0
        ? 0
        : normalizePositionByRangeLength(
          getPositionFromAngle(angle, sequenceLength, true),
          sequenceLength
        ); //true because we're in between positions
    if (isProtein) {
      nearestCaretPos = Math.round(nearestCaretPos / 3) * 3;
    }
    return { position: nearestCaretPos + 1, show: true }
  }
  return { position: -1, show: false };

}
const Pi = Math.PI
const circle1Id = 'circle_1_Id'
const circle2Id = 'circle_2_Id'
function Axis({
  radius = 0,
  showAxisNumbers = false,
  tickMarkHeight = 5,
  textOffset = 15,
  ringThickness = 10,
  zoomLevel = 1,
  rotationRadians = 0,
  sequenceLength = 1
}) {
  const height =
    (ringThickness + (showAxisNumbers ? textOffset + tickMarkHeight : 0)) /
    zoomLevel;
  const radiusToUse = showAxisNumbers
    ? radius + textOffset + tickMarkHeight
    : radius;
  const r1 = radiusToUse + ringThickness + 20
  const r2 = radiusToUse + ringThickness
  const r3 = radiusToUse
  const [point, setPoint] = useState({
    position: 0,
    show: false
  })
  const handleMove1 = throttle((e) => {
    const positionValue = getNearestCursorPositionToMouseEvent(e, sequenceLength, rotationRadians, false);
    const { position, show } = positionValue
    setPoint({ position, show })
  }, 500)

  const startAngle = 2 * Pi * ((point.position - 0.5) / (sequenceLength));
  const transform = useMemo(() => {
    const { show } = point
    if (!show) return ''
    if (!isNumber(startAngle)) {
      console.error("we've got a problem!");
    }
    const p = positionAnnotationOnCircle({
      sAngle: normalizeAngle(startAngle - Pi),
      eAngle: normalizeAngle(startAngle - Pi),
      height: 0
    });
    return p.transform
  }, [point, startAngle])
  const shouldFlip = shouldFlipText(startAngle + rotationRadians);
  const component = (
    <g key="veAxis" className="veAxis">
      <circle
        id={circle1Id}
        className="veAxisLine veAxisOuter"
        key="circleOuter"
        r={r2}
        style={{ fill: "#ffffff00", stroke: "black", strokeWidth: 0.5 }}
        onMouseMove={handleMove1}
      />
      <circle
        id={circle2Id}
        className="veAxisLine veAxisInner"
        key="circle"
        r={r3}
        style={{ fill: "#ffffff00", stroke: "black", strokeWidth: 0.5 }}
      />
      {point.show &&
        <g
          className="veLabels"
          transform={transform}
        >
          <text
            transform={`translate(${0},${r1}) ${(shouldFlip ? "" : "rotate(180)")}`}
            style={{
              textAnchor: "middle",
              dominantBaseline: "central",
              fontSize: "small"
            }}
          >
            {point.position}
          </text>
          <line
            strokeWidth="1.5px"
            x1={0}
            y1={r2 + 8}
            x2={0}
            y2={r3 - 4}
            stroke="black"
          />
        </g>}
    </g >
  );
  return {
    component,
    height
  };
}

export default Axis;
