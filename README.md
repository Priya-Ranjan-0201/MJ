<div align="center">

<img src="assets/icon.svg" width="96" alt="DOOM DOOM 2.0 logo" />

# DOOM DOOM 2.0

**Talk. It clicks. — Hindi, English & Hinglish Desktop Voice & Screen Agent.**

<img src="media/hero.png" width="960" alt="DOOM DOOM 2.0 preview" />

</div>

> **Credits:** **DOOM DOOM 2.0** is maintained by **Priya Ranjan**, built on [**Jiwa**](https://github.com/AryaBandhu/jiwa) by **Aryabandhu and Yashu Developer** (MIT, commit `8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`), which is itself based on **Opensky** by **Saad Kamal and contributors** (MIT). Any ported DOOM DOOM 1.x safety/benchmark logic also credits [**Freefall**](https://github.com/walidboulanouar/freefall) (MIT). See [`LICENSE`](LICENSE), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), and [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).

---

## What DOOM DOOM 2.0 Brings Together
- **Full Electron desktop UX (from Jiwa base):** Light/dark dashboard, **`Ctrl + Space`** floating bar (Mac `Control + Space`, untested), **Smart mouse** click preview & pointer return, **2–4 window layouts** (`side by side`, `swap sides`, `undo last layout`, `monitor 2`), **8-step ordered plans**, **voice follow-ups** (`"thoda aur"`, `"dono ko side by side laga do"`), **conversation memory** (optional 7-day OS-encrypted), **Gmail compose/attach**, **Gemini Live / OpenAI / OpenRouter / custom / local models**.
- **Detached from upstream accounts:** Upstream GA4 ID removed (analytics hard-off unless `DOOM_GA4_ID` is explicitly set), new `appId` (`com.priyaranjan.doomdoom`), new installer names (`DoomDoom-*`), new **DOOM DOOM** artwork (`assets/icon.png`, `assets/doom.ico`, `app/doom.svg`, `media/hero.png`), new GitHub publish target (`Priya-Ranjan-0201/Doom-Doom-2`, draft mode).
- **Coming in Session 3 (Phase 4–7):** DOOM DOOM 1.x **Safety Gate** (confirmations ON by default, hands-free warning banner + reset, Romanized Hinglish risk keywords, `14+` attack tests), frozen held-out benchmark head-to-head comparison, offline mode guide, and trademark check (`docs/NAME_CHECK.md`).

## Build & Test from Source
Requires **Node.js 22.13+** and **Git**:

```bash
npm ci
npm start        # launch DOOM DOOM 2.0 in Electron
npm test         # run test suite (see docs/reports/SESSION_1_REPORT.md for baseline)
```

## Platform Status (Honest)
- **Windows 11 (`x64`):** Test suite & Electron binary verified locally; **real microphone wake-word test & clean-install test pending (OWNER)**.
- **Windows 10 (`x64`):** **Untested**.
- **macOS (`arm64`):** **Untested** (no Mac build host available).
- **Linux:** **Not claimed / unsupported**.

## Security & Ownership
See [`SECURITY.md`](SECURITY.md) and [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).
