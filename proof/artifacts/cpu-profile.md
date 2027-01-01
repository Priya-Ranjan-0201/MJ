# Idle CPU Profile (`proof/artifacts/cpu-profile.md`)

Measured on **Windows 11 x64 (`10.0.26300`), AMD Ryzen 7 7445HS (12 cores), 15.2 GB RAM** against installed **`v0.9.9-beta`** (`proof/artifacts/ram-sweep-v099.json`, `SHA-256: A9AA8DA334D36327C0ED1731270AB832191D7986A70499831D86A10E99DE36A8`).

## Baseline Before Fix (`v0.9.9-beta`)
- **Bar + dashboard idle (5 × 60 s):** median **`21.95%`** of 1 core (`22.4 s` CPU in GPU process + `7.0 s` CPU in dashboard renderer per run).
- **Floating bar only (`--hidden`, 5 × 60 s):**
  - Clean 4-process runs (1, 4, 5): **`0.60%`, `2.86%`, `0.60%`** (median of clean runs **`0.60%`**).
  - Outlier 5-process runs (2, 3): **`43.73%` (`320.94 MB` PM)** and **`14.40%` (`279.40 MB` PM)** — triggered by transient 5th process startup/wake initialization during the window.

## Top CPU Consumers Attributed (Source + Per-Process Evidence)
| Rank | Source | Location | Mechanism | Est. Share of Idle 22% |
| ---: | --- | --- | --- | ---: |
| 1 | SVG displacement lens inside `backdrop-filter` | `app/ui/glass.css:207` (`url(#mj-liquid-lens)`) | Forces GPU process to re-evaluate `<feDisplacementMap>` + blur + saturate + brightness every frame when any descendant repaints | **~45–55%** |
| 2 | Infinite idle orb halo animation | `app/ui/styles.css:559` (`orbBreathe 3.4s infinite`) | Continuous 60 fps transform/opacity animation inside the dashboard window even when idle/unfocused | **~20–25%** |
| 3 | Per-second live clock DOM mutation | `app/ui/liquid-widgets.js:43` (`setInterval(..., 1000)`) | Mutates `timeEl` + `secEl` every 1 s inside a `.mj-glass` backdrop-filter card, invalidating layer composition | **~10–15%** |
| 4 | Unpaused CSS animations when unfocused/hidden | `app/ui/styles.css` (`mjWave`, `mjShimmer`, `orbPing`, `orbSpin`) | No `document.hidden` / window `blur` / `data-anim="off"` pause hook | **~5%** |
| 5 | Post-launch transient 5th process in `--hidden` | `app/mj.js` (`enableWake(false)` 1.2 s timer) | Starts wake listener immediately at launch, overlapping the initial 60 s window in Runs 2 & 3 | **Spike source** |
| 6 | Stacked `backdrop-filter` cards | `app/ui/glass.css` (`.mj-glass`, `.mj-sidebar`, `.mj-dock`) | Multiple overlapping blur layers recompositing on repaints | **~3–5%** |
| 7 | `cursor-overlay.js` / `liquid-glass.js` rAF | `app/ui/cursor-overlay.js`, `app/ui/liquid-glass.js` | Event-driven (idle when no pointer/trail events) | **< 1%** |
| 8 | `orb-hud.js` cycle timer | `app/ui/orb-hud.js:852` | Active only in orb demo/cycle mode | **< 1%** |
| 9 | Network utility process | Electron built-in | `~0.1 s` CPU / 60 s | **< 0.5%** |
| 10 | Main process IPC idle | `app/mj.js` / `app/main.js` | `~1.3 s` CPU / 60 s | **< 1%** |

## Fixes Applied (`fix/idle-cpu`)
1. Removed `url(#mj-liquid-lens)` from `backdrop-filter` on `.mj-glass-hero` while keeping crisp `blur + saturate + brightness`, gradient rim border, sheen, and noise grain.
2. Disabled infinite idle `orbBreathe` animation (static subtle halo glow when idle; animations run only when active and visible/focused).
3. Added `:root[data-anim="off"]`, `:root[data-anim="reduced"]`, and `body.mj-unfocused` pause rules in `app/ui/glass.css` and `app/ui/styles.css`.
4. Replaced `setInterval(..., 1000)` clock updates in `app/ui/liquid-widgets.js` with a **60-second minute-aligned updater** that skips ticks when `document.hidden` and refreshes on `focus`/`visibilitychange`.
5. Deferred `--hidden` `enableWake(false)` auto-start slightly so initial window composition finishes smoothly.
6. Added **Animations (`Full` / `Reduced` / `Off`)** and **Battery saver** settings in `app/ui/liquid-widgets.js` (persisted in `localStorage`, listening to `navigator.getBattery()` when available).
