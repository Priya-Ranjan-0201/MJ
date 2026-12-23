# Third-Party Notices (`THIRD_PARTY_NOTICES.md`)

MJ (formerly DOOM DOOM 2.0) builds upon open-source software credited below. Copyright holders are credited, and the full MIT permission terms are included below.

## Primary Upstream Projects

| Project | Version / Commit | License | Source Reference | Redistribution | Commercial Use |
| --- | --- | --- | --- | :---: | :---: |
| **Upstream desktop base** | `v0.8.0` (`8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`) | MIT (`Copyright (c) 2026 Aryabandhu and Yashu Developer`) | Source revision identified by commit above | Yes | Yes |
| **Opensky** | Bundled in the upstream desktop base | MIT (`Copyright (c) 2026 Saad Kamal and Opensky contributors`) | Upstream base | Yes | Yes |
| **Freefall** *(historical safety-rule heritage; no Freefall test labels remain in UI)* | `MIT` | MIT (`Copyright (c) 2026 Freefall contributors`) | https://github.com/walidboulanouar/freefall | Yes | Yes |

## Runtime npm Dependencies (from `package.json`)

| Package | Version | License | Source URL | Redistribution | Commercial Use |
| --- | --- | --- | --- | :---: | :---: |
| `@tesseract.js-data/eng` | `1.0.0` | Apache-2.0 | https://www.npmjs.com/package/@tesseract.js-data/eng | Yes | Yes |
| `electron-updater` | `6.8.11` | MIT | https://www.npmjs.com/package/electron-updater | Yes | Yes |
| `koffi` | `^3.5.0` | MIT | https://www.npmjs.com/package/koffi | Yes | Yes |
| `onnxruntime-node` | `1.31.1` | MIT | https://www.npmjs.com/package/onnxruntime-node | Yes | Yes |
| `tesseract-wasm` | `0.11.0` | MIT | https://www.npmjs.com/package/tesseract-wasm | Yes | Yes |
| `ws` | `^8.23.2` | MIT | https://www.npmjs.com/package/ws | Yes | Yes |
| `electron` *(runtime shell, devDep)* | `^45.7.0` | MIT | https://www.npmjs.com/package/electron | Yes | Yes |

## Development Tooling (devDependencies)

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| `eslint` | `^10.17.0` | MIT | Static code linting (`npm run lint`) |
| `prettier` | `^3.10.3` | MIT | Code formatting (`npm run format`) |
| `@electron/asar` | `4.3.4` | MIT | ASAR archive inspection |
| `@resvg/resvg-js` | `^2.6.2` | MPL-2.0 | SVG-to-PNG icon/brand export (`npm run build`) |
| `electron-builder` | `^26.18.0` | MIT | Desktop installer packaging (`npm run dist`) |
| `js-yaml` | `4.3.3` | MIT | YAML parsing in scripts |
| `marked` | `18.4.1` | MIT | Markdown rendering in scripts |
| `truncate-utf8-bytes` *(transitive via `electron-builder → builder-util → sanitize-filename`)* | `1.0.2` | WTFPL | **Reviewed 2026-12-22 (dev/build-only):** permissive public-domain-equivalent helper used solely during installer packaging; not bundled into runtime `app.asar`. |

## Optional / Bundled Local Models

| Model | License | Source URL | Redistribution | Commercial Use |
| --- | --- | --- | :---: | :---: |
| `whisper.cpp` `ggml-base-q5_1.bin` | MIT (OpenAI Whisper weights) | https://huggingface.co/ggerganov/whisper.cpp | Yes | Yes |
| `Systran/faster-whisper-small` *(optional local cache; default when CUDA 12 detected)* | MIT (OpenAI Whisper weights, CTranslate2 conversion) | https://huggingface.co/Systran/faster-whisper-small | Yes | Yes |
| Wespeaker / ECAPA-TDNN speaker-embedding ONNX *(optional `WeSpeaker ResNet34-LM ONNX`; downloaded only on explicit user opt-in via HTTPS, never auto-downloaded or bundled; fallback is MJ's MIT pure-JS `acoustic-proxy-fallback`)* | **Code:** Apache-2.0 · **VoxCeleb pretrained weights:** **CC BY 4.0** (attribution required — WeSpeaker follows dataset license) | https://github.com/wenet-e2e/wespeaker | Yes (retain Apache-2.0 & CC BY 4.0 attribution) | Yes (with attribution) |
| NVIDIA CUDA 12 Runtime (`cublas64_12.dll`, `cudart64_12.dll`, `cudnn`) | NVIDIA CUDA Toolkit EULA (proprietary redistributable subset only — **NOT bundled by MJ**; discovered locally in order: MJ environment, `CUDA_PATH`/`PATH`, Ollama convenience install, or CPU `int8` fallback; optional user-clicked PyPI installer downloads `nvidia-cublas-cu12` ~410 MB + `nvidia-cudnn-cu12` ~570 MB directly into the user's speech helper Python environment) | https://docs.nvidia.com/cuda/eula/index.html | Only under NVIDIA EULA Attachment A (MJ does **not** redistribute) | Not bundled |

## Full Upstream MIT License Text (Desktop Base / Opensky)

```
MIT License

Copyright (c) 2026 Aryabandhu and Yashu Developer
Copyright (c) 2026 Saad Kamal and Opensky contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
