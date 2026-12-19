# MJ Public Claims Check

Every factual claim in `README.md` and `README.hi.md` maps directly to a file in this repository.

| Claim | Evidence File | Verified Date |
|---|---|---|
| Built on an upstream project (MIT) & Opensky (MIT) | `LICENSE`, `THIRD_PARTY_NOTICES.md`, `docs/UPSTREAM.md` | 2026-12-20 |
| Windows 11 installer size `122.33 MB` & SHA-256 `d7b292ed...ede3` | `docs/reports/POLISH_PHASE_2_REPORT.md` | 2026-12-20 |
| macOS & Linux labeled untested / experimental | `docs/PLATFORMS.md`, `docs/QA_MATRIX.md` | 2026-12-20 |
| Ollama live check `8/8 PASS` (`v0.40.22`, `qwen2.5vl:7b`) | `docs/reports/OLLAMA_CHECK.md` | 2026-12-20 |
| Warm streaming TTFT `254.4 ms`, cold chat `10423 ms`, vision `3640.4 ms` (`"Orange."`) | `docs/reports/OLLAMA_CHECK.md` | 2026-12-20 |
| Router decision overhead p50 `0.00 ms`, p95 `0.01 ms` (150 cmds) | `docs/reports/router-compare.json` | 2026-12-20 |
| `local-only` mode makes 0 cloud calls | `test/router.test.js`, `docs/reports/OLLAMA_CHECK.md` | 2026-12-20 |
| Always-ask floor (`pay`, `delete`, `send`, `run`, `agree`) | `app/controls/guard.js`, `test/doom-safety-attacks.test.js` | 2026-12-20 |
| Chocolate truffle WCAG contrast passes | `branding/tokens.json`, `test/palette.test.js` | 2026-12-20 |
| 0 stray non-truffle colors across 22 CSS/HTML files | `docs/reports/POLISH_PHASE_2_REPORT.md` | 2026-12-20 |
| Full `npm test`: `896 pass / 909` (`11 fail`, `2 skip`) | `docs/reports/POLISH_PHASE_2_REPORT.md` | 2026-12-20 |
| `npm audit`: `0` vulnerabilities | `docs/reports/POLISH_PHASE_2_REPORT.md` | 2026-12-20 |
| Cold startup `1519 ms`, idle RAM `457.2 MB` (5 processes) | `docs/reports/POLISH_PHASE_2_REPORT.md` | 2026-12-20 |
| Real speech WER (30 clips) marked **OPEN** | `docs/QA_MATRIX.md` | 2026-12-20 |
| Analytics optional & off by default | `ANALYTICS.md`, `app/analytics.js` | 2026-12-20 |
| Self-echo playback gate (`450 ms` tail, `1800` RMS barge-in) | `app/gemini.js`, `test/gemini.test.js` | 2026-12-20 |
