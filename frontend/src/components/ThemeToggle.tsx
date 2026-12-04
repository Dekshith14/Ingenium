import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BRANDING } from "@/config/branding";

export function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") return saved;
      return "dark"; // Default is dark
    }
    return "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.add("light");
      root.classList.remove("dark");
    } else {
      root.classList.remove("light");
      root.classList.add("dark");
    }
    localStorage.setItem("theme", theme);

    const faviconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (faviconEl) {
      faviconEl.href = BRANDING.favicon[theme];
    }
    const themeColorEl = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColorEl) {
      themeColorEl.content =
        theme === "light"
          ? BRANDING.metadata.themeColorLight
          : BRANDING.metadata.themeColorDark;
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-border/50 text-foreground/80 hover:text-foreground hover:bg-secondary/70 transition-all cursor-pointer"
      title={theme === "dark" ? "Switch to White Mode" : "Switch to Black Mode"}
      aria-label="Toggle Black and White Theme"
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4 text-primary transition-transform hover:rotate-45" />
      ) : (
        <Moon className="h-4 w-4 text-foreground transition-transform hover:-rotate-12" />
      )}
    </Button>
  );
}

export default ThemeToggle;
