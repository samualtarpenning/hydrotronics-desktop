import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/obsidian.css";
import "./styles/timers.css";
import "./styles/updates.css";
import "./styles/refresh.css";
import "./reports/reports.css";
import "./styles/loaders.css";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
