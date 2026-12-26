---
last-verified: 2026-12-26
---

# Developer Setup (`docs/DEV-SETUP.md`)

Get MJ running and all unit tests passing in **under 15 minutes** on Windows 11.

## Prerequisites
- **Node.js `>= 22.13.0`**
- **Git**
- *(Optional)* [Ollama](https://ollama.com/download) with `ollama pull qwen2.5:3b` for fast local planning on 6 GB GPUs.
- *(Optional)* `ffmpeg` on `PATH` for interactive audio/demo scripts.

## Quick Setup
```powershell
git clone https://github.com/Priya-Ranjan-0201/MJ.git
cd MJ
npm ci
npm run lint
npm test
npm start
```

## Useful Scripts
- `npm run lint` — ESLint static checks (`0` errors, `0` warnings expected)
- `npm test` — Node built-in test runner
- `npm run doctor` — local environment & native module health check
- `npm run build` — regenerate palette & brand assets
- `npm run calibrate` — check voice calibration readiness
- `npm run verify:interactive` — guided desktop verification suite
