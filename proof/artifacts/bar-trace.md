# Bug 2 Trace — Floating Bar Position

Measured on `main` @ `26afcf4` (`app/mj.js:603–657`).

## Exact Root Causes Found in Code
1. **Two disconnected position stores:**
   - `ensureOrbWin()` (`app/mj.js:605–644`) read and wrote raw `{ x, y }` pixels to `orbPosPath` (`orb-position.json`), with no monitor ID, no relative coordinates, no DPI scaling, and no lock check.
   - `MJ:security` IPC (`barGetPosition`, `barSetPosition`, `barSetLocked`, `barResetPosition`) read and wrote `bar-position.json` via `app/bar-position.js` — which `ensureOrbWin()` **never called**.
2. **`toggleOrbWin()` never re-applied saved bounds** before calling `win.showInactive()`, so monitor changes, DPI changes, or prior moves drifted.
3. **`orbWin.on("moved")`** fired continuously and overwrote `orbPosPath` without debouncing to drop or respecting `barLocked`.

## Fix Applied (`fix/startup-and-bar`)
- Made **`getBarPos()` (`bar-position.json`) the single source of truth** inside `ensureOrbWin()` and `toggleOrbWin()`.
- Re-applies `getBarPos().resolveBounds(...)` before showing the floating bar window and on `screen` `display-added` / `display-removed` / `display-metrics-changed` events (never overwriting the saved monitor position during temporary fallback).
- Debounces `orbWin.on("moved")` (`180 ms`) so dragging saves on drop only via `getBarPos().setUserPosition(...)` (respecting `locked`).
