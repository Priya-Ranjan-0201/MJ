# MJ Frosted-Glass UI Preview (Stage 1 — Feature Flag OFF by Default)

> **Status:** Stage 1 Preview only. Glass effects default to **`off`** behind `data-glass="off | reduced | full"` (`Settings > Appearance > Glass effects`). Nothing has been merged, tagged, or released.

## What Changed
- **Single glass token layer:** [`app/ui/glass.css`](../app/ui/glass.css) (`--glass-bg`, `--glass-blur`, `--glass-saturate`, `--glass-border`, `--glass-border-top`, `--glass-highlight`, `--glass-shadow`, `--glass-noise`, `--radius-glass-*`).
- **Feature flag wiring:** [`app/ui/app.js`](../app/ui/app.js) (`glassMode` default `"off"`, `Settings > Appearance > Glass effects`, Command Palette entries `Glass effects: Off / Reduced / Full`).
- **Windows 11 Acrylic material hook:** [`app/mj.js`](../app/mj.js) (`MJ:security` → `setGlassMaterial`, calling `w.setBackgroundMaterial("acrylic" | "none")` safely with CSS ambient backdrop fallback on Windows 10 / remote desktop / unsupported GPUs).
- **Original Glass Squircle Branding & Tokens:** [`branding/mj-glass-dark.svg`](../branding/mj-glass-dark.svg), [`branding/mj-glass-light.svg`](../branding/mj-glass-light.svg), [`branding/tokens.json`](../branding/tokens.json).
- **Self-contained Preview Gallery:** [`preview/glass-preview.html`](./glass-preview.html) using the real `tokens.css` + `glass.css` over 4 pure-CSS test backdrops (`Wave`, `Bright`, `Colourful`, `White`).

## Colour Baseline Proof (Zero New Hues)
- Snapshot: [`proof/artifacts/colors-baseline.json`](../proof/artifacts/colors-baseline.json) (`66` unique hex colours)
- SHA-256: `2e79cf4f151888bb2d78ca3aa52d3e965fc4795e81d66e746f96c0c0b294480d`
- Automated test: `node --test test/glass-color-baseline.test.js` → **3/3 PASS** (`0` baseline tokens changed, `0` new hues in `app/ui/glass.css`).

## Preview Screenshots (`preview/before-after/`)
All captured directly via headless Microsoft Edge (`1280×820`) from the real CSS files:
- [`gallery-dark-full.png`](./before-after/gallery-dark-full.png) — Dark theme, Glass Full, Wave backdrop
- [`gallery-light-full.png`](./before-after/gallery-light-full.png) — Light theme, Glass Full, Bright backdrop
- [`gallery-dark-colorful.png`](./before-after/gallery-dark-colorful.png) — Dark theme, Glass Full, Colourful backdrop
- [`gallery-off-dark.png`](./before-after/gallery-off-dark.png) — Dark theme, Glass Off, Wave backdrop
- [`app-off-dark.png`](./before-after/app-off-dark.png) — Running MJ UI (`app/ui/index.html`), default Glass Off

## Accessibility & Trade-offs
| Mode / Condition | Behaviour |
|---|---|
| `data-glass="off"` (default) | Identical to existing UI; zero blur overhead |
| `data-glass="reduced"` | `12px` blur, `130%` saturation, higher surface opacity |
| `data-glass="full"` | `28px` blur, `180%` saturation, gradient top rim, specular sheen, monochrome fractalNoise grain |
| `data-theme="high-contrast"` | Glass completely disabled; solid high-contrast surfaces |
| `prefers-reduced-transparency: reduce` | Falls back to solid opaque surfaces (`--bg-surface-solid`) |
| `prefers-reduced-motion: reduce` | Transitions/animations clamped to `0.01ms` |

## Pending (Stage 2, after approval)
- Default `Glass effects` to `Full` (keeping `Off` / `Reduced`).
- Full installed-app before/after screenshot matrix (all screens × 3 window sizes × dark/light) and 20–30 s `preview/glass-preview.mp4` recording.
- Full `.ico` / PNG / tray / sidebar glass icon set regeneration and README banner/social preview refresh.
- Installed-build performance verification (idle CPU ≤ 3%, idle RAM ≤ 550 MB, cold start ≤ 2.5 s, 60 fps scroll/open/orb).
