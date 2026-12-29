# Real State Check — Items (a)–(l) (`proof/artifacts/state-check.md`)

Read-only verification performed on `2026-12-30` on branch `feature/simple-background` (`68f30af`).
Every item is honestly marked **`VERIFIED`** or **`NOT VERIFIED`** with exact file/command evidence. Zero fabricated claims.

| Item | Status | Evidence |
| --- | --- | --- |
| **(a) Persistent speech worker (`app/voice/stt-worker.js`)** | `NOT VERIFIED` | File exists (`app/voice/stt-worker.js`, `10,427` B), but `Select-String` across `app/*.js` and `app/voice/*.js` shows **no runtime caller** importing/requiring `stt-worker.js` yet (only `stt-worker.js` imports `./self-test`). |
| **(b) Restricted language handling (`en`/`hi`)** | `VERIFIED` | `app/voice/stt-worker.js:22` defines `ALLOWED_LANGUAGES = Object.freeze(["en", "hi"])`; `chooseRestrictedLanguage()` (`:32`) and embedded Python worker (`:61`) restrict detection to `['en', 'hi']`. |
| **(c) Self-contained speech env** | `NOT VERIFIED` | `app/voice/python`, `resources/python`, and `vendor/python` do not exist (`False` × 3). Local STT depends on an external/user-installed Python + `faster-whisper` environment. |
| **(d) 9 never-silent outcomes (`app/voice/self-test.js`)** | `VERIFIED` | `app/voice/self-test.js:12-67` defines all 9 frozen outcomes (`mic_muted`, `wrong_device`, `permission_off`, `speech_helper_missing`, `helper_crash`, `stt_timeout`, `very_quiet_speech`, `noise_only`, `voice_id_rejected`) with `neverSilent: true` in `getVoiceFailureOutcome()`. Wired into `app/mj.js:743,750` and `app/voice/stt-worker.js:20`. |
| **(e) Wake-word gate wired + audio-based** | `NOT VERIFIED` | Text-stage gate `app/voice/wake-detector.js` (`13,226` B) exists and passes unit tests (`7/7`), but `app/voice/wake-audio-stage.js` is `MISSING` at Step 0 time (in progress by `@audio-router`), and `app/mj.js` does not yet wire `wake-detector.js`. |
| **(f) Background mode** | `NOT VERIFIED` | Partial legacy pieces exist (`app/login.js:169` `setLoginItemSettings`, `app/presence.js:75,87` `createTray()`), but unified `app/background/manager.js` is `MISSING` at Step 0 time (in progress by `@orb-hud`). |
| **(g) 3-place simple UI** | `NOT VERIFIED` | `app/ui/app.js` still renders **7 sidebar tabs** (`home`, `voice`, `tasks`, `connections`, `history`, `debug`, `settings`). Simplification inventory is written in `proof/artifacts/ui-inventory.md` (`25 CORE`, `28 ADVANCED`, `3 REMOVE`), not yet applied to `app/ui/app.js`. |
| **(h) Floating-bar settings + zero-drift** | `NOT VERIFIED` | `app/bar-position.js` (`15,496` B) exists and passes `test/bar-position.test.js` (`5/5`, `<= 1 px` drift), but it is **not yet wired** into `app/mj.js` or `app/ui/` settings. |
| **(i) Glass UI on main + budgets** | `VERIFIED` | Liquid Glass UI merged on `main` @ `8b3a6b8` (`app/ui/glass.css`, `21,504` B; `README.md:50` lists Modern Glass UI). Performance budgets verified in `proof/artifacts/interactive-perf-budget.json` (load `8.21 ms <= 250 ms`, heap `5.78 MB <= 128 MB`, `buildScreenState()` `2.28 ms <= 15 ms`, safety+intent `0.016 ms <= 5 ms`) and `proof/artifacts/peak-rss.json` (overall peak RSS `58.22 MB`). |
| **(j) Ledger entries == README numbers** | `NOT VERIFIED` | `app/ledger/` contains code (`anchor.js`, `mmr.js`, `receipt.js`) and `proof/artifacts/peak-rss.json` records `58.22 MB` / `1040.24 ms`, which are **not** synced into `README.md`. Additionally, `README.md:257` cites `MJ-0.9.7-beta-win-x64-Setup.exe` as `236,142,526 B`, whereas local `dist/MJ-0.9.7-beta-win-x64-Setup.exe` is `145,917,778 B` (`139.16 MB`). |
| **(k) Demo GIF freshness** | `NOT VERIFIED` | `assets/demo.gif` (`23,676,651` B) was last committed on `2026-12-22` (`c5daa90`) and locally modified `2026-12-23`, predating the `2026-12-27` Liquid Glass UI (`8b3a6b8`). |
| **(l) Calibrate flow (CLI + in-app)** | `VERIFIED` | CLI exists in `scripts/calibrate.js` (`package.json` script `calibrate: node scripts/calibrate.js`) with 4-stage workflow; in-app card exists in `app/ui/app.js` (`#voiceCalibrateCard`, calls `pilot.voice("calibrationStatus")`). Real-speech WER remains `PENDING` until owner clips exist (`0/30`). |

## Tally
- **`VERIFIED`:** 4 / 12 (`b`, `d`, `i`, `l`)
- **`NOT VERIFIED`:** 8 / 12 (`a`, `c`, `e`, `f`, `g`, `h`, `j`, `k`)
