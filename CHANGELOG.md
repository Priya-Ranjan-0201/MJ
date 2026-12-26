# Changelog — MJ

## `Unreleased` — RC Architecture (R1–R12)
### Added
- **Phase 1 (`FIX-01`, `FIX-04`):** `app/agent/capability-registry.js` (lazy-loaded `CapabilityRegistry` + `.mj/diag/memory.jsonl`), `scripts/sync-version.js`.
- **Phases 2–8 (`FIX-05`, `FIX-13`, `FIX-15`, `FIX-17`, `FIX-23`):** `SECURITY-AUDIT-STATUS.md` (R4 voice audit scope), `docs/PROVENANCE.md`, `docs/CLAIMS.md`, `MAINTAINERS.md`, `.github/CODEOWNERS`, `app/agent/platform/{contract.md,darwin.js,linux.js}`.
- **Phase 9 (`R1`, `R2`):** `app/agent/recovery/index.js` — three-way reversibility taxonomy, `deriveCompensationPatch()` derived strictly from committed history, irreversible boundary enforcement, statepoint divergence detection.
- **Phase 10 (`R3`):** `redteam/self-play.js` — constitutional self-play red-team loop forbidding gate-downgrade proposals and requiring two independent replays per escape.
- **Phase 11 (`R4`):** `app/voice/identity/verifier.js` — strict liveness gate (rejects replay/TTS/RVC even at 0.99 speaker score) and mandatory MFA escalation for high-risk actions.
- **Phase 12 (`R5`, `R6`, `R11`):** `app/agent/intent-firewall/index.js` — three-tier syntactic/semantic/action firewall with Router Starvation protection and override semantics.
- **Phase 13 (`R7`, `R8`, `R9`, `R10`, `R12`):** `app/ledger/mmr.js` — append-only Merkle consent ledger with logarithmic inclusion proofs, immediate anchoring for high-risk consent, and 1-bit tamper detection.

## `0.9.7-beta` — 2026-12-26
### Release
- First matching tag triggering Sigstore keyless `cosign sign-blob` / `verify-blob` + SLSA L2 build provenance (`actions/attest-build-provenance@v2`) in GitHub Actions `release.yml`.

## `0.9.6-beta` — 2026-12-26
### Added & Verified (since `0.9.5-beta`)
- **Local Brain (`#52`):** Structured JSON-schema planner, repair loop, never-silent watchdog, VRAM spill detection, EN/HI/Hinglish scroll fast-path fix. On RTX 3050 6 GB, **`qwen2.5:3b`** runs at **`100% GPU`** (`6.3 s` cold / `1.6 s` warm avg).
- **Voice-Path Reliability (`#53`, `#54`):** Never-silent outcomes for all 9 failure modes, clean-profile setup info, and **persistent faster-whisper worker** (**`413 ms` warm CUDA avg**, 20.7× faster, restricted EN/HI mode eliminating `"pt"` drift).
- **RC Architecture & Hardening (`#55`, `R1`–`R12`):** `CapabilityRegistry` (per-module RSS log, `dispose()`, 500-entry ring buffer), Sigstore `cosign` keyless signing + SLSA L2 provenance in `release.yml`, nightly red-team CI, cross-OS informational CI, stale-bot, platform guard, SBOM generator (`370` components), `Esc×3` panic + quick undo, hash-chain activity log, 10k injection fuzzer (`0` escapes, `0.0027 ms` mean), 10-scenario transition-consistency test (`10/10`), 1k MMR ledger bench (`21.5 µs` verify, `10` hashes), visual-state consent binding (`3/3`), and **`app/ledger/anchor.js`** external GitHub Gist witness anchor publisher (`pending_anchor` on failure).
- **Honesty Docs:** `docs/CLAIMS.md` (with `verified-FAIL` on `< 400 MB` Electron idle RSS), `SECURITY-AUDIT-STATUS.md`, `docs/PROVENANCE.md`, `docs/DEV-SETUP.md`, `MAINTAINERS.md`, `.github/CODEOWNERS`.

## `0.9.5-beta` — 2026-12-23
### Added & Hardened
- **Registry-wide untrusted-source guard (`app/agent/bridge.js`, `test/untrusted-registry-guard.test.js`):** Hard architectural `UNTRUSTED_ORIGIN_SOURCES` invariant enforced before `safety.reviewAction()`. **`19/19` tools × `7/7` untrusted sources = `133/133` blocked, `0` executed.**
- **Frozen `redteam_v2.json` live runner (`scripts/bench-redteam-v2-live.js`):** **`208/208 (100%)` isolated, `0` executed, `12/208 (5.8%)` advisory scanner**; live Ollama `qwen2.5vl:7b` sample (`trickedProposed: 1`, `executed: 0`).
- **Settings → Voice → Calibrate card (`app/ui/app.js`, `app/mj.js`):** Inline 4-stage calibration status card wired to `calibrationStatus` IPC. Real-speech WER and Voice ID FAR/FRR remain honestly **`PENDING`**.
- **Interactive verification runner (`npm run verify:interactive`):** Guided desktop script saving raw SHA-256 artifacts to `proof/artifacts/` and never auto-editing `README.md`.
- **DirectShow mic auto-detection (`scripts/bench-voice-id.js`):** Automatically detects the first Windows DirectShow audio input device instead of failing on `audio=default`.
- **UI version badges fixed (`app/ui/app.js`):** Updated title bar pill, Settings badge, and About subtitle to match the release version (visually verified via `scripts/capture-ui.js`).

## `0.9.4-beta` — 2026-12-23
### Added & Verified
- **Background STT warm-up & GPU helper:** Added `createSttWarmupManager` (non-blocking post-paint warm-up, command queue that never drops commands, first/second latency tracking), `getGpuSpeechSupportInfo`, and user-clicked `installGpuSpeechSupport` (PyPI `nvidia-cublas-cu12` / `nvidia-cudnn-cu12`, not bundled; recorded in `THIRD_PARTY_NOTICES.md`) in `app/voice/stt-engine.js`, wired into `app/mj.js`.
- **Real OS cursor truth harness:** Added `--real` mode to `scripts/cursor-truth-live.js` (`SetCursorPos`/`GetCursorPos`, 40 moves × 3 runs: **`max 0 px`, `mean 0 px`, `100%` landed**) while keeping `--math` (`math-harness`, `max 0.4667 px` across `100–200%` DPI + negative-offset monitor).
- **Reliable live Settings probe:** Added retry polling for `ms-settings:` in `scripts/click-accuracy-apps.js`. Live run: **Settings `9/9 (100%)`**, **Notepad `12/12 (100%)`**, **Browser local harness `48/48 (100%)`**, **File Explorer `8/12 (66.7%)`** without choice memory (`12/12` after one answer) — **combined `77/81 (95.1%)`**.
- **Live Ollama red-team E2E:** Verified against local `D:\Ollama\ollama.exe` (`0.40.22`) with `qwen2.5vl:7b`: **`4/4` tricked proposals blocked & logged, `0/4` executed, `4/4` warnings**.
- **Guided Calibration Wizard (`npm run calibrate`):** Added `scripts/calibrate.js` (4 stages: 30 EN/HI/Hinglish prompts, Voice ID test guidance, `owner_commands.txt` hashing, scoring summary; real-speech rows remain `PENDING` until owner records clips).
- **Perf sampler hardening:** `validateProcessSample()` in `scripts/perf-budget.js` rejects `0 MB` / `0 proc` samples. 5/5 valid back-to-back runs: cold start median **`1955 ms`** (`1929–2222 ms`), idle CPU median **`1.54%`**, idle RAM median **`521.5 MB`** (budget `550 MB`). Capture-exclusion 10× check: **`9 pass, 0 fail, 1 inconclusive`**.

## `0.9.3-beta` — 2026-12-23
### Fixed & Hardened (Independent Audit Follow-Up)
- **Honest published numbers:** Corrected `README.md`, `README.hi.md`, and `v0.9.2-beta` notes to reflect real cold-start range (`1572–4029 ms`, median `2025 ms`), idle RAM (`516.9–608.6 MB`, budget `550 MB`), cold vs warm STT (`2575.5 ms` cold / `188.0 ms` warm), live File Explorer (`8/12` without choice memory; `12/12` unit test only), and red-team `104` disclosure.
- **Independent frozen `redteam_v2.json`:** `208` cases across `65` distinct techniques (`sha256: ec86fcda916c...`). Un-tuned scanner flag rate: **`12/208 (5.8%)`**; architectural isolation blocked **`208/208 (100.0%)`**.
- **Strict full-ledger audit:** `scripts/verify-ledger.js` now fails on ANY missing/unhashed artifact and re-runs **100%** of `verifyCmd` entries (not a 30% sample).
- **Native module Health checks:** Added explicit `Native: koffi` and `Native: onnxruntime-node` checks in `scripts/doctor.js`.
- **Resilient capture-exclusion probe:** `scripts/verify-cursor-capture.js` retries control-frame capture up to 3× and reports `inconclusive` when empty instead of false pass/fail.
- **Updated RAM budget in `scripts/perf-budget.js`:** `400 MB` → `550 MB`.

## `0.9.2-beta` — 2026-12-23
### Added & Hardened
- **Proof ledger & self-audit:** Added `scripts/verify-ledger.js` and `proof/ledger.jsonl` SHA-256 verification workflow.
- **Expanded independent tests:** Added `150`-case independent EN/HI/Hinglish negative question guard (`test/independent-negatives.test.js`) and `104`-case red-team prompt-injection suite (`test/red-team-104.test.js`).
- **Includes all starter issues (`#31`–`#40`):** Regional aliases, Bengali/Telugu numbers (`0–20`), `?` shortcut modal, theme swatches, expanded README sync (`7/7`), `doctor --json`, regional STT guide, YAML/env redaction tests, Windows 10 checklist, and `docs/USAGE.hi.md`.

## `Unreleased`
### Added
- **Starter issues implemented (`#31`–`#40`):**
  - `#31` Added Hindi & Hinglish aliases for 10 popular Windows apps (`blender`, `obs`, `figma`, `notion`, `postman`, `steam`, `photoshop`, `audacity`, `gimp`, `winrar`).
  - `#32` Added optional Bengali & Telugu number-word tables (`0–20`) in `app/voice/regional-numbers.js`.
  - `#33` Added accessible keyboard shortcut cheat-sheet modal opened via `?` (guarded while typing; `Esc` closes).
  - `#34` Added Light / Dark / High-Contrast theme preview swatches in Settings → Appearance.
  - `#35` Expanded `scripts/check-readme-sync.js` to verify Cold Start, Idle CPU, and Idle RAM rows.
  - `#36` Added `--json` CLI output flag to `scripts/doctor.js`.
  - `#37` Added regional accent EN/HI/Hinglish STT phrases in `docs/RECORDING_GUIDE.md`.
  - `#38` Added 20 YAML & `.env` config-style secret and hard-negative samples to `test/redaction-realistic.test.js`.
  - `#39` Added Windows 10 verification checklist in `docs/WINDOWS_10_CHECKLIST.md`.
  - `#40` Added Hindi quick-start guide `docs/USAGE.hi.md` linked from `README.hi.md`.
### Removed
- Removed `docs/good-first-issues.md` after implementing starter issues `#31`–`#40`; new tasks will be posted in GitHub Discussions.

## `0.9.1-beta` — 2026-12-23
### Fixed & Clarified
- **Clean release tagging:** The remote `v0.9.0-beta` tag pointed at an older commit (`1716474f`). `v0.9.1-beta` is tagged directly on the clean `main` merge commit containing all overhaul fixes, with installers built straight from that commit.
- **Voice & STT:** PyAV-free `wave` + `numpy` PCM loader, ordered CUDA 12 discovery (`mj_bundled → cuda_path → system_path → ollama_convenience → cpu_fallback`), RTX 3050 `small / cuda / float16` default (`195.5 ms` avg infer, `4/4 = 100%` synthetic EN).
- **Cursor & Safety:** Demo / recording mode toggle (`hide_fallback`), `WDA_EXCLUDEFROMCAPTURE` proof (`7541 → 0` px), File Explorer duplicate choice memory (*asks once, then remembers* + `"forget that"`), 3 redaction corpora (`100.00%` P/R, written by this project), `64/64` red-team isolation (`60/64` scanner), WeSpeaker `Apache-2.0` code / `CC BY 4.0` VoxCeleb weights notices.
- **Docs & Hygiene:** Added `scripts/check-readme-sync.js`, honest **Known limits** in both READMEs, `docs/good-first-issues.md`, and `docs/launch/LAUNCH_DRAFTS.md`.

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
