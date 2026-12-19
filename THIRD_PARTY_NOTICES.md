# Third-Party Notices (`THIRD_PARTY_NOTICES.md`)

DOOM DOOM 2.0 (`v2/doom-on-jiwa`) builds upon open-source software credited below. All original MIT copyright and permission notices are preserved in full.

## Primary Upstream Projects

| Project | Version / Commit | License | Source URL | Redistribution | Commercial Use |
| --- | --- | --- | --- | :---: | :---: |
| **Jiwa** | `v0.8.0` (`8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`) | MIT (`Copyright (c) 2026 Aryabandhu and Yashu Developer (Jiwa)`) | https://github.com/AryaBandhu/jiwa | Yes | Yes |
| **Opensky** | Bundled inside Jiwa | MIT (`Copyright (c) 2026 Saad Kamal and Opensky contributors`) | Upstream base inside Jiwa | Yes | Yes |
| **Freefall** *(for any DOOM DOOM 1.x safety/benchmark logic ported in Phase 4)* | `MIT` | MIT (`Copyright (c) 2026 Freefall contributors`) | https://github.com/walidboulanouar/freefall | Yes | Yes |

## Runtime npm Dependencies (from `package.json`)

| Package | Version | License | Source URL | Redistribution | Commercial Use |
| --- | --- | --- | --- | :---: | :---: |
| `@tesseract.js-data/eng` | `1.0.0` | Apache-2.0 | https://www.npmjs.com/package/@tesseract.js-data/eng | Yes | Yes |
| `electron-updater` | `6.8.11` | MIT | https://www.npmjs.com/package/electron-updater | Yes | Yes |
| `koffi` | `^3.5.0` | MIT | https://www.npmjs.com/package/koffi | Yes | Yes |
| `tesseract-wasm` | `0.11.0` | MIT | https://www.npmjs.com/package/tesseract-wasm | Yes | Yes |
| `ws` | `^8.23.2` | MIT | https://www.npmjs.com/package/ws | Yes | Yes |
| `electron` *(runtime shell, devDep)* | `^45.7.0` | MIT | https://www.npmjs.com/package/electron | Yes | Yes |

## Optional / Bundled Local Models (Verified before shipping)

| Model | License | Source URL | Redistribution | Commercial Use |
| --- | --- | --- | :---: | :---: |
| `whisper.cpp` `ggml-base-q5_1.bin` | MIT (OpenAI Whisper weights) | https://huggingface.co/ggerganov/whisper.cpp | Yes | Yes |

## Full Upstream MIT License Text (Jiwa / Opensky)

```
MIT License

Copyright (c) 2026 Aryabandhu and Yashu Developer (Jiwa)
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
