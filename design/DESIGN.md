---
name: "MJ — Chocolate Truffle & Gold"
description: "Translucent Windows 11 Mica and macOS Sequoia glass aesthetic in a warm Chocolate Truffle and luminous Gold palette, supporting English, Hindi (Devanagari), and Hinglish."
---

## Overview

MJ is a free, private, offline-first Windows 11 voice and screen agent designed for calm focus and immediate clarity. Its visual language blends **macOS Sequoia / iOS 18 translucent glass** with **Windows 11 Mica** frameless window craft—rounded 14–24px corners, frosted sidebars, hairline borders, and soft layered shadows.

Instead of cold blue or purple SaaS clichés, MJ rests on an unmistakable **Chocolate Truffle + Gold** palette: deep roasted cocoa canvases in dark mode, warm parchment cream in light mode, burnt orange and espresso brown for grounded structure, and luminous gold for voice presence and active intelligence.

## Colors

The palette preserves the owner's Chocolate Truffle and Gold brand colors verbatim while providing WCAG AA-compliant `light:` and `dark:` surface and text pairings.

- **Deep Cocoa (`#281A09`, `#38240D`, `#43280A`):** Dark-mode canvas and layered translucent Mica surfaces.
- **Warm Cream (`#FDFBD4`, `#F3F0CA`):** Light-mode canvas and subtle container surfaces.
- **Burnt Orange (`#C05800`) & Espresso Brown (`#713600`):** Grounded brand warmth, borders, and secondary accents.
- **Luminous Gold (`#D4A03E`, `#E8C15A`):** Voice orb glow, active focus rings, and primary dark-mode CTAs.

```yaml
colors:
  cocoa-deep: "#281A09"
  cocoa-mid: "#38240D"
  cocoa-elevated: "#43280A"
  cream-base: "#FDFBD4"
  cream-surface: "#F3F0CA"
  burnt-orange: "#C05800"
  espresso-brown: "#713600"
  gold-accent: "#D4A03E"
  gold-luminous: "#E8C15A"
  success: "#2E7D32"
  on-success: "#FFFFFF"
  warning: "#9B4600"
  on-warning: "#FFFFFF"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  light:
    primary: "#9B4600"
    on-primary: "#FFFFFF"
    primary-container: "#FFDBC9"
    on-primary-container: "#331200"
    secondary: "#7D5700"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFDEAA"
    on-secondary-container: "#271900"
    surface: "#FDFBD4"
    surface-container: "#F3F0CA"
    surface-container-high: "#EAE5B8"
    surface-container-lowest: "#FFFFFF"
    on-surface: "#281A09"
    on-surface-variant: "#574237"
    outline: "#705A4E"
    outline-variant: "#C1A698"
  dark:
    primary: "#E8C15A"
    on-primary: "#281A09"
    primary-container: "#532200"
    on-primary-container: "#FFDBC9"
    secondary: "#FFB68D"
    on-secondary: "#331200"
    secondary-container: "#5F4100"
    on-secondary-container: "#FFDEAA"
    surface: "#281A09"
    surface-container: "#38240D"
    surface-container-high: "#43280A"
    surface-container-lowest: "#1D1206"
    on-surface: "#FDFBD4"
    on-surface-variant: "#DEC1B2"
    outline: "#A58B7E"
    outline-variant: "#574237"
```

## Typography

MJ pairs **Inter** for crisp Latin UI copy with **Noto Sans Devanagari** for seamless Hindi and Hinglish rendering, and **JetBrains Mono** (or system monospace fallback) for keyboard shortcuts, model IDs, and voice pipeline timestamps. Screens must use zero remote font CDNs and crisp inline SVG icons only.

Icons: inline-svg

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 44px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.35px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop screens target **1440×900** inside a frameless Windows 11 Mica shell: a custom 44px top title bar (app mark, `Ctrl+K` command pill, window controls), a persistent 240px translucent left sidebar, a fluid main workspace with generous negative space, and a 32px bottom status strip. A 4px base grid governs all padding and gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 28px
```

## Elevation & Depth

Hierarchy relies on **translucent Mica tonal layers** (`surface` → `surface-container` → `surface-container-high`), subtle `backdrop-blur`, **1px hairline borders** (`outline-variant` at low opacity), and **soft warm-tinted shadows** (`rgba(18, 10, 2, 0.45)` in dark mode; `rgba(40, 26, 9, 0.08)` in light mode). Avoid harsh pure-black `#000000` backgrounds or heavy drop shadows.

## Shapes

Every window, card, sheet, and pill follows a soft, continuous Apple-meets-Win11 curvature scale between `14px` and `24px`, stepping down nested corner radii (`inner ≈ outer − padding`).

```yaml
rounded:
  sm: 8px
  DEFAULT: 14px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is tactile, fluid, and purposeful. Micro-interactions (button press, iOS toggle thumb, sidebar selection) settle in 120ms; glass sheets and command palettes enter with a smooth 220ms deceleration; the Voice Orb breathes gently only when listening or thinking. Respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Calm, direct, respectful, and privacy-reassuring. Never robotic or hype-driven.
- **Multilingual clarity:** Supports English, Hindi (Devanagari), and Hinglish naturally without awkward machine-translation phrasing.
- **Action labels:** Verb-first outcomes (`Open Settings`, `Preview Plan`, `Undo Step`, `Export JSON`).
- **Status & Diagnostics:** Plain-language explanations with a single one-click fix whenever a check fails.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Stepper** → `@components/stepper.html` — `stepper-standard`, `stepper-invalid`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
