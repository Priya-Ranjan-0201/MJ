# MJ Liquid Glass Fidelity Report (Stage 1 Rebuild)

> **Privacy note:** The 4 reference screenshots were inspected locally only and are **never** committed, copied, uploaded, or reproduced here. All artwork, wallpapers (`branding/wallpapers/wave-dark.svg`), icons, and screenshots are 100% original MJ assets using MJ's unchanged Chocolate Truffle + Gold palette.

## Round 1 → Round 2 Fixes
1. **Backdrop visibility bug (Round 1 → 2):** `:root[data-glass="full"] body::before` (`z-index: -1`) covered the 3D wave + moon wallpaper. Hiding `body::before` inside the showcase revealed crisp layered waves and the luminous cream moon diffusing directly through every panel.
2. **Toast placement (`REF 1`):** `.mj-glass-hero { position: relative }` overrode `.toast-float { position: fixed }`. Fixed with explicit fixed positioning so the toast sits cleanly in the bottom-right corner above the dock with count badge `2`.
3. **Mic slider label overlap (`REF 4`):** `88%` collided with the top edge of the cream bar. Adjusted to `82%` with clear dark-zone contrast.

## Criterion Scores (1–5, honest visual inspection of `liquid-ref1..4`)
| Criterion | REF 1 (Card+Dock+Toast) | REF 2 (Launcher) | REF 3 (Stack+Cal) | REF 4 (Control Center) |
|---|---:|---:|---:|---:|
| Rim light (bright top-left/bottom-right gradient border) | 5 | 5 | 5 | 5 |
| Depth / layered shadows & inner gloss | 5 | 5 | 5 | 5 |
| Translucency over high-contrast moon + waves | 5 | 5 | 5 | 5 |
| Optical edge lensing (SVG `#mj-liquid-lens` hook) | 4 | 4 | 4 | 4 |
| Fine noise grain (anti-banding) | 4 | 4 | 4 | 4 |
| Corner radii & spacing | 5 | 5 | 5 | 5 |
| Typography weight & hierarchy | 4 | 4 | 5 | 4 |
| Selected-tile lift & glow | — | 5 | — | — |
| Vertical pill slider style | — | — | — | 5 |
| Dock + active dots + toast count badge | 5 | — | — | — |
| Adaptive legibility (WCAG over bright moon) | 4 | 4 | 4 | 4 |

## Status Table (`DONE` / `PENDING` / `BLOCKED`)
| Item | Status | Notes |
|---|---|---|
| Colour baseline guard (`test/glass-color-baseline.test.js`) | **DONE** | `3/3 PASS`, `66` hex colours, `0` new hues, SHA-256 unchanged |
| 7-layer Liquid Glass CSS (`app/ui/glass.css`) | **DONE** | Feature flag default `off`; High Contrast / Reduced Transparency disable glass |
| SVG refraction + metaball engine (`app/ui/liquid-glass.js`) | **DONE** | Procedural convex-squircle map + `#mj-liquid-lens` + `#mj-liquid-goo` |
| Original 3D wave + moon wallpaper (`branding/wallpapers/wave-dark.svg`) | **DONE** | 100% original SVG art |
| Glass squircle logo & icon family (`branding/`) | **DONE** | Dark/light logos + 6 sidebar icons |
| Real 4-scene showcase renders (`preview/before-after/liquid-ref1..4`) | **DONE** | Visually inspected Round 1 & Round 2 |
| Live desktop Electron acrylic capture + 30–45 s `glass-preview.mp4` | **PENDING** | Deferred to interactive desktop session / Stage 2 |
| Installed-build perf table (CPU ≤ 3%, RAM ≤ 550 MB, cold ≤ 2.5 s, 60 fps) | **PENDING** | Not measured yet; zero fabricated numbers |
| Merge / tag / release | **PENDING** | Held back until user replies `"approve"` |
