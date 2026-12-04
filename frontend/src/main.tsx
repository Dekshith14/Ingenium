import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { BRANDING } from "@/config/branding";

// Initialize persisted theme before first render to prevent theme/logo flash
if (typeof document !== "undefined") {
  let savedTheme: string | null = null;
  try {
    savedTheme = window.localStorage.getItem("theme");
  } catch {
    savedTheme = null;
  }
  const activeTheme = savedTheme === "light" ? "light" : "dark";
  document.documentElement.classList.toggle("light", activeTheme === "light");
  document.documentElement.classList.toggle("dark", activeTheme === "dark");

  const faviconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (faviconEl) {
    faviconEl.href = BRANDING.favicon[activeTheme];
  }
}

createRoot(document.getElementById("root")!).render(<App />);
