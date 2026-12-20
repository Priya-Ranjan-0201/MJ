# Changelog — MJ

## `0.9.0-beta` — 2026-12-21
### Changed
- **Honest beta positioning & versioning:** Re-versioned from `2.0.0` to `0.9.0-beta` to reflect real platform status (Windows 11 active target; Windows 10, macOS, and Linux marked **untested**). Installer artifacts use `MJ-${version}-...` (`MJ-0.9.0-beta-win-x64-Setup.exe`, `MJ-0.9.0-beta-win-x64.zip`).
- **Tagline updated:** `"The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish."`
- **Repository overhaul (Phases 1–2):**
  - Removed internal reports, unused branding explorations, duplicate assets, and dead scripts.
  - Consolidated packaging and build-only brand assets under `build/` (kept `config/` for `app.asar`).
  - Renamed legacy benchmark subdirectory to `benchmarks/` and preserved SHA-256 freeze guard.
  - Limited `docs/` to `ARCHITECTURE.md`, `SECURITY-MODEL.md`, and `USAGE.md`.
  - Removed obsolete product comparisons and legacy wording while preserving all MIT copyright notices verbatim in `LICENSE` and `THIRD_PARTY_NOTICES.md`.
  - Added ESLint 10 (MIT), Prettier config, `.editorconfig`, clean `.gitignore`, and `dev`/`lint`/`build` scripts.
  - Fixed test suite to **100% pass (0 failures)** by removing 6 obsolete missing-file test files, inverting the 2 hands-free safety tests in `test/desktop-tasks.test.js` to assert that `send`, `delete`, and `pay` always confirm, and adding core unit coverage (`test/phase2-core.test.js`).

### Known Limits
- Windows installer is **unsigned** (Windows SmartScreen may warn; verify SHA-256 checksums before running).
- Windows 10, macOS, and Linux builds are **untested**.
- Real microphone voice-accuracy benchmark (WER) has not yet been recorded.

## `2.0.0` — 2026-12-20
### Added
- Desktop app built on Electron 45 + Node.js (MIT): `Ctrl+Space` floating bar, dark/light dashboard, Smart mouse pointer preview & return, 2–4 window layouts (`side by side`, `swap sides`, `undo last layout`, `monitor 2`), 8-step plans with progress & resume, voice follow-ups, optional 7-day OS-encrypted conversation memory, Gmail compose/attach, and Gemini Live / OpenAI / OpenRouter / custom / local Ollama providers.
- **MJ brand & account detachment:** Replaced product name, wake phrases (`"Hey MJ"`, `"Okay MJ"`, `"Open MJ"`), artwork/SVG/tray icons, `appId` (`com.priyaranjan.mj`), installer names (`MJ-*`), publish target (`Priya-Ranjan-0201/mj-voice-agent`, `draft`), and disabled analytics by default (`MJ_GA4_ID` unset).
- **Hardened safety gate (`app/controls/doom-safety.js`, `app/controls/guard.js`, `app/controls/cost.js`):** Default `reviewMode` is `"matters"` (Half Permission); `pay`, `delete`, `send`, `run`, and `agree` always ask even in Full Permission mode; added Romanized Hinglish risk keywords and `test/doom-safety-attacks.test.js`.
- **Smart local-and-cloud router (`app/router/`):** Added `SmartModelRouter` with `local-only`, `ask-before-cloud` (default), and `cloud-allowed` privacy modes, localhost-only Ollama guard, and frozen benchmark `benchmarks/heldout_set_v2.json` with SHA-256 freeze guard (`scripts/check-heldout-freeze.js`).
