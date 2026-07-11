import ReactDOM from "react-dom/client";

import App from "./App";

const rootContainer = document.getElementById("root");
if (rootContainer) {
  ReactDOM.createRoot(rootContainer).render(<App />);
}
