# MJ Voice Agent (`MJ`) — Final Report (`docs/reports/MJ_FINAL_REPORT.md`)

**Date:** `2026-12-20`  
**Repo:** `C:\dev\doom-doom-2` (branch **`mj/brand-and-router`**, local only — **not pushed, tagged, or released**)

---

## Part 1 — Name Check & Rename to MJ
- **Name & Trademark Check:** Wrote [`docs/NAME_CHECK_MJ.md`](../NAME_CHECK_MJ.md) flagging **Midjourney (`"MJ"`)**, MemberJunction (`mj`), Michael Jackson, Marvel MJ, and two-letter ASR/SEO risk. Recommended formal name: **`MJ Voice Agent`** (package `mj-voice-agent`, short name **`MJ`**, backups: `MJ Desktop Assistant`, `VaaniDesk`, `BolClick`).
- **Rename applied across `72` files:** `package.json`, `app/wake.json` (`hey mj`, `hey m j`, `hey emjay`, `okay mj`, `open mj`), `app/analytics.js` (`MJ_GA4_ID`, hard-off), `app/updates.js` (`MJ-`), all HTML/JS/test strings, `.github/workflows/release.yml`, `README.md`.
- **Guard test:** [`test/no-old-names.test.js`](../../test/no-old-names.test.js) caught and fixed a leftover legacy desktop identifier in `package.json` `pack` script; now **PASSES**.

## Part 2 — Chocolate Truffle Brand & Nano Banana Candidates
- **Palette (`#713600`, `#C05800`, `#FDFBD4`, `#38240D`):** [`scripts/build-palette.js`](../../scripts/build-palette.js) generated `branding/tokens.json` and `app/mj-palette.css`. **`15 / 15` WCAG 2.1 contrast pairs PASS** (incl. derived `orangeTextLight` `#9A4904` **`5.99:1`** and `orangeTextDark` `#DA9C59` **`6.23:1`**). Forced-colors High Contrast mode and `:focus-visible` ring included.
- **Linked into all `10` HTML windows** (verified by [`test/palette.test.js`](../../test/palette.test.js)).
- **Nano Banana (`image-generator`) candidates:** Generated 4 distinct no-text Chocolate truffle symbol candidates saved under `branding/candidates/` + `contact-sheet.png` and logged in [`branding/PROVENANCE.md`](../../branding/PROVENANCE.md).
- **Vector master & asset exports:** Created `branding/source/mj-mark.svg` (+ mono light/dark) and [`scripts/build-brand.js`](../../scripts/build-brand.js), exporting `assets/icon.svg`, `assets/icon.png` (`1024×1024`), `assets/mj.png`, `assets/mj.ico` (`7` sizes `16..256`), `assets/tray.png`, `assets/tray@2x.png`, `assets/tray-mono-dark@2x.png`, `media/hero.png`, `branding/social-preview.png` (`1280×640`), and `branding/installer-sidebar.png` (`164×314`).

## Part 3 — Smart Local-and-Cloud Model Router (Ollama)
- Created [`app/router/ollama.js`](../../app/router/ollama.js) (native `/api/tags`, `/api/ps`, `/api/show`, `/api/chat` streaming, `keep_alive`, warm/unload, localhost-only guard), [`app/router/registry.js`](../../app/router/registry.js), [`app/router/router.js`](../../app/router/router.js) (5-lane scoring, privacy modes, RAM protection, circuit breaker, fallback chain, optional race w/ abort, structured JSON plan validation stripping `risk`/`approved`/`confirmed`), `config/router-policy.json`, `config/model-recommendations.json`, and `scripts/mj-models.js`.
- Documented in [`docs/MODEL_ROUTING.md`](../MODEL_ROUTING.md).
- Live check on this host: `D:\Ollama\ollama.exe` is **installed**, server **not running** at `http://localhost:11434` (`node scripts/mj-models.js check` reports cleanly).

## Open Owner Items
1. Choose formal product name (`MJ Voice Agent` vs backups in [`docs/NAME_CHECK_MJ.md`](../NAME_CHECK_MJ.md)).
2. Pick winner from `branding/candidates/contact-sheet.png` (and run reverse-image check before public launch).
3. Run 50-clip `"Hey MJ"` / `"Hey M J"` / `"Hey Emjay"` acoustic test + 2h ambient false-trigger test.
4. Start Ollama (`ollama serve`) and run `node scripts/mj-models.js check` + live benchmark on your installed local models.
5. Rebuild Windows installer (`npx electron-builder --win --x64 --publish never`) when ready to install the **MJ** Chocolate truffle binary.
6. Push/tag/release only when you approve (**nothing was pushed or published**).
