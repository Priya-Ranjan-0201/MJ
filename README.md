<div align="center">

<img src="assets/icon.svg" width="96" alt="DOOM DOOM 2.0 logo" />

# DOOM DOOM 2.0

**Talk. It clicks. — Hindi, English & Hinglish Desktop Voice & Screen Agent.**

<img src="media/hero.png" width="960" alt="DOOM DOOM 2.0 preview" />

<p>
  <a href="README.hi.md"><b>हिन्दी</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#safety">Safety</a> ·
  <a href="#offline-mode">Offline Mode</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="RELEASE_CHECKLIST.md">Release Checklist</a>
</p>

</div>

> **Credits:** **DOOM DOOM 2.0** is maintained by **Priya Ranjan**, built on [**Jiwa**](https://github.com/AryaBandhu/jiwa) by **Aryabandhu and Yashu Developer** (MIT, commit `8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`), which is itself based on **Opensky** by **Saad Kamal and contributors** (MIT). Ported DOOM DOOM 1.x safety & benchmark work also credits [**Freefall**](https://github.com/walidboulanouar/freefall) (MIT). See [`LICENSE`](LICENSE), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), and [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).

---

## Features (Identical Electron UX to Jiwa Base — New Name, Logo & Safety)
- **Hands-free voice & wake phrase:** Say `"Hey DOOM DOOM"`, `"Okay DOOM DOOM"`, or `"Open DOOM DOOM"` (Windows `System.Speech` locally; audio stays local until woken).
- **Floating bar & Smart mouse:** **`Ctrl + Space`** (Mac `Control + Space`, untested), click preview ring, pointer returns where you left it.
- **Window layouts & workspaces:** 2–4 window grids, `"Chrome and Notepad side by side"`, `"swap sides"`, `"undo last layout"`, `"monitor 2"`.
- **Voice follow-ups & 8-step plans:** `"thoda aur"`, `"dono ko side by side laga do"`, `"wahi app kholo"`, `"pichla jawab"`, live progress & 2-min resume.
- **Conversation memory:** Session-only (30 min) or optional encrypted 7-day history via OS `safeStorage`.
- **Bring any model:** Gemini Live, OpenAI, OpenRouter, custom OpenAI-compatible gateway, or local Ollama/LM Studio/Whisper.
- **Detached from upstream accounts:** Upstream GA4 ID removed (hard-off unless `DOOM_GA4_ID` is set), new `appId` (`com.priyaranjan.doomdoom`), new installer prefix (`DoomDoom-*`), original DOOM DOOM icons/SVG/tray/hero.

## What's New Compared with Base Project
1. **Default-ON Safety Gate** (`app/controls/doom-safety.js`, `guard.js`, `cost.js`) — changes upstream default from `"never"` (hands-free) to **`"matters"`**.
2. **Always-confirm high-impact actions** — `pay`, `delete`, `send`, `run`, `agree`, `close_window`, `close_tab` **still ask** even in hands-free mode.
3. **Romanized Hinglish risk keywords** (`bhejo`, `khareedo`, `bhugtan`, `mitao`, `hata do`, `install karo`).
4. **Frozen held-out routing benchmark** (`scripts/bench-routing.js`, `scripts/check-heldout-freeze.js`).
5. **Hardware-tier recommender & 7-stage latency timer** (`app/hw-tier.js`, `app/stage-timer.js`).

---

## Benchmarks (Measured — Frozen `heldout_set_v2.json`, 210 Unseen Phrases)

*Measured locally on Windows 11 (`x64`). Never tuned against the held-out set (`node scripts/check-heldout-freeze.js`).*

| Router | Positive Recall (`177` pos) | False-Match Rate (`33` neg) | Route `p50 / p95` | Raw Data |
| --- | ---: | ---: | ---: | --- |
| **DOOM DOOM 2.0 (Jiwa base local router)** | **`7/177` (`4.0%`)** *(escalates 96% to AI)* | **`0/33` (`0.0%`)** | **`0.09 / 1.435 ms`** | [`jiwa_router_heldout_v2.json`](benchmarks/doom/jiwa_router_heldout_v2.json) |
| **DOOM DOOM 1.x layered router** *(comparison)* | **`139/177` (`78.5%`)** | **`0/33` (`0.0%`)** | **`0.119 / 0.754 ms`** | DOOM DOOM 1.x `heldout_result_v2.json` |

*Real spoken 30-clip EN/HI/Hinglish benchmark remains **OPEN (OWNER recordings pending)**.*

---

## Safety
- **Confirmations default ON (`reviewMode = "matters"`):** Asking before send, delete, pay, install, and security changes is deliberate and keeps you safe.
- **Hands-free mode:** Optional user-only toggle; **even when on**, `send`/`delete`/`pay`/`run`/`agree`/`close_window`/`close_tab` still ask.
- **Voice-only protection:** Payments and security changes require a physical click or key press.
- **Emergency stop:** Press **`Esc`** or say **`"DOOM DOOM stop"`** / **`"ruko"`** *(note: `Esc` cannot fire over elevated Admin windows on Windows)*.
- **Test proof (`docs/results.json`):** `72/72` safety/guard/approval tests pass (`test/doom-safety-attacks.test.js` + existing suites). See [`SECURITY.md`](SECURITY.md).

---

## Offline Mode
- Common commands and wake-word recognition run locally.
- For full offline AI, pair with `whisper.cpp` (`ggml-base-q5_1.bin`, MIT) and a local Ollama/LM Studio vision model. See `app/hw-tier.js` for RAM/CPU recommendations and [`docs/PROVIDER_TERMS.md`](docs/PROVIDER_TERMS.md).
- Cloud models (`Gemini Live`, `OpenAI`, `OpenRouter`, etc.) use **your own API key** and may incur usage fees.

---

## Build from Source
Requires **Node.js 22.13+** and **Git**:

```bash
npm ci
npm start                             # launch DOOM DOOM 2.0
npm test                              # run test suite
npx electron-builder --win --x64 --publish never   # build Windows Setup.exe + portable ZIP
```

## Platform Status (Honest)
See [`docs/PLATFORMS.md`](docs/PLATFORMS.md): **Windows 11** verified (source/tests; clean installer & real mic test pending **OWNER**); **Windows 10** & **macOS (`arm64`)** **untested**; **Linux** not claimed.

## Docs & Governance
[`LICENSE`](LICENSE) · [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) · [`SECURITY.md`](SECURITY.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) · [`CHANGELOG.md`](CHANGELOG.md) · [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md) · [`docs/NAME_CHECK.md`](docs/NAME_CHECK.md) · [`docs/PROVIDER_TERMS.md`](docs/PROVIDER_TERMS.md) · [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md)
