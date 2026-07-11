import "@/style.css";
import "@/theme.css";

import { useEffect } from "react";
import { Provider } from "react-redux";

import Routes from "@/router";

import store from "./store.js";

function App() {
  // Apply the saved theme app-wide at startup. Without this, the dark-mode
  // preference only took effect once the editor's menu-bar toggle rendered, so
  // Library / Verify / Tools loaded light even when dark was chosen.
  useEffect(() => {
    const dark = localStorage.getItem("darkTheme") === "true";
    document.body.classList.toggle("bp3-dark", dark);
  }, []);

  return (
    <Provider store={store}>
      <Routes />
    </Provider>
  );
}

export default App;
