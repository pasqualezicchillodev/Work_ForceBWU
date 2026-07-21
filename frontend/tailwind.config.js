import colors from "tailwindcss/colors";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // "White" is globally a warm off-white (#F9F5F1): every bg-white /
        // text-white / ring-offset-white surface picks it up, giving the app
        // its paper-like tone without touching individual components.
        white: "#F9F5F1",
        // Brand accent: dusty violet anchored at #594B81 (~ the 600 stop).
        // Custom OKLCH scale, hue pinned at 297 with muted chroma so the
        // violet stays "polveroso" rather than electric. 600 on the off-white
        // surface ≈ 6:1 (AA for normal text), 700 darker still.
        brand: {
          50: "oklch(0.972 0.010 297)",
          100: "oklch(0.940 0.020 297)",
          200: "oklch(0.880 0.038 297)",
          300: "oklch(0.795 0.060 297)",
          400: "oklch(0.665 0.085 297)",
          500: "oklch(0.540 0.098 297)",
          600: "oklch(0.455 0.098 297)",
          700: "oklch(0.390 0.088 297)",
          800: "oklch(0.330 0.072 297)",
          900: "oklch(0.270 0.055 297)",
        },
        // Neutral: warm greige (hue ~80, very low chroma) to harmonize with
        // the off-white surfaces. 50 is the page background and sits slightly
        // darker than the #F9F5F1 cards so surfaces still read as layers;
        // 400-900 keep the previous lightness so text contrast is unchanged.
        neutral: {
          50: "oklch(0.958 0.007 80)",
          100: "oklch(0.935 0.008 80)",
          200: "oklch(0.900 0.009 80)",
          300: "oklch(0.845 0.010 80)",
          400: "oklch(0.706 0.012 80)",
          500: "oklch(0.552 0.012 80)",
          600: "oklch(0.446 0.011 80)",
          700: "oklch(0.372 0.010 80)",
          800: "oklch(0.279 0.009 80)",
          900: "oklch(0.208 0.008 80)",
        },
        // Semantic tones mapped to Tailwind's own vetted scales rather than
        // hand-rolled ones: conventional hue-to-meaning mapping (red=danger,
        // amber=warning, emerald=success, sky=info) aids fast pattern
        // recognition in an operational tool, and the exact shades used by
        // components below (50/100 backgrounds, 700/800 text, 600 for the
        // danger button) were contrast-checked against white.
        success: colors.emerald,
        warning: colors.amber,
        danger: colors.red,
        info: colors.sky,
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.06), 0 1px 3px 0 rgb(15 23 42 / 0.08)",
        elevated: "0 4px 6px -1px rgb(15 23 42 / 0.08), 0 10px 15px -3px rgb(15 23 42 / 0.10)",
      },
    },
  },
  plugins: [],
};
