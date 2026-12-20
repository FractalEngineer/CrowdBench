import React from "react";
import ReactDOM from "react-dom/client";
import { RunPreview } from "./RunPreview";
import App from "./App";
import "./style.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {location.hash.startsWith("#review=") ? (
      <RunPreview payload={location.hash.slice(8)} />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
