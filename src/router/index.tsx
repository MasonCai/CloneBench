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
            path="/tools"
            render={(routeProps: RouteRenderProps) => <Tools {...routeProps} />}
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
      </div>
    </Router>
  );
};

export default Routes;
