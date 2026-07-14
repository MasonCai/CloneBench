import "./style.css";

import {
  HashRouter as Router,
  Redirect,
  Route,
  Switch,
} from "react-router-dom";

import Editor from "@/pages/Editor";
import Library from "@/pages/Library";
import LicensePage from "@/pages/License";
import SequencingResults from "@/pages/SequencingResults";
import Tasks from "@/pages/Tasks";
import Tools from "@/pages/Tools";

type RouteRenderProps = {
  history: { push: (path: string) => void; replace: (path: string) => void };
  location: { search: string };
  match: { params: { id?: string } };
};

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
        <Switch>
          <Route exact path="/library" component={Library} />
          <Route
            exact
            path="/license"
            render={(routeProps: RouteRenderProps) => (
              <LicensePage {...routeProps} />
            )}
          />
          <Route
            exact
            path="/sequencing-results"
            render={(routeProps: RouteRenderProps) => (
              <SequencingResults {...routeProps} />
            )}
          />
          <Route
            exact
            path="/tasks"
            render={(routeProps: RouteRenderProps) => <Tasks {...routeProps} />}
          />
          <Route
            exact
            path="/tools"
            render={(routeProps: RouteRenderProps) => <Tools {...routeProps} />}
          />
          {/* Compatibility for bookmarks created before the sequencing workspace
              replaced the standalone verification page. */}
          <Redirect exact from="/verify" to="/sequencing-results" />
          <Route
            path="/editor/:id"
            render={(routeProps: RouteRenderProps) => (
              <Editor {...routeProps} />
            )}
          />
          <Redirect to="/library" />
        </Switch>
      </div>
    </Router>
  );
};

export default Routes;
