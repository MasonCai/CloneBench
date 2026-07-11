import React from 'react'

function Axis({
  radius = 0,
  showAxisNumbers = false,
  tickMarkHeight = 5,
  textOffset = 15,
  ringThickness = 10,
  zoomLevel = 1,
}) {
  const height =
    (ringThickness + (showAxisNumbers ? textOffset + tickMarkHeight : 0)) /
    zoomLevel;
  const radiusToUse = showAxisNumbers
    ? radius + textOffset + tickMarkHeight
    : radius;
  const r2 = radiusToUse + ringThickness
  const r3 = radiusToUse


  const component = (
    <g key="veAxis" className="veAxis">
      <circle
        className="veAxisLine veAxisOuter"
        key="circleOuter"
        r={r2}
        style={{ fill: "#ffffff00", stroke: "black", strokeWidth: 0.5 }}
      />
      <circle
        className="veAxisLine veAxisInner"
        key="circle"
        r={r3}
        style={{ fill: "#ffffff00", stroke: "black", strokeWidth: 0.5 }}
      />
    </g >
  );
  return {
    component,
    height
  };
}

export default Axis;
