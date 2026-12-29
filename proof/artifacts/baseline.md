# MJ Baseline Measurements (`proof/artifacts/baseline.md`)

Measured on `2026-12-30` (local machine, non-destructive read-only inspection). Zero fabricated numbers.

## 1. Repository & Version Baseline

| Field | Value |
| --- | --- |
| Active branch | `feature/simple-background` (branched from `main` @ `8b3a6b8`) |
| `package.json` name | `mj-voice-agent` |
| `package.json` version | `0.9.7-beta` |
| Description | The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish. |
| Existing git tags | `v0.1.0-beta`, `v0.9.0-beta`, `v0.9.1-beta`, `v0.9.2-beta`, `v0.9.3-beta`, `v0.9.4-beta`, `v0.9.5-beta`, `v0.9.6-beta`, `v0.9.7-beta`, `v2.0.0`, `v2.0.0-legacy` |
| Protected tags | `v0.9.6-beta` and `v0.9.7-beta` already exist — **DO NOT delete or move** |

## 2. Host Hardware & OS

| Component | Measured Value |
| --- | --- |
| OS | Microsoft Windows 11 Home Single Language (`10.0.26300`, 64-bit) |
| CPU | AMD Ryzen 7 7445HS w/ Radeon 740M Graphics (6 cores / 12 logical processors) |
| System RAM | `15.23 GB` total (`3.73 GB` free at measurement time) |
| iGPU | AMD Radeon 740M Graphics (`512 MB` adapter RAM reported) |
| dGPU | NVIDIA GeForce RTX 3050 6GB Laptop GPU (`4095 MB` adapter RAM reported by CIM) |

## 3. Build Artifact Sizes (`dist/`)

### Installer & Archive Comparison

| Artifact | Bytes | Size (MB) |
| --- | ---: | ---: |
| `MJ-0.9.0-beta-win-x64-Setup.exe` | 218,914,373 | 208.77 |
| `MJ-0.9.0-beta-win-x64.zip` | 280,042,302 | 267.07 |
| `MJ-0.9.1-beta-win-x64-Setup.exe` | 209,457,150 | 199.75 |
| `MJ-0.9.1-beta-win-x64.zip` | 270,587,140 | 258.05 |
| `MJ-0.9.2-beta-win-x64-Setup.exe` | 209,460,407 | 199.76 |
| `MJ-0.9.2-beta-win-x64.zip` | 270,589,766 | 258.05 |
| `MJ-0.9.3-beta-win-x64-Setup.exe` | 209,913,213 | 200.19 |
| `MJ-0.9.3-beta-win-x64.zip` | 271,025,104 | 258.47 |
| `MJ-0.9.4-beta-win-x64-Setup.exe` | 209,582,342 | 199.87 |
| `MJ-0.9.4-beta-win-x64.zip` | 270,705,383 | 258.16 |
| `MJ-0.9.5-beta-win-x64-Setup.exe` | 236,131,897 | 225.19 |
| `MJ-0.9.5-beta-win-x64.zip` | 297,233,558 | 283.46 |
| `MJ-0.9.6-beta-win-x64-Setup.exe` | 236,140,149 | 225.20 |
| `MJ-0.9.6-beta-win-x64.zip` | 297,240,375 | 283.47 |
| **`MJ-0.9.7-beta-win-x64-Setup.exe`** | **145,917,778** | **139.16** |
| **`MJ-0.9.7-beta-win-x64.zip`** | **175,211,940** | **167.10** |
| `MJ-2.0.0-win-x64-Setup.exe` | 128,272,423 | 122.33 |
| `MJ-2.0.0-win-x64.zip` | 160,999,649 | 153.54 |

### Unpacked & Installed Totals

| Directory | Total Bytes | Total (MB) |
| --- | ---: | ---: |
| `dist/win-unpacked` | `366,715,438` | `349.73` |
| `C:\Users\PRIYE RANJAN\AppData\Local\Programs\mj-voice-agent` | `366,898,343` | `349.90` |

## 4. Top Biggest Files (`dist/win-unpacked`)

| Size (MB) | Relative Path |
| ---: | --- |
| 239.18 | `MJ.exe` |
| 37.67 | `resources\app.asar` |
| 24.59 | `dxcompiler.dll` |
| 12.61 | `resources.pak` |
| 10.32 | `icudtl.dat` |
| 5.45 | `LICENSES.chromium.html` |
| 5.20 | `vk_swiftshader.dll` |
| 4.53 | `d3dcompiler_47.dll` |
| 2.95 | `ffmpeg.dll` |
| 1.53 | `locales\hi.pak` |
| 1.29 | `resources\app.asar.unpacked\node_modules\@koromix\koffi-win32-x64\win32_x64\koffi.node` |
| 0.91 | `vulkan-1.dll` |
| 0.88 | `chrome_200_percent.pak` |
| 0.72 | `v8_context_snapshot.bin` |
| 0.56 | `locales\en-US.pak` |

### Top Biggest Files (`C:\Users\PRIYE RANJAN\AppData\Local\Programs\mj-voice-agent`)

| Size (MB) | Relative Path |
| ---: | --- |
| 239.18 | `MJ.exe` |
| 37.67 | `resources\app.asar` |
| 24.59 | `dxcompiler.dll` |
| 12.61 | `resources.pak` |
| 10.32 | `icudtl.dat` |
| 5.45 | `LICENSES.chromium.html` |
| 5.20 | `vk_swiftshader.dll` |
| 4.53 | `d3dcompiler_47.dll` |
| 2.95 | `ffmpeg.dll` |
| 1.53 | `locales\hi.pak` |

## 5. UI Source Footprint (`app/ui/`)

- `app/ui/app.js`: `83,413` bytes (`1,680` lines counted by `Measure-Object -Line` / `1,714` lines indexed by `read_file` including trailing blanks)
- `app/ui/orb-hud.js`: `31,207` bytes
- `app/ui/styles.css`: `30,031` bytes
- `app/ui/glass.css`: `21,504` bytes
- `app/ui/liquid-widgets.js`: `9,056` bytes
- `app/ui/components.js`: `8,810` bytes
- `app/ui/tokens.css`: `7,126` bytes
- `app/ui/liquid-glass.js`: `6,591` bytes
