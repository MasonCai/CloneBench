//./selectionLayer.js
import { langFormat } from "@/lang";
import { createReducer, createAction } from "redux-act";
// ------------------------------------
// Actions
// ------------------------------------
export const createYourOwnEnzymeUpdate = createAction(
  "CREATE_YOUR_OWN_ENZYME_UPDATE"
);
export const createYourOwnEnzymeReset = createAction(
  "CREATE_YOUR_OWN_ENZYME_RESET"
);
export const createYourOwnEnzymeClose = createAction(
  "CREATE_YOUR_OWN_ENZYME_CLOSE"
);

// ------------------------------------
// Reducer
// ------------------------------------
const initialValues = {
  name: langFormat("10543"),
  sequence: "ggatcc",
  chop_top_index: 1,
  chop_bottom_index: 5,
  isOpen: false
};
export default createReducer(
  {
    [createYourOwnEnzymeClose]: () => {
      return { ...initialValues, isOpen: false };
    },
    [createYourOwnEnzymeReset]: (state, payload = {}) => {
      return { ...initialValues, ...payload };
    },
    [createYourOwnEnzymeUpdate]: (state, payload) => {
      return payload;
    }
  },
  initialValues
);
