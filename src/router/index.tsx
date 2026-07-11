import "./style.css";

import {
  HashRouter as Router,
  Redirect,
  Route,
  Switch,
} from "react-router-dom";

import Editor from "@/pages/Editor";
import Library from "@/pages/Library";
import SequencingResults from "@/pages/SequencingResults";
import Tools from "@/pages/Tools";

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
            path="/sequencing-results"
            component={SequencingResults}
          />
          <Route exact path="/tools" component={Tools} />
          {/* /verify retired: verification now lives in the editor (dock Verify
              tab + read-track panel). Old links fall through to the redirect. */}
          <Route path="/editor/:id" component={Editor} />
          <Redirect to="/library" />
        </Switch>
      </div>
    </Router>
  );
};

export default Routes;
