import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Paleta por aplicativo (definida no build via VITE_APP_THEME).
document.documentElement.dataset.app = (import.meta.env.VITE_APP_THEME as string | undefined) ?? "";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);