import "./style.css";

import {
  HashRouter as Router,
  Redirect,
  Route,
  Switch,
} from "react-router-dom";

import DataDrive from "@/pages/DataDrive";
import Editor from "@/pages/Editor";
import Library from "@/pages/Library";
import LicensePage from "@/pages/License";
import type { SequencingDraft } from "@/pages/SequencingResults";
import SequencingResults from "@/pages/SequencingResults";
import Tasks from "@/pages/Tasks";
import Tools from "@/pages/Tools";

type RouteRenderProps = {
  history: {
    push: (path: string, state?: { sequencingDraft?: SequencingDraft }) => void;
    replace: (path: string) => void;
  };
  location: {
    search: string;
    state?: { sequencingDraft?: SequencingDraft };
  };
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
            path="/data/sequencing"
            render={(routeProps: RouteRenderProps) => (
              <DataDrive {...routeProps} />
            )}
          />
          <Route
            exact
            path="/data/sequencing/import"
            render={(routeProps: RouteRenderProps) => (
              <SequencingResults {...routeProps} surface="data" />
            )}
          />
          <Route
            exact
            path="/tasks/new/sequencing"
            render={(routeProps: RouteRenderProps) => (
              <SequencingResults {...routeProps} surface="task" />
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
          <Redirect exact from="/data" to="/library" />
          <Redirect exact from="/data/library" to="/library" />
          {/* Compatibility for bookmarks created before Data and Tasks became
              separate sequencing surfaces. */}
          <Redirect exact from="/sequencing-results" to="/data/sequencing" />
          <Redirect exact from="/verify" to="/data/sequencing" />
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
