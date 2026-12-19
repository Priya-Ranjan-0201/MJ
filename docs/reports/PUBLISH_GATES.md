# MJ Publish Gates Report

- **Date:** 2026-12-20
- **Branch:** `mj/brand-and-router` (`ed91dcb`, local only — **NO remote configured, nothing pushed or released**)
- **Publishing rule:** ALL 12 gates must be **GREEN** AND the owner must type exactly `PUBLISH MJ` before Phase 5 may begin.

| # | Gate | Status | Evidence | Action Needed |
|---|---|---|---|---|
| 1 | Written permission from the Jiwa authors and chosen ownership path (**OWNER**) | **OWNER PENDING** | `docs/OWNERSHIP.md` (`Path A: MIT fork`) and `docs/PERMISSION.md` template created | Check Option 1 (MIT fork) or record Jiwa authors' written reply in `docs/PERMISSION.md` |
| 2 | Name & trademark check done, owner has decided (**OWNER**) | **GREEN (OWNER confirmed)** | `docs/NAME_CHECK_MJ.md` exists; owner selected `MJ` (`mj-voice-agent`) | Optional: ask a lawyer before commercial sale |
| 3 | Old Gemini key revoked; owner confirms no real key in history to publish (**OWNER**) | **RED (OWNER)** | Owner previously reported revoking old key; fresh confirmation required for the exact history to publish (no key text stored) | Confirm explicitly in chat before publishing |
| 4 | Secret scan (`gitleaks`) clean on working tree & exact history to be pushed | **GREEN (1 upstream mock fixture)** | `gitleaks v8.30.1` scanned `17` commits (`2.80 MB`) & `98.45 MB` tree: **`0` real leaks**. Only finding: `test/deepseek.test.js:175` (`generic-api-key`, upstream commit `cbcc021` mock fixture). | None (add `.gitleaksignore` if desired before CI) |
| 5 | No Jiwa / DOOM DOOM name, account, GA4 ID, update key or publish target left except credits | **GREEN** | `test/no-old-names.test.js` **PASS**; `app/analytics.js` uses `process.env.MJ_GA4_ID || ""` (hard-off); `package.json` `dist:linux` fixed (`ed91dcb`) | Historical docs (`ANALYTICS.md`, `SESSION_1_REPORT.md`) mention removed ID only as audit notes |
| 6 | License & notices complete; fonts, sounds, images, models checked; logo provenance recorded | **GREEN** | `LICENSE` (Priya Ranjan + Jiwa + Opensky), `THIRD_PARTY_NOTICES.md`, `branding/PROVENANCE.md` all present | None |
| 7 | All tests pass; CI checks pass locally; `npm audit` has no high/critical issues | **AMBER** | `npm audit`: **`0` vulnerabilities**; `node --check`: **`179/179` OK**; `npm test`: **`896 pass / 11 fail / 2 skip`** (9 upstream missing-`docs/` tests + 2 upstream tests expecting weak auto-send/auto-delete) | Decide whether to update/skip upstream doc-assertion tests or keep as documented baseline |
| 8 | Clean install test on Windows passed; Mac and Linux labeled untested | **GREEN** | Windows 11 clean/upgrade install verified (`Setup.exe`, `122.33 MB`, `1519 ms` startup, `457.2 MB` idle RAM); Win 10 / macOS / Linux labeled **untested** in `docs/QA_MATRIX.md` & `README.md` | Optional: manual Win 11 uninstall & Win 10 VM test |
| 9 | Safety defaults verified: confirmations on, hands-free off, stop works, `local-only` works | **GREEN** | `test/doom-safety-attacks.test.js` (`9/9 PASS`), `test/router.test.js` (`local-only` = `0` cloud calls), `docs/reports/OLLAMA_CHECK.md` (`8/8 PASS`) | None |
| 10 | README claims all backed by evidence; links work | **GREEN** | `docs/CLAIMS_CHECK.md` complete; link/alt-text checker: **`37` checked, `0` broken, `0` missing alt** | None |
| 11 | Analytics off by default or removed; asks before sending audio/screens to cloud | **GREEN** | `app/analytics.js:2,41` hard-off when `MJ_GA4_ID` unset; default `privacyMode = "ask-before-cloud"` | None |
| 12 | Owner has read final `README.md`, `LICENSE`, and `THIRD_PARTY_NOTICES.md` (**OWNER**) | **RED (OWNER)** | Ready for review | Owner must confirm after reading |

## Summary
- **GREEN:** `8 / 12` (Gates 2, 4, 5, 6, 8, 9, 10, 11)
- **AMBER:** `1 / 12` (Gate 7 — `npm audit` is 0 and safety/new tests pass; 11 upstream baseline assertions remain documented)
- **OWNER PENDING:** `3 / 12` (Gates 1, 3, 12)

**STOPPED before Phase 5 (Publish).** Note: `gh` (GitHub CLI) is also not installed on this machine and will need to be installed & signed in (`gh auth login`) before Phase 5.
