import type { Config, Theme } from "@coinbase/cdp-react";

const isProduction =
  typeof window !== "undefined" &&
  window.location.hostname === "app.goalfi.io";

export const cdpConfig: Config = {
  projectId: "feea9238-651d-41e3-9490-d07145fa7ed9", // Hardcoded per request
  disableAnalytics: true,
  ethereum: {
    createOnLogin: "smart",
  },
  appName: isProduction ? "GoalFi" : "GoalFi Playground",
  appLogoUrl: "",
  authMethods: ["email"],
  showCoinbaseFooter: false,
};

export const cdpTheme: Partial<Theme> = {
  "colors-bg-default": "#060A14",
  "colors-bg-alternate": "#101B29",
  "colors-bg-primary": "#00E676",
  "colors-bg-secondary": "#1A2B3C",
  "colors-fg-default": "#F1F8FF",
  "colors-fg-muted": "#9EBAD3",
  "colors-fg-primary": "#00E676",
  "colors-fg-onPrimary": "#060A14",
  "colors-fg-onSecondary": "#F1F8FF",
  "colors-fg-positive": "#00E676",
  "colors-fg-negative": "#FF4444",
  "colors-fg-warning": "#DDAA33",
  "colors-line-default": "#273241",
  "colors-line-heavy": "#3B4C61",
  "borderRadius-banner": "var(--cdp-web-borderRadius-xl)",
  "borderRadius-cta": "var(--cdp-web-borderRadius-full)",
  "borderRadius-link": "var(--cdp-web-borderRadius-full)",
  "borderRadius-input": "var(--cdp-web-borderRadius-lg)",
  "borderRadius-select-trigger": "var(--cdp-web-borderRadius-lg)",
  "borderRadius-select-list": "var(--cdp-web-borderRadius-lg)",
  "borderRadius-modal": "var(--cdp-web-borderRadius-xl)",
};
