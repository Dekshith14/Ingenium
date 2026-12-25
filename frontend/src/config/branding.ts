export type BrandTheme = "light" | "dark";
export type BrandLogoVariant = "full" | "symbol";

export const BRANDING = {
  productName: "Ingenium",
  fullProductName: "INGENIUM",
  tagline: "Beyond Interviews. Discover Potential.",
  description: "AI-Powered Interview Intelligence Platform",
  supportingDescription:
    "An intelligent hiring platform that transforms recruitment through adaptive AI interviews, automated coding evaluations, and comprehensive candidate intelligence.",
  browserTitle: "Ingenium | AI-Powered Interview Intelligence",
  url: "https://ingenium.ai/",
  logos: {
    light: {
      full: "/brand/ingenium-light-logo.svg",
      symbol: "/brand/ingenium-light-symbol.svg",
    },
    dark: {
      full: "/brand/ingenium-dark-logo.svg",
      symbol: "/brand/ingenium-dark-symbol.svg",
    },
  },
  dimensions: {
    full: { width: 560, height: 120 },
    symbol: { width: 160, height: 160 },
  },
  favicon: {
    default: "/brand/ingenium-dark-symbol.svg",
    light: "/brand/ingenium-light-symbol.svg",
    dark: "/brand/ingenium-dark-symbol.svg",
  },
  metadata: {
    title: "Ingenium | AI-Powered Interview Intelligence",
    ogTitle: "Ingenium | Beyond Interviews. Discover Potential.",
    description:
      "An intelligent hiring platform that transforms recruitment through adaptive AI interviews, automated coding evaluations, and comprehensive candidate intelligence.",
    keywords:
      "Ingenium, AI interview platform, automated candidate screening, AI recruitment software, coding assessment platform, behavioural assessment, interview proctoring software, technical hiring intelligence",
    themeColorDark: "#222126",
    themeColorLight: "#f8f7f3",
  },
} as const;

export function getBrandLogoSrc(variant: BrandLogoVariant, theme: BrandTheme): string {
  return BRANDING.logos[theme][variant];
}
