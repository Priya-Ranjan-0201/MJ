# Changelog — DOOM DOOM 2.0

## `2.0.0` — 2026-12-20
### Added
- Rebuilt desktop app on the **upstream project `v0.8.0` (Electron 45 + Node.js, MIT)** keeping full Electron UX: `Ctrl+Space` floating bar, dark/light dashboard, Smart mouse pointer preview & return, 2–4 window layouts (`side by side`, `swap sides`, `undo last layout`, `monitor 2`), 8-step plans with progress & resume, voice follow-ups (`"thoda aur"`, `"dono ko side by side laga do"`), conversation memory (optional 7-day OS-encrypted), Gmail compose/attach, Gemini Live / OpenAI / OpenRouter / custom / local providers.
- **Full rebrand & account detachment:** Replaced name, wake phrases (`"Hey DOOM DOOM"`, `"Okay DOOM DOOM"`, `"Open DOOM DOOM"`), all artwork/SVG/tray icons, `appId` (`com.priyaranjan.doomdoom`), installer names (`DoomDoom-*`), publish target (`Priya-Ranjan-0201/Doom-Doom-2`, `draft`), and removed the upstream project's GA4 measurement ID (`DOOM_GA4_ID` empty → hard-off).
- **Hardened Safety Gate (`app/controls/doom-safety.js`, `guard.js`, `cost.js`):** Default `reviewMode` changed from `"never"` → **`"matters"`**; `pay`, `delete`, `send`, `run`, `agree`, `close_window`, `close_tab` **always ask** even in hands-free; added **Romanized Hinglish** risk keywords; added `test/doom-safety-attacks.test.js` (`72/72` safety/guard/approval tests passing).
- **Benchmarks & Utilities:** Frozen `benchmarks/doom/heldout_set_v2.json` head-to-head script (`scripts/bench-routing.js`), freeze guard (`scripts/check-heldout-freeze.js`), `app/hw-tier.js`, and 7-stage `app/stage-timer.js`.
- **Docs:** `OWNERSHIP.md`, `UPSTREAM.md`, `THIRD_PARTY_NOTICES.md`, `NAME_CHECK.md`, `PROVIDER_TERMS.md`, `PLATFORMS.md`, `RELEASE_CHECKLIST.md`, `README.hi.md`.

### Known Limits
- Windows installer is **unsigned** (Windows SmartScreen may warn; verify `SHA256SUMS.txt`).
- Real microphone `"Hey DOOM DOOM"` test, Windows 10 clean VM install, and macOS Apple Silicon DMG remain **untested** (`OWNER`).
- `DOOM DOOM` carries high trademark risk (`docs/NAME_CHECK.md`) — review backup names before commercial/store release.
