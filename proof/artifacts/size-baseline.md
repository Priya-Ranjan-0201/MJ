# MJ Size Baseline (`main` @ `8b3a6b8`)

Measured directly from `dist\MJ-0.9.7-beta-win-x64-Setup.exe`, `dist\MJ-0.9.7-beta-win-x64.zip`, and `dist\win-unpacked` on Windows 11 (x64, Ryzen 7 7445HS, 15.2 GB RAM, RTX 3050 6 GB).

## Summary Totals (Before Slimming)
| Artifact | Size (MB) | Exact Bytes |
|---|---:|---:|
| `MJ-0.9.7-beta-win-x64-Setup.exe` | **225.20 MB** | `236,143,739` |
| `MJ-0.9.7-beta-win-x64.zip` | **283.48 MB** | `297,255,073` |
| Installed folder (`dist\win-unpacked`) | **691.30 MB** | `724,883,538` |
| `resources\app.asar` | **39.14 MB** | `41,043,230` |
| `locales/` (55 `.pak` files) | **48.82 MB** | — |

## Biggest Measured Bloat Sources (Zero Feature Loss)
| Component | Size (MB) | Cause |
|---|---:|---|
| `onnxruntime-node` non-`win32-x64` binaries (`linux/x64`, `darwin/arm64` ×2, `linux/arm64`, `win32/arm64` ×3) | **226.06 MB** | No platform exclusion in `package.json.build.win.files` |
| `assets/demo.gif` + `assets/demo.mp4` + `assets/review/` | **~26.0 MB** | `"assets/**"` wildcard packed demo media into `app.asar` |
| Unused `locales/*.pak` (53 of 55 files) | **~46.0 MB** | No `electronLanguages` restriction (`["en-US", "hi"]`) |
| `compression: "normal"` | — | Not using `"maximum"` (LZMA solid) |

## Top 15 Files in `dist\win-unpacked`
| MB | Relative Path |
|---:|---|
| 239.18 | `MJ.exe` (Electron 45.7.0 runtime floor) |
| 45.35 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\linux\x64\libonnxruntime.so.1` |
| 43.23 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\darwin\arm64\libonnxruntime.1.dylib` |
| 43.23 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\darwin\arm64\libonnxruntime.1.31.1.dylib` |
| 39.14 | `resources\app.asar` |
| 31.31 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\arm64\onnxruntime.dll` |
| 30.27 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\x64\onnxruntime.dll` |
| 24.59 | `dxcompiler.dll` |
| 24.10 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\linux\arm64\libonnxruntime.so.1` |
| 21.25 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\arm64\dxcompiler.dll` |
| 17.67 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\x64\DirectML.dll` |
| 17.59 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\arm64\DirectML.dll` |
| 17.15 | `resources\app.asar.unpacked\node_modules\onnxruntime-node\bin\napi-v6\win32\x64\dxcompiler.dll` |
| 12.61 | `resources.pak` |
| 10.32 | `icudtl.dat` |
