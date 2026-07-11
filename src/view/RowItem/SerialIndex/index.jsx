import React from "react";
import classnames from "classnames";
import './style.css'

function SerialIndex(props) {
  const {
    charWidth,
    row,
    sequenceLength,
    serialPosition,
    isDraggable,
    leftMargin = 0,
    style,
    className = ""
  } = props;

  if (
    (row.start <= serialPosition && row.end + 1 >= serialPosition) ||
    (row.end === sequenceLength - 1 && row.end < serialPosition)
  ) {
    //the second logical operator catches the special case where we're at the very end of the sequence..

    const cursorEl = (
      <div className={classnames(
        {
          notClickable: !isDraggable
        },
        'veSerial',
        "veRowViewSerialIndexView",
        className
      )}
        style={{
          left: leftMargin + (serialPosition - row.start - 0.5) * charWidth -0.5,
          ...style
        }}
      >
        <div
          className={classnames(
            "veRowViewSerialIndex",
            className
          )}

        />
        <span>{serialPosition}</span>
      </div >
    );
    return cursorEl;
  } else {
    return null;
  }
}

export default SerialIndex;
// export default pure(Caret);
