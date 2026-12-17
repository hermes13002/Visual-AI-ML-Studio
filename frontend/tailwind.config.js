/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        DEFAULT: "0.5rem",
        md: "0.625rem",
        lg: "0.875rem",
        xl: "1.125rem",
        "2xl": "1.375rem",
      },
      colors: {
        lab: {
          bg: "#090d16",
          surface: "#0f1522",
          elevated: "#161f31",
          border: "#1c263b",
          borderStrong: "#2b3a57",
          text: "#edf2f7",
          muted: "#a9b8ce",
          dim: "#8494ad",
          cyan: "#22d3ee",
          violet: "#818cf8",
          emerald: "#34d399",
          amber: "#fbbf24",
          rose: "#fb7185",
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
