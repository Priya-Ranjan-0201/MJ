# Changelog — MJ

## `2.0.0` — 2026-12-20
### Added
- Desktop app built on Electron 45 + Node.js (MIT): `Ctrl+Space` floating bar, dark/light Chocolate truffle dashboard, Smart mouse pointer preview & return, 2–4 window layouts (`side by side`, `swap sides`, `undo last layout`, `monitor 2`), 8-step plans with progress & resume, voice follow-ups, optional 7-day OS-encrypted conversation memory, Gmail compose/attach, and Gemini Live / OpenAI / OpenRouter / custom / local Ollama providers.
- **MJ brand & account detachment:** Replaced product name, wake phrases (`"Hey MJ"`, `"Okay MJ"`, `"Open MJ"`), artwork/SVG/tray icons, `appId` (`com.priyaranjan.mj`), installer names (`MJ-*`), publish target (`Priya-Ranjan-0201/mj-voice-agent`, `draft`), and disabled analytics by default (`MJ_GA4_ID` unset).
- **Hardened safety gate (`app/controls/doom-safety.js`, `app/controls/guard.js`, `app/controls/cost.js`):** Default `reviewMode` is `"matters"` (Half Permission); `pay`, `delete`, `send`, `run`, and `agree` always ask even in Full Permission mode; added Romanized Hinglish risk keywords and `test/doom-safety-attacks.test.js`.
- **Smart local-and-cloud router (`app/router/`):** Added `SmartModelRouter` with `local-only`, `ask-before-cloud` (default), and `cloud-allowed` privacy modes, localhost-only Ollama guard, and frozen benchmark `benchmarks/heldout_set_v2.json` with SHA-256 freeze guard (`scripts/check-heldout-freeze.js`).
- **Docs:** `docs/ARCHITECTURE.md`, `docs/SECURITY-MODEL.md`, `docs/USAGE.md`, `THIRD_PARTY_NOTICES.md`, `README.hi.md`.

### Known Limits
- Windows installer is **unsigned** (Windows SmartScreen may warn; verify SHA-256 hashes before running).
- Real microphone voice-accuracy benchmark (WER), Windows 10 clean install, macOS, and Linux builds remain **untested**.
