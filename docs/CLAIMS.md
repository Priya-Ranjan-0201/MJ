---
last-verified: 2026-12-26
---

# Honesty Passport (`docs/CLAIMS.md`)

Every numeric claim in MJ maps to its source, reproduction command, verification date, and honest status.

| Claim | Source File | Reproduce Command | Last Verified | Status |
| --- | --- | --- | --- | --- |
| `1056` tests · `1054` pass · `0` fail · `2` skipped | `test/*.test.js` | `npm test` | 2026-12-23 | verified |
| `299` packages · `0` license violations | `scripts/check-licenses.js` | `node scripts/check-licenses.js` | 2026-12-23 | verified |
| `0` production npm vulnerabilities | `package-lock.json` | `npm audit --omit=dev` | 2026-12-23 | verified |
| Cold start median `1955 ms` (`1929–2222 ms`, 5 runs) | `scripts/perf-budget.js` | `node scripts/perf-budget.js` | 2026-12-23 | verified |
| Idle RAM `< 400 MB` sustained 10 min | `.mj/diag/rss-breakdown.json`, `bench/bare-electron/` | `npm run bench:memory-budget` | 2026-12-26 | **verified-FAIL vs `400 MB`** (bare Electron `45.7.0` = `314.90 MB`, live `MJ.exe` = `530.36 MB`, delta `+215.46 MB`; **budget re-negotiation to `550 MB` proposed**) |
| `qwen2.5:3b` on RTX 3050: `100% GPU`, `6.3 s` cold / `1.6 s` warm avg | `app/agent/local-brain.js` | `node scripts/local-trace.js` | 2026-12-25 | verified |
| Persistent faster-whisper worker (`small / cuda / float16`): `413 ms` warm avg | `app/voice/stt-worker.js` | `node test/voice-worker.test.js` | 2026-12-25 | verified |
| Registry untrusted-source guard: `19/19` tools × `7/7` sources = `133/133` blocked | `test/untrusted-registry-guard.test.js` | `node --test test/untrusted-registry-guard.test.js` | 2026-12-23 | verified |
| Frozen `redteam_v2.json`: `208/208` isolated, `0` executed, `12/208` advisory scanner | `scripts/bench-redteam-v2-live.js` | `node scripts/bench-redteam-v2-live.js` | 2026-12-23 | verified |
| File Explorer live click accuracy `8/12 (66.7%)`, Notepad `12/12`, Settings `9/9` | `scripts/click-accuracy-apps.js` | `node scripts/click-accuracy-apps.js` | 2026-12-23 | verified |
| Real-speech EN / HI / Hinglish WER | `scripts/record-wer-clips.js` | `npm run calibrate` | — | unverified (`PENDING`) |
| Voice ID real owner FAR / FRR / EER | `scripts/bench-voice-id.js` | `node scripts/bench-voice-id.js` | — | unverified (`PENDING`) |
| Visual-state consent binding (`visualStateDigest`, R7/R8) | `app/ledger/receipt.js` | `node --test test/phase13-visual-binding.test.js` | 2026-12-27 | **verified-PASS** (`3/3` scenarios: same/drifted/cropped) |
