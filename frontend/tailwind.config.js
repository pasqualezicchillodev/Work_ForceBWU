import colors from "tailwindcss/colors";
import plugin from "tailwindcss/plugin";

// Every palette lives in CSS variables (--c-<name>-<shade>) so the dark theme is
// a second set of values under html.dark, with no dark: variants in components.
// Text gets its own variables (--t-...) because the same shade plays two roles:
// text-brand-800 is ink on a pale tint, bg-brand-800 is a solid fill. In dark
// mode tints go dark and ink goes light, while solid fills keep their violet.

const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

const ok = (l, c, h) => `oklch(${l} ${c} ${h})`;
const scale = (stops, c, h) =>
  Object.fromEntries(Object.entries(stops).map(([s, l]) => [s, ok(l, c, h)]));

// Brand accent: dusty violet anchored at #594B81 (~ the 600 stop). Custom OKLCH
// scale, hue pinned at 297 with muted chroma so the violet stays "polveroso"
// rather than electric. 600 on the off-white surface ≈ 6:1 (AA for normal text).
const brandLight = {
  50: ok(0.972, 0.01, 297),
  100: ok(0.94, 0.02, 297),
  200: ok(0.88, 0.038, 297),
  300: ok(0.795, 0.06, 297),
  400: ok(0.665, 0.085, 297),
  500: ok(0.54, 0.098, 297),
  600: ok(0.455, 0.098, 297),
  700: ok(0.39, 0.088, 297),
  800: ok(0.33, 0.072, 297),
  900: ok(0.27, 0.055, 297),
};
// Dark fills: 50-300 are tints sinking toward the dark surface, 400 up are the
// solid violets (buttons, nav, shift chips) that keep light text on top.
const brandDark = {
  50: ok(0.255, 0.025, 297),
  100: ok(0.29, 0.04, 297),
  200: ok(0.34, 0.055, 297),
  300: ok(0.4, 0.08, 297),
  400: ok(0.58, 0.09, 297),
  500: ok(0.6, 0.1, 297),
  600: ok(0.56, 0.1, 297),
  700: ok(0.5, 0.095, 297),
  800: ok(0.38, 0.075, 297),
  900: ok(0.28, 0.055, 297),
};
// Dark ink: always light, since in dark mode violet text sits on dark tints or
// on solid violet fills. Not monotonic on purpose: 300/100 are the light-on-fill
// shades in the nav and chat header, 700-900 the readable-on-tint ones.
const brandInkDark = {
  50: ok(0.97, 0.01, 297),
  100: ok(0.94, 0.02, 297),
  200: ok(0.9, 0.035, 297),
  300: ok(0.84, 0.05, 297),
  400: ok(0.76, 0.07, 297),
  500: ok(0.76, 0.07, 297),
  600: ok(0.78, 0.07, 297),
  700: ok(0.82, 0.06, 297),
  800: ok(0.86, 0.05, 297),
  900: ok(0.9, 0.04, 297),
};

// Neutral: warm greige (hue ~80, very low chroma) to harmonize with the
// off-white surfaces. 50 is the page background and sits slightly darker than
// the surface cards so they still read as layers.
const neutralLight = scale(
  { 50: 0.958, 100: 0.935, 200: 0.9, 300: 0.845, 400: 0.706, 500: 0.552, 600: 0.446, 700: 0.372, 800: 0.279, 900: 0.208 },
  0.008,
  80,
);
// Same roles mirrored: page 50 darkest, cards (surface) a step lighter, borders
// and hovers lighter still, 500+ text. 500 on the surface stays above 4.5:1.
const neutralDark = scale(
  { 50: 0.19, 100: 0.265, 200: 0.31, 300: 0.37, 400: 0.47, 500: 0.64, 600: 0.73, 700: 0.81, 800: 0.88, 900: 0.94 },
  0.008,
  80,
);

// Semantic tones use Tailwind's vetted scales (red=danger, amber=warning,
// emerald=success, sky=info). In dark mode pale tints (50-400) swap with their
// deep mirror and ink (500+) swaps with its light mirror; solid fills (500+)
// keep their value so white text on them stays AA.
const SEMANTIC = { success: colors.emerald, warning: colors.amber, danger: colors.red, info: colors.sky };
const mirror = (s) => SHADES[SHADES.length - 1 - SHADES.indexOf(s)];
const semanticDarkFill = (p) => Object.fromEntries(SHADES.map((s) => [s, Number(s) <= 400 ? p[mirror(s)] : p[s]]));
const semanticDarkInk = (p) => Object.fromEntries(SHADES.map((s) => [s, Number(s) >= 500 ? p[mirror(s)] : p[s]]));

const PAPER = "#F9F5F1";
const palettes = {
  light: { brand: brandLight, neutral: neutralLight, ...SEMANTIC },
  darkFill: {
    brand: brandDark,
    neutral: neutralDark,
    ...Object.fromEntries(Object.entries(SEMANTIC).map(([k, p]) => [k, semanticDarkFill(p)])),
  },
  darkInk: {
    brand: brandInkDark,
    neutral: neutralDark,
    ...Object.fromEntries(Object.entries(SEMANTIC).map(([k, p]) => [k, semanticDarkInk(p)])),
  },
};

const vars = (prefix, pals) =>
  Object.fromEntries(
    Object.entries(pals).flatMap(([name, p]) =>
      Object.entries(p)
        .filter(([s]) => SHADES.includes(s))
        .map(([s, v]) => [`--${prefix}-${name}-${s}`, v]),
    ),
  );

// color-mix keeps opacity modifiers (bg-brand-600/40) working on variables.
const withAlpha = (v) => `color-mix(in oklab, var(${v}) calc(<alpha-value> * 100%), transparent)`;
const tokens = (prefix) =>
  Object.fromEntries(
    Object.entries(palettes.light).map(([name, p]) => [
      name,
      Object.fromEntries(
        Object.keys(p)
          .filter((s) => SHADES.includes(s))
          .map((s) => [s, withAlpha(`--${prefix}-${name}-${s}`)]),
      ),
    ]),
  );

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // "white" is a fixed warm off-white in both themes: light text and
        // overlays on solid violet fills. Card backgrounds use "surface".
        white: PAPER,
        surface: withAlpha("--surface"),
        ...tokens("c"),
      },
      textColor: tokens("t"),
      ringOffsetColor: { DEFAULT: "var(--surface)" },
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
  plugins: [
    plugin(({ addBase }) =>
      addBase({
        ":root": { "--surface": PAPER, ...vars("c", palettes.light), ...vars("t", palettes.light) },
        "html.dark": {
          "--surface": ok(0.235, 0.008, 80),
          ...vars("c", palettes.darkFill),
          ...vars("t", palettes.darkInk),
        },
      }),
    ),
  ],
};
