import "./style.css";

import { lazy, Suspense } from "react";
import {
  HashRouter as Router,
  Redirect,
  Route,
  Switch,
} from "react-router-dom";

import Library from "@/pages/Library";

const Editor = lazy(() => import("@/pages/Editor"));
const SequencingResults = lazy(() => import("@/pages/SequencingResults"));
const Tools = lazy(() => import("@/pages/Tools"));

type RouteRenderProps = {
  history: { push: (path: string) => void; replace: (path: string) => void };
  location: { search: string };
  match: { params: { id?: string } };
};

const RouteLoading = () => (
  <div className="ibf-route-loading" aria-hidden="true">
    <span />
  </div>
);

const Routes = () => {
  return (
    <Router>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%",
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <Suspense fallback={<RouteLoading />}>
          <Switch>
            <Route exact path="/library" component={Library} />
            <Route
              exact
              path="/sequencing-results"
              render={(routeProps: RouteRenderProps) => (
                <SequencingResults {...routeProps} />
              )}
            />
            <Route
              exact
              path="/tools"
              render={(routeProps: RouteRenderProps) => (
                <Tools {...routeProps} />
              )}
            />
            {/* /verify retired: verification now lives in the editor (dock Verify
                tab + read-track panel). Old links fall through to the redirect. */}
            <Route
              path="/editor/:id"
              render={(routeProps: RouteRenderProps) => (
                <Editor {...routeProps} />
              )}
            />
            <Redirect to="/library" />
          </Switch>
        </Suspense>
      </div>
    </Router>
  );
};

export default Routes;
