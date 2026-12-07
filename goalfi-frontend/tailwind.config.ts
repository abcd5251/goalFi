import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      fontFamily: {
        sans: ['Space Grotesk', 'system-ui', '-apple-system', 'sans-serif'],
        heading: ['Space Grotesk', 'sans-serif'],
        secondary: ['Space Grotesk', 'sans-serif'],
        oxanium: ['Oxanium', 'sans-serif'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        goalfi: {
          bg: "hsl(var(--goalfi-bg))",
          surface: "hsl(var(--goalfi-surface))",
          "tab-container": "hsl(var(--goalfi-tab-container))",
          "panel-red": "hsl(var(--goalfi-panel-red))",
          "card-red": "hsl(var(--goalfi-card-red))",
          "panel-yellow": "hsl(var(--goalfi-panel-yellow))",
          "card-yellow": "hsl(var(--goalfi-card-yellow))",
          "tab-active-badge": "hsl(var(--goalfi-tab-active-badge))",
          "card-ai": "hsl(var(--goalfi-card-ai))",
          "neon-blue": "hsl(var(--goalfi-neon-blue))",
          "neon-green": "hsl(var(--goalfi-neon-green))",
          lime: "hsl(var(--goalfi-lime))",
          "warning-red": "hsl(var(--goalfi-warning-red))",
          gold: "hsl(var(--goalfi-gold))",
          muted: "hsl(var(--goalfi-muted))",
          "card-dark": "hsl(var(--goalfi-card-dark))",
          orange: "hsl(var(--goalfi-orange))",
        },
        risk: {
          profit: "rgb(var(--risk-profit) / <alpha-value>)",
          loss: "rgb(var(--risk-loss) / <alpha-value>)",
          line: "rgb(var(--risk-line) / <alpha-value>)",
          live: "rgb(var(--risk-live) / <alpha-value>)",
          surface: "rgb(var(--risk-surface) / <alpha-value>)",
          raised: "rgb(var(--risk-raised) / <alpha-value>)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "cell-pulse": {
          "0%": { boxShadow: "inset 0 0 0 60px rgb(var(--risk-live) / 0.38)" },
          "100%": { boxShadow: "inset 0 0 0 60px rgb(var(--risk-live) / 0)" },
        },
        "delta-rise": {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "15%": { opacity: "1" },
          "100%": { opacity: "0", transform: "translateY(-14px)" },
        },
        "row-in": {
          "0%": { backgroundColor: "rgb(var(--risk-live) / 0.18)" },
          "100%": { backgroundColor: "rgb(var(--risk-live) / 0)" },
        },
      },
      animation: {
        "cell-pulse": "cell-pulse 900ms ease-out 1",
        "delta-rise": "delta-rise 2200ms ease-out forwards",
        "row-in": "row-in 2400ms ease-out",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
