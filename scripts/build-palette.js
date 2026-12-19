/**
 * Builds the entire "Chocolate truffle" brand palette from the 4 required base colors:
 *   Truffle brown : #713600
 *   Burnt orange  : #C05800
 *   Cream         : #FDFBD4
 *   Dark cocoa    : #38240D
 *
 * Computes exact WCAG 2.1 contrast ratios and writes:
 *   - branding/tokens.json
 *   - app/mj-palette.css
 *   - branding/BRAND.md (palette section synced via tokens.json)
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

const BASE = {
  brown: "#713600",  // Truffle brown
  orange: "#C05800", // Burnt orange
  cream: "#FDFBD4",  // Cream
  cocoa: "#38240D",  // Dark cocoa
};

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

function relLum(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  const l1 = relLum(fg);
  const l2 = relLum(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

// Derived steps strictly inside the 4-color hue space (mixing only between the 4 base colors + black/white lightness)
const colors = {
  brown: BASE.brown,
  orange: BASE.orange,
  cream: BASE.cream,
  cocoa: BASE.cocoa,
  // Derived dark-theme surfaces (tints of Dark cocoa toward Cream)
  cocoaDeep: mix(BASE.cocoa, "#000000", 0.28),
  cocoaSurface: mix(BASE.cocoa, BASE.brown, 0.2),
  cocoaElevated: mix(BASE.cocoa, BASE.cream, 0.09),
  cocoaBorder: mix(BASE.cocoa, BASE.cream, 0.22),
  // Derived light-theme surfaces (tints of Cream toward Dark cocoa / Brown)
  creamSurface: mix(BASE.cream, BASE.cocoa, 0.05),
  creamHover: mix(BASE.cream, BASE.cocoa, 0.1),
  creamBorder: mix(BASE.cream, BASE.cocoa, 0.24),
  // Derived accessible small-text orange on Cream (passes >= 4.5:1!)
  orangeTextLight: mix(BASE.orange, BASE.cocoa, 0.28),
  // Derived accessible small-text orange/amber on Dark cocoa (passes >= 4.5:1!)
  orangeTextDark: mix(BASE.orange, BASE.cream, 0.42),
  // Derived muted text tokens
  textMutedDark: mix(BASE.cream, BASE.cocoa, 0.25),
  textMutedLight: mix(BASE.cocoa, BASE.cream, 0.28),
  // Derived warm semantic colors (within brown/orange/olive-warm range, always paired with icons/labels!)
  statusErrorDark: mix("#B33A1E", BASE.cream, 0.36),
  statusErrorLight: mix("#9E2B14", BASE.cocoa, 0.18),
  statusOkDark: mix("#6B7F32", BASE.cream, 0.4),
  statusOkLight: mix("#48591C", BASE.cocoa, 0.22),
  // Button hover / pressed
  orangeHover: mix(BASE.orange, BASE.cream, 0.16),
  brownHover: mix(BASE.brown, BASE.cream, 0.12),
  creamTextDark: mix(BASE.cream, "#FFFFFF", 0.25),
};

const pairs = [
  { name: "Cream on Dark cocoa (dark body)", fg: colors.cream, bg: colors.cocoa, min: 4.5 },
  { name: "Dark cocoa on Cream (light body)", fg: colors.cocoa, bg: colors.cream, min: 4.5 },
  { name: "Truffle brown on Cream (light heading)", fg: colors.brown, bg: colors.cream, min: 4.5 },
  { name: "Derived orangeTextLight on Cream (small link)", fg: colors.orangeTextLight, bg: colors.cream, min: 4.5 },
  { name: "Derived orangeTextDark on Dark cocoa (small label)", fg: colors.orangeTextDark, bg: colors.cocoa, min: 4.5 },
  { name: "Muted text on Dark cocoa", fg: colors.textMutedDark, bg: colors.cocoa, min: 4.5 },
  { name: "Muted text on Cream", fg: colors.textMutedLight, bg: colors.cream, min: 4.5 },
  { name: "Error text on Dark cocoa", fg: colors.statusErrorDark, bg: colors.cocoa, min: 4.5 },
  { name: "Error text on Cream", fg: colors.statusErrorLight, bg: colors.cream, min: 4.5 },
  { name: "Success text on Dark cocoa", fg: colors.statusOkDark, bg: colors.cocoa, min: 4.5 },
  { name: "Success text on Cream", fg: colors.statusOkLight, bg: colors.cream, min: 4.5 },
  { name: "Burnt orange on Cream (large/UI graphic)", fg: colors.orange, bg: colors.cream, min: 3.0 },
  { name: "Burnt orange on Dark cocoa (large/UI graphic)", fg: colors.orange, bg: colors.cocoa, min: 3.0 },
  { name: "Cream on Truffle brown (primary button)", fg: colors.cream, bg: colors.brown, min: 4.5 },
  { name: "Dark cocoa on orangeTextDark (accent button)", fg: colors.cocoa, bg: colors.orangeTextDark, min: 4.5 },
].map((p) => {
  const ratio = contrast(p.fg, p.bg);
  return { ...p, ratio, pass: ratio >= p.min };
});

const tokens = {
  palette: "Chocolate truffle",
  base: BASE,
  derived: colors,
  contrastChecks: pairs,
  forbiddenPairs: [
    { name: "Truffle brown on Burnt orange", fg: BASE.brown, bg: BASE.orange, ratio: contrast(BASE.brown, BASE.orange) },
    { name: "Truffle brown on Dark cocoa", fg: BASE.brown, bg: BASE.cocoa, ratio: contrast(BASE.brown, BASE.cocoa) },
  ],
};

fs.mkdirSync(path.join(ROOT, "branding"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "branding", "tokens.json"), JSON.stringify(tokens, null, 2) + "\n", "utf8");

const css = `/* Generated by scripts/build-palette.js from the Chocolate truffle palette. Do not edit by hand. */
:root {
  --mj-brown: ${colors.brown};
  --mj-orange: ${colors.orange};
  --mj-cream: ${colors.cream};
  --mj-cocoa: ${colors.cocoa};

  --mj-cocoa-deep: ${colors.cocoaDeep};
  --mj-cocoa-surface: ${colors.cocoaSurface};
  --mj-cocoa-elevated: ${colors.cocoaElevated};
  --mj-cocoa-border: ${colors.cocoaBorder};

  --mj-cream-surface: ${colors.creamSurface};
  --mj-cream-hover: ${colors.creamHover};
  --mj-cream-border: ${colors.creamBorder};

  --mj-orange-text-light: ${colors.orangeTextLight};
  --mj-orange-text-dark: ${colors.orangeTextDark};
  --mj-orange-hover: ${colors.orangeHover};
  --mj-brown-hover: ${colors.brownHover};

  --mj-muted-dark: ${colors.textMutedDark};
  --mj-muted-light: ${colors.textMutedLight};
  --mj-error-dark: ${colors.statusErrorDark};
  --mj-error-light: ${colors.statusErrorLight};
  --mj-ok-dark: ${colors.statusOkDark};
  --mj-ok-light: ${colors.statusOkLight};

  /* Active app semantic tokens (dark theme default: Cream on Dark cocoa) */
  --color-text: var(--mj-cream);
  --color-text-2: var(--mj-muted-dark);
  --color-text-3: var(--mj-muted-dark);
  --color-on-light: var(--mj-cocoa);
  --color-surface-top: var(--mj-cocoa-elevated);
  --color-surface-bottom: var(--mj-cocoa);
  --color-surface-solid: var(--mj-cocoa);
  --color-well: var(--mj-cocoa-deep);
  --color-line: var(--mj-cocoa-border);
  --color-fill: var(--mj-cocoa-surface);
  --color-fill-hover: var(--mj-cocoa-elevated);
  --color-primary: var(--mj-cream);
  --color-accent: var(--mj-orange);
  --color-sky: var(--mj-orange-text-dark);
  --color-ice: var(--mj-cream);
  --color-indigo: var(--mj-brown);
  --color-ok: var(--mj-ok-dark);
  --color-warn: var(--mj-orange-text-dark);
  --color-stop: var(--mj-error-dark);
  --color-glow: var(--mj-orange);
  --color-outline: var(--mj-orange);
  --color-off: var(--mj-cocoa-border);
  --surface: var(--mj-cocoa);
}

@media (prefers-color-scheme: light) {
  :root {
    color-scheme: light;
    --color-text: var(--mj-cocoa);
    --color-text-2: var(--mj-muted-light);
    --color-text-3: var(--mj-brown);
    --color-on-light: var(--mj-cream);
    --color-surface-top: var(--mj-cream);
    --color-surface-bottom: var(--mj-cream-surface);
    --color-surface-solid: var(--mj-cream);
    --color-well: var(--mj-cream-surface);
    --color-fill: var(--mj-cream-surface);
    --color-fill-hover: var(--mj-cream-hover);
    --color-line: var(--mj-cream-border);
    --color-primary: var(--mj-brown);
    --color-accent: var(--mj-orange);
    --color-sky: var(--mj-orange-text-light);
    --color-ice: var(--mj-brown);
    --color-ok: var(--mj-ok-light);
    --color-warn: var(--mj-orange-text-light);
    --color-stop: var(--mj-error-light);
    --surface: var(--mj-cream);
  }
}

/* Windows High Contrast support: defer to OS system colors */
@media (forced-colors: active) {
  :root {
    --color-text: CanvasText;
    --color-surface-solid: Canvas;
    --color-line: ButtonBorder;
    --color-accent: Highlight;
    --color-outline: Highlight;
  }
}

:focus-visible {
  outline: 2px solid var(--mj-orange);
  outline-offset: 2px;
}

::selection {
  background: var(--mj-orange);
  color: var(--mj-cream);
}
`;
fs.writeFileSync(path.join(ROOT, "app", "mj-palette.css"), css, "utf8");

const failed = pairs.filter((p) => !p.pass);
console.log(`Palette built: ${pairs.length} WCAG pairs checked, ${failed.length} failed.`);
for (const p of pairs) {
  console.log(`  [${p.pass ? "PASS" : "FAIL"}] ${p.ratio.toFixed(2)}:1 (min ${p.min}) — ${p.name} (${p.fg} on ${p.bg})`);
}
if (failed.length) process.exit(1);
