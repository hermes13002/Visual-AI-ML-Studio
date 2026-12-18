/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        DEFAULT: "0.375rem",
        md: "0.5rem",
        lg: "0.625rem",
        xl: "0.75rem",
        "2xl": "0.875rem",
      },
      boxShadow: {
        brutal: "2px 2px 0px rgb(var(--lab-ink))",
        "brutal-sm": "1.5px 1.5px 0px rgb(var(--lab-ink))",
      },
      colors: {
        lab: {
          bg: "rgb(var(--lab-bg) / <alpha-value>)",
          surface: "rgb(var(--lab-surface) / <alpha-value>)",
          elevated: "rgb(var(--lab-elevated) / <alpha-value>)",
          border: "rgb(var(--lab-border) / <alpha-value>)",
          borderStrong: "rgb(var(--lab-border-strong) / <alpha-value>)",
          ink: "rgb(var(--lab-ink) / <alpha-value>)",
          text: "rgb(var(--lab-text) / <alpha-value>)",
          muted: "rgb(var(--lab-muted) / <alpha-value>)",
          dim: "rgb(var(--lab-dim) / <alpha-value>)",
          cyan: "rgb(var(--lab-cyan) / <alpha-value>)",
          violet: "rgb(var(--lab-violet) / <alpha-value>)",
          emerald: "rgb(var(--lab-emerald) / <alpha-value>)",
          amber: "rgb(var(--lab-amber) / <alpha-value>)",
          rose: "rgb(var(--lab-rose) / <alpha-value>)",
          canvas: "rgb(var(--lab-canvas) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
