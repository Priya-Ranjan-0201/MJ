<div align="center">

<img src="assets/icon-dark.png" width="88" alt="MJ dark logo (Pointer Hook)" />&nbsp;&nbsp;<img src="assets/icon-light.png" width="88" alt="MJ light logo (Geometric Wave)" />

# MJ

**Talk. It clicks. — Hindi, English & Hinglish Desktop Voice & Screen Agent with Smart Local-and-Cloud Model Routing.**

<img src="media/hero.png" width="960" alt="MJ Voice Agent — Chocolate truffle theme" />

<p>
  <a href="README.hi.md"><b>हिन्दी</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#smart-model-router">Model Router</a> ·
  <a href="#brand-palette">Brand</a> ·
  <a href="#safety">Safety</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="RELEASE_CHECKLIST.md">Release Checklist</a>
</p>

</div>

> **Credits:** **MJ Voice Agent** (`MJ`) is maintained by **Priya Ranjan**, built on [**Jiwa**](https://github.com/AryaBandhu/jiwa) by **Aryabandhu and Yashu Developer** (MIT, commit `8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`), which is itself based on **Opensky** by **Saad Kamal and contributors** (MIT). Ported safety & benchmark ideas from **DOOM DOOM 1.x** also credit [**Freefall**](https://github.com/walidboulanouar/freefall) (MIT). *Independent project — not affiliated with Midjourney, OpenAI, Google, or any other company.* See [`LICENSE`](LICENSE), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), and [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).

---

## Features
- **Hands-free voice & wake variants:** `"Hey MJ"`, `"Hey M J"`, `"Hey Emjay"`, `"Okay MJ"`, `"Open MJ"`. *(50-clip acoustic test **OPEN — OWNER**.)*
- **Full Electron desktop UX:** Light & dark **Chocolate truffle** themes, **`Ctrl + Space`** floating bar, **Smart mouse** click preview & return, **2–4 window layouts**, **8-step plans**, **voice follow-ups** (`"thoda aur"`, `"dono ko side by side laga do"`), **conversation memory** (optional 7-day encrypted), **Gmail compose/attach**.
- **Smart Local-and-Cloud Model Router (`app/router/`):** Auto-discovers installed Ollama models (`/api/tags`, `/api/ps`, `/api/show`), respects `local-only` / `ask-before-cloud` / `cloud-allowed`, enforces RAM headroom, circuit breaker, optional racing (off by default, blocked on sensitive tasks), and keeps routing overhead under `5 ms`. See [`docs/MODEL_ROUTING.md`](docs/MODEL_ROUTING.md).
- **Hardened Safety Gate (ON by default):** `reviewMode = "matters"`; `pay`, `delete`, `send`, `run`, `agree`, `close_window`, `close_tab` **always ask** even in hands-free mode; **Romanized Hinglish** risk words (`bhejo`, `khareedo`, `bhugtan`, `mitao`, `hata do`). See [`SECURITY.md`](SECURITY.md).

## Brand Palette — "Chocolate truffle"
| Truffle brown `#713600` | Burnt orange `#C05800` | Cream `#FDFBD4` | Dark cocoa `#38240D` |
| --- | --- | --- | --- |

Generated deterministically by `scripts/build-palette.js` (`15/15` WCAG pairs **PASS**; Cream on Dark cocoa **`13.97:1`**, Truffle brown on Cream **`8.94:1`**, derived `orangeTextLight` **`5.99:1`**, derived `orangeTextDark` **`6.23:1`**). Brand guide: [`branding/BRAND.md`](branding/BRAND.md) · Provenance: [`branding/PROVENANCE.md`](branding/PROVENANCE.md).

## Benchmarks
- **Router overhead:** `< 5 ms` (unit-verified in `test/router.test.js`).
- **Frozen `heldout_set_v2.json` (`210` unseen phrases):** Base local router **`7/177` (`4.0%`)**, `0/33` (`0.0%`) false match, `p50=0.09 ms`, `p95=1.435 ms` ([`jiwa_router_heldout_v2.json`](benchmarks/doom/jiwa_router_heldout_v2.json)).
- **Ollama live check:** `node scripts/mj-models.js check` (`D:\Ollama\ollama.exe` found; server stopped during build — live local benchmark **OPEN — OWNER**).

## Quick Start
```bash
npm ci
npm start                          # launch MJ
npm test                           # run test suite
node scripts/mj-models.js check    # inspect local Ollama models
```

## Platform Status (Honest)
See [`docs/PLATFORMS.md`](docs/PLATFORMS.md): **Windows 11** verified (source/tests); **Windows 10** & **macOS (`arm64`)** **untested**; **Linux** unsupported.
