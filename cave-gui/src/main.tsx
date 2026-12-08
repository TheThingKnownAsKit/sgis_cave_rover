import React from "react";
import ReactDOM from "react-dom/client";
import "dockview/dist/styles/dockview.css";
import "./styles.css";
import App from "./App";
import { RobotProvider } from "./robot";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RobotProvider>
      <App />
    </RobotProvider>
  </React.StrictMode>,
);
