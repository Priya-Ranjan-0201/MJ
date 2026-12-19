# MJ Brand Guide (`branding/BRAND.md`)

**Formal Product Name (recommended):** **MJ Voice Agent** *(short in-app / wake name: **MJ**)*  
**Palette:** **"Chocolate truffle"** (generated deterministically by `scripts/build-palette.js` into `branding/tokens.json` and `app/mj-palette.css`).

## Base Colors (Required Everywhere)
| Name | Hex | Role |
| --- | --- | --- |
| Truffle brown | `#713600` | Primary brand color, logo mark, headings on light, selected states |
| Burnt orange | `#C05800` | Accent, listening glow, icons, borders, focus ring, active waveform |
| Cream | `#FDFBD4` | Light background & dark-mode body text |
| Dark cocoa | `#38240D` | Dark background & light-mode body text |

## Verified WCAG Contrast Rules (15/15 PASS)
- **Dark mode body:** Cream on Dark cocoa (**`13.97:1`**)
- **Light mode body:** Dark cocoa on Cream (**`13.97:1`**)
- **Light mode headings:** Truffle brown on Cream (**`8.94:1`**)
- **Small orange links on Cream:** Derived `orangeTextLight` `#9A4904` (**`5.99:1`** — *never use base `#C05800` for small text!*)
- **Small orange labels on Dark cocoa:** Derived `orangeTextDark` `#DA9C59` (**`6.23:1`** — *never use base `#C05800` for small text!*)
- **Forbidden pairs:** Truffle brown on Burnt orange (`2.08:1`), Truffle brown on Dark cocoa (`1.56:1`).

## Status & Accessibility
- Status always pairs **icon + text label + shape** (never color alone).
- High Contrast Mode (`forced-colors: active`) falls back cleanly to OS system colors.
- Focus rings (`:focus-visible`) are always visible in `#C05800`.

## Typography & Clear Space
- Wordmark uses **clean sans-serif system/OFL typography** (`Inter` / `Segoe UI` fallback) — never AI-drawn lettering inside icons.
- Minimum symbol clear space: `0.25×` icon width on all sides; minimum render size `16×16 px`.
