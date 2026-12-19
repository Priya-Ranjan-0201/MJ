# DOOM DOOM 2.0 Architecture & Port Plan (`docs/dev/PLAN.md`)

**Date:** `2026-12-20`  
**Base:** upstream project `v0.8.0` at commit `8ce5784b93d13d0a112bca8b5a330ebc5e1358a5` (MIT), itself built on **Opensky** by Saad Kamal and contributors (MIT).
**1.x Source:** `Priya-Ranjan-0201/Doom-Doom` (MIT, based on **Freefall** by Walid Boulanouar / Freefall contributors, MIT).

---

## 1. Upstream Architecture Overview (Base Codebase)

| Layer | Key Files | Responsibility |
| --- | --- | --- |
| **Main Process** | `app/main.js` (4,107 LOC) | Electron lifecycle, IPC handlers, tray/window management, provider routing, command execution |
| **Preload Bridges** | `app/preload.js`, dashboard preload script, `app/island-preload.js`, `app/setup-preload.js`, `app/menu-preload.js`, `app/pulse-preload.js`, `app/controls/review-preload.js` | Context-isolated IPC bridges between renderers and main process |
| **Windows / UI** | dashboard UI files, `app/bar.html/js/css` (Floating Bar), `app/island.html/js/css` (Mac Notch), `app/setup.html/js/css` (Wizard), `app/overlay.html/js` (Pointer Preview), `app/tokens.css`, `app/brand.css` | Light/dark themes, Ctrl+Space floating bar, animated status cards, Smart mouse pointer |
| **Providers & Live** | `app/providers.js`, `app/gemini.js`, `app/gemini-wire.js`, `app/realtime.js`, `app/openai.js`, `app/openrouter.js`, `app/deepseek.js`, `app/vercel.js`, `app/trustedrouter.js`, `app/codex.js`, `app/local-vision.js`, `app/minicpm.js` | Gemini Live WS (`1 fps` change-gated `ScreenStream`), OpenAI Realtime, OpenRouter, custom OpenAI-compatible gateway, Ollama/LM Studio |
| **Wake Word & Speech** | `app/wake.js`, `app/wake.json`, `app/wake.ps1`, `app/speech.js`, `app/whisper.js`, `app/local-services.js`, `app/on-device.js`, `app/double-space.js` | Windows `System.Speech` wake grammar (`>=0.85` act, `0.76-0.85` unsure), local `whisper-server` (`ggml-base-q5_1.bin`), double-Space shortcut |
| **Hinglish & Commands** | `app/hinglish.js`, dashboard command module, `app/commands.js`, `app/desktop-voice.js`, `app/task-plan.js`, `app/workspace.js`, `app/workflows.js` | Devanagari transliteration, Hinglish verbs, 8-step ordered plans, 2–4 window grids, monitor targeting, swap/undo, `{{field}}` JSON workflows |
| **Controls & Guard** | `app/controls/windows.js`, `app/controls/mac.js`, `app/controls/linux.js`, `app/controls/map.js`, `app/controls/guard.js`, `app/controls/cost.js`, `app/desktop-state.js`, `app/browser-tabs.js`, `app/window-control.js` | Background PowerShell/.NET UIA worker, `findApp`/`findSite` reuse, ordinal targeting, `tesseract-wasm` OCR, review modes & keyword risk check |
| **Memory & Privacy** | `app/context-memory.js`, `app/journal.js`, `app/analytics.js`, `app/updates.js`, `app/permissions.js` | 16-entry session memory (optional 7-day OS-encrypted), opt-in isolated GA4 (removed/disabled in 2.0), `electron-updater` |
| **Headless Runner** | `app/headless/{cli,runner,capture,approve,open,target}.js` | CLI/scripted execution engine with approval and screenshot tests |
| **Packaging / CI** | `package.json`, `packaging/entitlements.mac.plist`, `.github/workflows/release.yml`, `scripts/verify-*.js` | electron-builder NSIS/ZIP/DMG, update manifest verification |

---

## 2. DOOM DOOM 1.x Components to Port (Phase 4)

| Component (from 1.x) | Target in 2.0 (JS/Node) | Priority |
| --- | --- | :---: |
| `SafetyGate` (`safe`/`careful`/`dangerous`/`blocked`, default ON, hands-free banner + reset, `always_confirm_reason`, voice-only block on pay/security, `Esc×2` + stop under `300 ms`) | `app/controls/doom-safety.js` + `app/controls/guard.js` + `app/controls/cost.js` (add Romanized Hinglish risk keywords!) | **P0 (Required)** |
| Attack suite (`14` scenarios + `33` confirmations/decider fail-closed checks) | `test/doom-safety-attacks.test.js` | **P0 (Required)** |
| Layered EN/HI/Hinglish router (`intent_layers.py` — test head-to-head vs upstream router on frozen held-out set first!) | `app/intent-layers.js` (only wire if it beats the current router on frozen held-out v2) | **P1** |
| Frozen held-out benchmark + SHA-256 CI guard + regression guard | `benchmarks/doom/`, `scripts/check-heldout-freeze.js`, `scripts/bench-routing.js` | **P1** |
| Secret redaction (`redact.py`) & provider-notice / privacy controls | `app/redact.js` + `app/context-memory.js` | **P1** |
| Stage timing breakdown (`wake`, `endpoint`, `stt`, `route`, `model`, `action`, `sound`) | `app/stage-timer.js` | **P2** |
| Hardware tier check (`hw_tier.py`) & offline mode guide | `app/hw-tier.js` | **P2** |

---

## 3. Session Plan
- **Session 1 (current):** Phase 0 (`PLAN.md`, `FEATURE_PARITY.md`), Phase 0.5 (`OWNERSHIP.md`), Phase 1 (base on the upstream project `8ce5784b`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, baseline `npm ci` + `npm test`), Phase 2 (rebrand the previous name to `"DOOM DOOM"`, replace identifiers/logo/analytics/publish targets, rerun full tests).
- **Session 2:** Phase 3 (full feature parity verification + `FEATURE_PARITY.md` updates).
- **Session 3:** Phases 4–7 (port DOOM DOOM 1.x safety gate, attack tests, frozen held-out comparison, Hindi/Hinglish tests, speed timers, docs, name check, release prep).
