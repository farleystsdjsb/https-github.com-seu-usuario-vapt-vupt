import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { APP_ID } from "./api";
import "./styles.css";

// Paleta por aplicativo: o build define (VITE_APP_THEME); no site, o link ?app=admin escolhe a paleta do Painel ADM.
const BUILD_THEME = (import.meta.env.VITE_APP_THEME as string | undefined) ?? "";
document.documentElement.dataset.app = BUILD_THEME || (APP_ID === "admin" ? "admin" : "");

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);