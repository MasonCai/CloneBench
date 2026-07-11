// optionally connect to the redux store
import {
  applyMiddleware,
  combineReducers,
  compose,
  legacy_createStore as createStore,
} from "redux";
import { reducer as form } from "redux-form";
import thunk from "redux-thunk";

import {
  vectorEditorMiddleware,
  vectorEditorReducer as VectorEditor,
} from "./view";

const composeEnhancer =
  (window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__ &&
    window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__({
      actionsDenylist: ["HOVEREDANNOTATIONUPDATE", "HOVEREDANNOTATIONCLEAR"],
      // actionSanitizer,
      latency: 1000,
      name: "openVE",
    })) ||
  compose;

const store = createStore(
  combineReducers({
    form,
    VectorEditor: VectorEditor(),
  }),
  undefined,
  composeEnhancer(
    applyMiddleware(thunk, vectorEditorMiddleware), // your store should be redux-thunk connected for the VectorEditor component to work
  ),
);

export default store;
