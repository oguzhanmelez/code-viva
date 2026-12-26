import "@fontsource-variable/gabarito";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/shantell-sans";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
