import { createReducer } from "redux-act";
import createAction from "./utils/createMetaAction";

// ------------------------------------
// Actions
// ------------------------------------
export const serialPositionClear = createAction("Serial_POSITION_CLEAR");
export const serialPositionUpdate = createAction("Serial_POSITION_UPDATE");

// ------------------------------------
// Reducer
// ------------------------------------
export default createReducer(
  {
    SELECTION_LAYER_UPDATE: () => {
      //clear the caret if the selection layer is updated!
      return -1;
    },
    [serialPositionClear]: () => {
      return -1;
    },
    [serialPositionUpdate]: (unused, payload) => {
      return typeof payload === "string" ? parseInt(payload, 10) : payload;
    }
  },
  -1
);
