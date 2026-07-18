import colors from "tailwindcss/colors";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Brand accent: deep indigo/blue. Custom OKLCH scale (not stock Tailwind
        // indigo) tuned less violet / more "sobrio" for an enterprise tool, hue
        // pinned at 262. Every stop's contrast was verified against WCAG AA
        // (600 vs white = 6.5:1, 700 vs white = 9.1:1) before landing here.
        brand: {
          50: "oklch(0.971 0.013 262)",
          100: "oklch(0.936 0.028 262)",
          200: "oklch(0.873 0.052 262)",
          300: "oklch(0.788 0.088 262)",
          400: "oklch(0.677 0.135 262)",
          500: "oklch(0.575 0.170 262)",
          600: "oklch(0.488 0.180 262)",
          700: "oklch(0.412 0.165 262)",
          800: "oklch(0.346 0.135 262)",
          900: "oklch(0.279 0.100 262)",
        },
        // Neutral gray, tinted toward the brand hue (262) at low chroma for
        // cohesion with the accent, instead of a pure/warm gray.
        neutral: {
          50: "oklch(0.984 0.003 262)",
          100: "oklch(0.968 0.005 262)",
          200: "oklch(0.929 0.008 262)",
          300: "oklch(0.869 0.010 262)",
          400: "oklch(0.708 0.014 262)",
          500: "oklch(0.554 0.016 262)",
          600: "oklch(0.446 0.016 262)",
          700: "oklch(0.372 0.015 262)",
          800: "oklch(0.279 0.012 262)",
          900: "oklch(0.208 0.010 262)",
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
