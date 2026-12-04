import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  BRANDING,
  BrandLogoVariant,
  BrandTheme,
  getBrandLogoSrc,
} from "@/config/branding";

export interface BrandLogoProps {
  variant?: BrandLogoVariant | "icon";
  theme?: "auto" | BrandTheme;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  width?: number | string;
  height?: number | string;
  subtitle?: string;
  showTagline?: boolean;
  alt?: string;
  className?: string;
  imgClassName?: string;
}

const sizeClasses: Record<
  NonNullable<BrandLogoProps["size"]>,
  { full: string; symbol: string; subtitle: string }
> = {
  xs: { full: "h-6", symbol: "h-6 w-6", subtitle: "text-[9px]" },
  sm: { full: "h-7", symbol: "h-7 w-7", subtitle: "text-[9px]" },
  md: { full: "h-9", symbol: "h-9 w-9", subtitle: "text-[10px]" },
  lg: { full: "h-11", symbol: "h-11 w-11", subtitle: "text-[11px]" },
  xl: { full: "h-14", symbol: "h-14 w-14", subtitle: "text-xs" },
};

function detectDocumentTheme(): BrandTheme {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (root.classList.contains("light")) return "light";
    if (root.classList.contains("dark")) return "dark";
  }
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // Ignore storage access errors
    }
  }
  return "dark";
}

export function BrandLogo({
  variant = "full",
  theme = "auto",
  size = "md",
  width,
  height,
  subtitle,
  showTagline = false,
  alt,
  className,
  imgClassName,
}: BrandLogoProps) {
  const [systemTheme, setSystemTheme] = useState<BrandTheme>(detectDocumentTheme);

  useEffect(() => {
    if (theme !== "auto" || typeof document === "undefined") return;

    const syncTheme = () => {
      setSystemTheme(detectDocumentTheme());
    };

    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    window.addEventListener("storage", syncTheme);

    return () => {
      observer.disconnect();
      window.removeEventListener("storage", syncTheme);
    };
  }, [theme]);

  const resolvedTheme: BrandTheme = theme === "auto" ? systemTheme : theme;
  const resolvedVariant: BrandLogoVariant =
    variant === "icon" || variant === "symbol" ? "symbol" : "full";

  const src = getBrandLogoSrc(resolvedVariant, resolvedTheme);
  const intrinsic = BRANDING.dimensions[resolvedVariant];
  const sizeConfig = sizeClasses[size];

  const resolvedSubtitle =
    subtitle ?? (showTagline && resolvedVariant === "full" ? BRANDING.tagline : undefined);

  const label =
    alt ??
    (resolvedVariant === "symbol"
      ? `${BRANDING.productName} symbol`
      : `${BRANDING.productName} — ${BRANDING.description}`);

  const customDimensions =
    width !== undefined || height !== undefined
      ? { width, height }
      : undefined;

  return (
    <div
      className={cn(
        "inline-flex flex-col items-start justify-center select-none shrink-0",
        className
      )}
    >
      <img
        src={src}
        alt={label}
        width={intrinsic.width}
        height={intrinsic.height}
        loading="eager"
        decoding="async"
        draggable={false}
        style={customDimensions}
        className={cn(
          "block w-auto object-contain shrink-0 transition-opacity duration-150",
          resolvedVariant === "full"
            ? cn("aspect-[650/160] rounded-md", !customDimensions && sizeConfig.full)
            : cn("aspect-square rounded-lg", !customDimensions && sizeConfig.symbol),
          imgClassName
        )}
      />
      {resolvedSubtitle && (
        <span
          className={cn(
            "font-mono tracking-wider uppercase mt-1 leading-none text-muted-foreground/85",
            sizeConfig.subtitle
          )}
        >
          {resolvedSubtitle}
        </span>
      )}
    </div>
  );
}

export default BrandLogo;
