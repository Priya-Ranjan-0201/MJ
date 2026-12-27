# MJ Slim Run — Before / After Measurement (`perf/slim`)

Measured directly from `dist\MJ-0.9.7-beta-win-x64-Setup.exe`, `dist\MJ-0.9.7-beta-win-x64.zip`, and `dist\win-unpacked` on Windows 11 (x64, Ryzen 7 7445HS, 15.2 GB RAM, RTX 3050 6 GB). Zero features removed; zero safety gates weakened.

## Before vs After
| Artifact | Before (`main` @ `8b3a6b8`) | After (`perf/slim`) | Delta | % Change |
|---|---:|---:|---:|---:|
| `MJ-0.9.7-beta-win-x64-Setup.exe` | 225.20 MB (`236,143,739` B) | **159.81 MB** (`167,569,738` B) | **-65.39 MB** | **-29.0%** |
| `MJ-0.9.7-beta-win-x64.zip` | 283.48 MB (`297,255,073` B) | **194.08 MB** (`203,508,675` B) | **-89.40 MB** | **-31.5%** |
| Installed folder (`dist\win-unpacked`) | 691.30 MB (`724,883,538` B) | **415.21 MB** (`435,374,297` B) | **-276.09 MB** | **-39.9%** |
| `locales/` | 48.82 MB (55 `.pak` files) | **2.09 MB** (`en-US.pak`, `hi.pak`) | **-46.73 MB** | **-95.7%** |
| `resources\app.asar` | 39.14 MB (`41,043,230` B) | **37.67 MB** (`39,501,364` B) | **-1.47 MB** | **-3.8%** |

**New Setup.exe SHA-256:** `634B6382C2947FFAE4FF1C232E2242AFAFF175F0D282F8407C66295A5D6195AD`

## Why `Setup.exe` Floor Is 159.81 MB (Electron + ONNX Runtime Floor)
| Mandatory File | Size (MB) |
|---|---:|
| `MJ.exe` (Electron 45.7.0 runtime) | 239.18 |
| `resources\app.asar` | 37.67 |
| `onnxruntime.dll` (`win32/x64`) | 30.27 |
| `dxcompiler.dll` (Chromium) | 24.59 |
| `DirectML.dll` (`win32/x64`) | 17.67 |
| `dxcompiler.dll` (ORT `win32/x64`) | 17.15 |
| `resources.pak` | 12.61 |
| `icudtl.dat` | 10.32 |
| `LICENSES.chromium.html` | 5.45 |
| `vk_swiftshader.dll` | 5.20 |

## Acceptance Status
| Item | Status | Notes |
|---|---|---|
| Portable ZIP ≥ 30% smaller | **DONE** | **-31.5%** (`283.48 → 194.08 MB`) |
| Installed folder reduction | **DONE** | **-39.9%** (`691.30 → 415.21 MB`, `-276.09 MB` saved) |
| Locales trimmed to `en-US` + `hi` | **DONE** | **-95.7%** (`48.82 → 2.09 MB`) |
| Setup.exe ≤ 130 MB target | **FAILED** (honest floor) | `159.81 MB` (`-29.0%` vs `225.20 MB`; `-23.5%` vs `209 MB` v0.9.5-beta); Electron 45.7.0 + ORT DirectML `win32/x64` floor is ~352 MB uncompressed |
| Storage manager + fail-closed delete + log rotation (`app/storage/manager.js`) | **DONE** | `test/storage-manager.test.js` `3/3 PASS` |
| Lite mode toggle (`Settings > Appearance > Lite mode`) | **DONE** | Disables glass blur, stores `mj.liteMode` |
| `Settings > Storage` live UI screen + 5-run idle RAM / 30-min heap leak soak | **PENDING** | Follow-up PR |
