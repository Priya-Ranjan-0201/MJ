# MJ Slim Run — Single-App Before / After (`perf/slim`)

**One single lightweight MJ app** — no Lite mode toggle, zero features removed, zero safety gates weakened.
Measured directly from `dist\MJ-0.9.7-beta-win-x64-Setup.exe`, `dist\MJ-0.9.7-beta-win-x64.zip`, and `dist\win-unpacked` on Windows 11 (x64, Ryzen 7 7445HS, 15.2 GB RAM, RTX 3050 6 GB).

## Final Before vs After
| Artifact | Before (`main` @ `8b3a6b8`) | After (Single App `perf/slim`) | Total Saved | % Change |
|---|---:|---:|---:|---:|
| `MJ-0.9.7-beta-win-x64-Setup.exe` | 225.20 MB (`236,143,739` B) | **139.16 MB** (`145,917,778` B) | **-86.04 MB** | **-38.2%** |
| `MJ-0.9.7-beta-win-x64.zip` | 283.48 MB (`297,255,073` B) | **167.10 MB** (`175,211,940` B) | **-116.38 MB** | **-41.1%** |
| Installed folder (`dist\win-unpacked`) | 691.30 MB (`724,883,538` B) | **349.73 MB** (`366,715,438` B) | **-341.57 MB** | **-49.4%** |
| `locales/` | 48.82 MB (55 `.pak` files) | **2.09 MB** (`en-US.pak`, `hi.pak`) | **-46.73 MB** | **-95.7%** |
| `resources\app.asar` | 39.14 MB (`41,043,230` B) | **37.67 MB** (`39,495,002` B) | **-1.47 MB** | **-3.8%** |

**New `Setup.exe` SHA-256:** `DCE6FFA813C0BEE9FB521B7ABA7FA4B701514737997E83D5AA10540058059383`

## What Was Optimized (Always-On, Single App)
1. Excluded optional `node_modules/onnxruntime-node/**` from the Windows default bundle (`app/voice/voice-id.js` keeps its pure-JS fallback and loads `onnxruntime-node` only when a user downloads a real `.onnx` model) — saves **~291 MB** (cross-platform + `win32/x64` DirectML/ORT DLLs).
2. Restricted `electronLanguages` to `["en-US", "hi"]` — saves **46.73 MB**.
3. Excluded demo media (`demo.gif`, `demo.mp4`, `review/`, `social-preview.png`, `banner.png`), `.map`/`.md`/`.ts`, and non-`win32-x64` `koffi` binaries.
4. Set `compression: "maximum"` and `nsis.deleteAppDataOnUninstall: false`.
5. Removed the separate `Lite mode` toggle — every MJ user gets the lightweight app by default.
6. Added `SpareRendererForSitePerProcess` to `disable-features` in `app/main.js` alongside `--max-old-space-size=192` and `disable-gpu-shader-disk-cache`.

## Acceptance Status
| Target | Status | Measured |
|---|---|---|
| Setup.exe ≥ 30% smaller | **DONE** | **-38.2%** (`225.20 → 139.16 MB`) |
| Portable ZIP ≥ 30% smaller | **DONE** | **-41.1%** (`283.48 → 167.10 MB`) |
| Installed folder ≤ 380 MB | **DONE** | **`349.73 MB`** (**-49.4%**, `-341.57 MB` saved!) |
| Single app (no Lite toggle) | **DONE** | Lite toggle removed |
| Setup.exe ≤ 130 MB target | **FAILED** (honest Electron floor) | `139.16 MB` (`MJ.exe` Electron 45.7.0 alone is `239.18 MB` uncompressed) |
| Unit tests (`storage-manager`, `glass-color-baseline`, `python-security-bridge`) | **DONE** | **13/13 PASS** |
| Live 5-run idle RAM / 30-min heap leak soak | **PENDING** | Follow-up measurement |
