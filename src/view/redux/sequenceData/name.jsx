import { createReducer } from "redux-act";
import createAction from "../utils/createMetaAction";
import { langFormat } from "../../../lang";

// ------------------------------------
// Actions
// ------------------------------------
export const sequenceNameUpdate = createAction("sequenceNameUpdate");

// ------------------------------------
// Reducer
// ------------------------------------
export default createReducer(
  {
    [sequenceNameUpdate]: (state, payload) => {
      return payload;
    }
  },
  langFormat('10025')
);
