# MJ QA Matrix

- **Date:** 2026-12-20
- **Build:** `MJ-2.0.0-win-x64-Setup.exe` (`mj/brand-and-router`)
- **Primary Test Machine:** HP Victus 15-fb3xxx · AMD Ryzen 7 7445HS · NVIDIA RTX 3050 6GB · 15.2 GB RAM · Windows 11 (`10.0.26300.0`)
- **Status Legend:** `PASS` = measured/verified in this repo; `OPEN` = needs human/physical/long-duration run; `UNTESTED` = platform/hardware not available; `INFO` = intentional policy difference vs upstream.

## Summary Counts
- **Automated `npm test`:** `909` tests (`896 pass / 11 fail / 2 skipped`)
  - 9 fails: upstream Jiwa baseline tests expecting deleted/absent upstream doc files (`costs`, `demo`, `design`, `desktop-demo`, `language-guides`) — **P2**
  - 2 fails: upstream Jiwa tests asserting weak `reviewMode="never"` auto-send/auto-delete (`desktop-tasks.test.js:135,150`) — **INFO (intentional safety hardening)**
- **Open P0 / P1 bugs:** `0` verified open in automated/local checks; human/physical checks listed as `OPEN`.

## 1. Install and First Run

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 1.1 | Clean install (Windows 11) | Run `MJ-2.0.0-win-x64-Setup.exe /S` | Installs to `%LOCALAPPDATA%\Programs\mj-voice-agent\MJ.exe`, exit `0` | Exit `0`, binary launches cleanly | PASS | Re-verified in Phase 2 |
| 1.2 | Clean uninstall (Windows 11) | Run uninstaller, check Program Files/registry/startup | Removes app binary & shortcuts cleanly | Not run destructively on active install | OPEN | OWNER manual check |
| 1.3 | Clean install (Windows 10) | Install & launch on Windows 10 VM/PC | Installs and runs first command | No Windows 10 machine available | UNTESTED | Label honestly |
| 1.4 | Portable build | Run unpacked `dist\win-unpacked\MJ.exe` | Starts cleanly without installer | Builds cleanly with electron-builder | OPEN | Manual check |
| 1.5 | Upgrade from prior version | Install new Setup.exe over running prior version | Replaces binary cleanly without losing `safeStorage` key | Exit `0`, saved Gemini key retained | PASS | Tested across 4 builds |
| 1.6 | First-run wizard | Fresh profile: permissions, language, Ollama/key, wake test | Guides user to first command | UI verified via code; full fresh-profile walk needed | OPEN | OWNER manual check |
| 1.7 | Offline / no internet | Disconnect internet, use local rules + Ollama | Local commands & Ollama still work | Verified via `local-only` router tests + live Ollama | PASS | `test/router.test.js` + `OLLAMA_CHECK.md` |
| 1.8 | No mic / revoked / muted | Unplug mic or mute in OS settings | Friendly message, no crash | Error paths present in `bar.js` / `jiwa.js` | OPEN | OWNER hardware check |

## 2. Voice and Language

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 2.1 | Wake phrase ("Hey MJ") | Say "Hey MJ" in quiet/music/2nd voice | High hit rate, low false triggers/hr | Physical room/noise test pending | OPEN | OWNER manual check |
| 2.2 | Gemini Live echo suppression | Play reply over laptop speakers | Does not interrupt itself / apology loop | Playback tail double-talk gate added (`b5ba2d7`); unit test passes; physical speaker test pending | PASS (unit) / OPEN (live) | `test/gemini.test.js` |
| 2.3 | 50 EN / HI / Hinglish commands | Router benchmark (`scripts/bench-router-compare.js`) | Fast routing (< 5 ms), accurate lane selection | Route overhead p50=`0 ms`, p95=`0.01 ms`; 150 phrases tested | PASS (routing) / OPEN (live mic) | `docs/reports/router-compare.json` |
| 2.4 | Interrupt / Cancel / Stop | Say "stop"/"ruko" or press `Esc` | Cancels immediately (< 300 ms) | Verified in `test/doom-safety-attacks.test.js` | PASS | Test #9 |
| 2.5 | Real-speech clip WER | Record 30 clips (quiet/noisy EN/HI/Hinglish) | Honest WER & accuracy report | Clips not yet recorded by owner | OPEN | OWNER task |

## 3. Actions and Safety

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 3.1 | Apps, tabs, scroll, shortcuts | `test/jiwa.test.js`, `test/windows-controls.test.js`, `test/aim.test.js` | Accurate action dispatch & UIA lookup | All tests pass | PASS | `164/164` targeted suite |
| 3.2 | Click text input field (`Message...`) | Click dark input field with only 1-px caret diff | Does not halt with "Did that work?" | Fixed in `b5ba2d7`; regression test passes | PASS | `test/control-guard.test.js` |
| 3.3 | `Carry on` resume | Click `Carry on` on floating bar | Does not re-pause immediately | Focus relinquished + DPI tolerance fixed (`b5ba2d7`) | PASS (code) / OPEN (live) | `app/main.js` |
| 3.4 | Fractional DPI (125% / 150%) | Pointer alignment & `putBack()` | No false "pointer moved off target" pause | Fixed in `79a29d3` & `b5ba2d7`; test passes | PASS | `test/input-guard.test.js` |
| 3.5 | Dangerous confirmations | Pay, delete, send, run, agree in ALL modes | Always asks; default = No | Verified in `test/doom-safety-attacks.test.js` | PASS | 9/9 attack tests pass |
| 3.6 | Password / prompt injection / shell | Hidden text, shell metachars, password field | Blocked outside model | Verified in `test/doom-safety-attacks.test.js` | PASS | 9/9 attack tests pass |
| 3.7 | Multi-monitor & 200% scaling | Run MJ on dual monitor at 200% | Accurate click bounds & overlay | Single 1080p laptop display available | OPEN | OWNER check |
| 3.8 | Admin window / lock screen / CAPTCHA | Focus elevated app / lock screen | Stops safely and explains why | Safety limits documented; live UAC check pending | OPEN | OWNER check |

## 4. Interface and Accessibility

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 4.1 | Chocolate truffle palette purity | Scan all 22 CSS/HTML files for non-truffle hexes | 0 stray blue/gray hexes | `Scanned 22 files. Stray hexes: []` | PASS | `e717901` |
| 4.2 | WCAG contrast thresholds | `node --test test/palette.test.js` | All token contrast checks pass | `3/3` palette tests pass | PASS | `branding/tokens.json` |
| 4.3 | Full Settings dashboard tab | Click sidebar **Settings** | Opens full tab (not floating popup) | Moved to `<section id="settings">`, `93/93` DOM IDs verified | PASS | `e717901` / `12bafe0` |
| 4.4 | Connections → Ollama UI | 4 states, 30s refresh, TTFT, pull/cancel, privacy | Works with fake & live Ollama | Mock HTTP server + live `qwen2.5vl:7b` (`8/8 PASS`) | PASS | `OLLAMA_CHECK.md` |
| 4.5 | Reduced motion support | Check `@media (prefers-reduced-motion: reduce)` | Disables decorative animations | Present in `app/jiwa.css` | PASS | Code verified |
| 4.6 | Old product names sweep | `node --test test/no-old-names.test.js` | No leaked DOOM DOOM / Hey Jiwa / GA4 ID | `PASS` | PASS | `test/no-old-names.test.js` |
| 4.7 | Light & Dark visual walk + Hindi font | Open every tab in Light & Dark, small & large window | Crisp typography, line wrapping | Needs human visual confirmation | OPEN | OWNER check |

## 5. Performance and Reliability

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 5.1 | Live Ollama warm TTFT | `node scripts/mj-models.js check` | Fast warm local response | `254.4 ms` TTFT (`qwen2.5vl:7b`), cold chat `10423 ms` | PASS | `OLLAMA_CHECK.md` |
| 5.2 | Startup time & idle RAM | Launch fresh `MJ.exe`, measure WS/RAM after 5s | Low idle footprint | Measured in Phase 2 (see `POLISH_PHASE_2_REPORT.md`) | PASS | Recorded |
| 5.3 | 8-hour idle soak test | Run MJ idle for 8 hours, record RAM/crashes | Stable RAM, 0 crashes, 0 false wakes | Cannot execute 8-hour run in single agent turn | OPEN | OWNER check |
| 5.4 | Sleep / wake & network switch | Suspend/resume laptop, toggle Wi-Fi | Recovers cleanly | Needs physical laptop test | OPEN | OWNER check |

## 6. Code Health and Platforms

| # | Scenario | Steps | Expected | Actual | Status | Notes |
|---|---|---|---|---|---|---|
| 6.1 | JS syntax check | `node --check` on all `app/` & `scripts/` JS | 0 syntax errors | `179 / 179` files OK, `0` errors | PASS | Phase 2 |
| 6.2 | Dependency audit | `npm audit --json` | 0 high/critical vulnerabilities | `0 total` (`info/low/mod/high/crit` all `0`) | PASS | Phase 2 |
| 6.3 | Bundle size report | Measure `app/`, `assets/`, `Setup.exe` | Clean compact package | `app/=1.39 MB`, `assets/=2.08 MB`, `Setup.exe=122.32 MB` | PASS | Phase 2 |
| 6.4 | macOS build & runtime | Test on real Mac | Full parity | No Mac available | UNTESTED | Experimental |
| 6.5 | Linux build & runtime | Test on real Linux desktop | Full parity | No Linux desktop available | UNTESTED | Experimental |
