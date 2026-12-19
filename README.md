<div align="center">

<img src="assets/mj-dark.png" width="96" height="96" alt="MJ Voice Agent logo (Chocolate truffle mark)" />

# MJ

**Speak. MJ handles it.**

Run your desktop in **Hindi, English, or Hinglish** — local-first with **Ollama**, safe by design, and built with the Chocolate truffle interface.

[![Download for Windows](https://img.shields.io/badge/Download-Windows%2011%20(x64)-C05800?style=for-the-badge&logo=windows&logoColor=FDFBD4)](https://github.com/Priya-Ranjan-0201/MJ/releases)
[![macOS & Linux](https://img.shields.io/badge/macOS%20%26%20Linux-Experimental%20(Untested)-38240D?style=for-the-badge)](docs/PLATFORMS.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-713600?style=for-the-badge)](LICENSE)

<br />

<img src="media/hero.png" width="960" alt="MJ Voice Agent — Hindi, English, Hinglish desktop voice and screen agent in Chocolate truffle palette with dual MJ logos" />

<sub>MJ Voice Agent v2.0.0 · Chocolate truffle Edition · <a href="README.hi.md">हिन्दी README</a> · <a href="GUIDE.md">User Guide</a> · <a href="docs/reports/OLLAMA_CHECK.md">Ollama Check (8/8 PASS)</a></sub>

</div>

> **Credits:** MJ is built on [Jiwa](https://github.com/AryaBandhu/jiwa) by Aryabandhu and Yashu Developer (MIT), which is based on Opensky by Saad Kamal and contributors (MIT), and carries over safety/routing concepts inspired by Freefall (MIT). All original notices are preserved in [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Maintained by Priya Ranjan.

---

## Download

| Platform | File | Status | Size |
| --- | --- | --- | ---: |
| **Windows 11** (64-bit) | `MJ-2.0.0-win-x64-Setup.exe` | **Tested** ([QA_MATRIX.md](docs/QA_MATRIX.md)) | 122.33 MB |
| **Windows 10** (64-bit) | — | Untested | — |
| **macOS** | — | Experimental (**untested**) | — |
| **Linux** (x64) | — | Experimental (**untested**) | — |

Releases and checksums are on the [Releases page](https://github.com/Priya-Ranjan-0201/MJ/releases).

- **SHA-256 (`MJ-2.0.0-win-x64-Setup.exe`):** `d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3`
- **First launch (unsigned build):** Windows SmartScreen may show *"Windows protected your PC"*. Verify the hash first:
  ```powershell
  Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256
  ```

---

### What's new in v2.0.0

- **End-to-end local Ollama UI** in **Connections → Local models (Ollama)**: detects 4 live states (`not_installed`, `installed_not_running`, `running_no_models`, `running_with_models`), lists installed models with Vision/Text & Loaded badges, auto-refreshes every 30 s, tests connection with live TTFT, and offers click-to-download recommended models with progress & cancel ([OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md)).
- **Dedicated Settings tab** inside the main dashboard matching Home, Voice, Connections, and Activity — no more floating popup when clicking **Settings** in the sidebar.
- **Chocolate truffle design system** unified across all 22 CSS/HTML views (`#713600`, `#C05800`, `#FDFBD4`, `#38240D`) with WCAG-verified contrast ([tokens.json](branding/tokens.json)), smooth tab/card animations, and `prefers-reduced-motion` support.
- **Stability & live voice fixes:** text-field clicks (like dark `Message...` boxes) no longer halt with *"Did that work?"*, `Carry on` releases bar focus cleanly, fractional DPI rounding won't false-pause, and Gemini Live gates mild playback echo (`450 ms` tail, `1800` RMS double-talk barge-in).

---

## What MJ can do

- **Hands-free voice** — wake with *"Hey MJ"*, type in the dashboard, or press `Ctrl + Space` for the floating bar.
- **English, Hindi & Hinglish** — say `"Notepad kholo"`, `"नोटपैड खोलो"`, or `"Open Notepad"`. Instant rules route common phrases in `0.00–0.01 ms` ([router-compare.json](docs/reports/router-compare.json)).
- **Local & offline with Ollama** — keep everything on your PC with `local-only` privacy mode (`0` outbound cloud calls, verified in [router.test.js](test/router.test.js)).
- **Smart model routing** — picks between instant rules, local Ollama models, and optional cloud providers with automatic fallback and circuit breaking ([MODEL_ROUTING.md](docs/MODEL_ROUTING.md)).
- **Sees your screen safely** — reads accessibility controls first, previews clicks with a Chocolate truffle ripple, and stops safely if the target moves.
- **Always-ask safety floor** — **Half Permission** (default) asks before closing tabs/windows and sensitive actions; even in **Full Permission**, `pay`, `delete`, `send`, `run`, and `agree` **always** ask for confirmation.

---

## Getting started in 4 steps

1. **Install MJ** from the [Releases page](https://github.com/Priya-Ranjan-0201/MJ/releases) (or build from source below).
2. **Connect a model:**
   - **Free & offline (Ollama):** Install [Ollama](https://ollama.com/download), start it (`ollama serve`), pull a model (e.g. `ollama pull qwen2.5vl:7b` or `ollama pull qwen2.5:3b`), then open **Connections → Local models (Ollama)** and click **Test connection**.
   - **Optional cloud key:** Open **Connections → Add API key** and paste your Gemini, OpenAI, OpenRouter, or custom OpenAI-compatible key. Keys live in OS `safeStorage`, never in code or logs.
3. **Check permissions** under **Settings → Access & Permissions** (Windows Microphone).
4. **Talk or type** — open **Voice** to turn on *"Hey MJ"*, or type right on **Home**.

Full guide: [GUIDE.md](GUIDE.md).

---

## Things to say

| English | Hindi | Hinglish | Action |
| --- | --- | --- | --- |
| `Open Notepad` | `नोटपैड खोलो` | `Notepad kholo` | Opens Notepad |
| `Scroll down` | `नीचे स्क्रॉल करो` | `Niche scroll karo` | Scrolls active window |
| `Show numbers` | `नंबर दिखाओ` | `Number dikhao` | Shows clickable number tags |
| `Search YouTube` | `यूट्यूब पर खोजो` | `YouTube par AI tutorials search karo` | Opens YouTube search |
| `Close tab` | `टैब बंद करो` | `Tab band karo` | Closes active tab (asks in Half Permission) |
| `Stop` | `रुको` | `Ruko` | Stops immediately |

---

## Models & privacy modes

| Option | Runs where | Privacy mode | Best for |
| --- | --- | --- | --- |
| Built-in rules | On device | Always local | Apps, scroll, tabs, stop |
| Ollama (`qwen2.5:1.5b` / `3b` / `7b`) | On device | `local-only` safe | Offline EN/HI/Hinglish chat & routing |
| Ollama Vision (`qwen2.5vl:3b` / `7b`, `gemma3:4b`) | On device | `local-only` safe | Offline screen reading & control |
| Gemini Live / OpenAI / Codex / OpenRouter | Cloud (your key) | `ask-before-cloud` / `cloud-allowed` | Real-time voice & complex tasks |

Switch anytime in **Connections → Local models (Ollama)**:
- **`local-only`** — zero outbound cloud calls.
- **`ask-before-cloud`** *(default)* — asks before sending voice or screens to any cloud provider.
- **`cloud-allowed`** — uses allowed cloud models when faster or stronger.

---

## Speed, accuracy & tests (measured)

**Machine:** HP Victus 15-fb3xxx · AMD Ryzen 7 7445HS · NVIDIA RTX 3050 6GB · 15.2 GB RAM · Windows 11 (`10.0.26300.0`) · Date: `2026-12-20`.

| Metric | Measured Result | Source |
| --- | --- | --- |
| Ollama `qwen2.5vl:7b` warm streaming TTFT | **`254.4 ms`** (`16` chunks, `2006.3 ms` total) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` cold chat load | `10,423 ms` (`"OK"`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` vision (`64×64` `#C05800` PNG) | `3,640.4 ms` (`"Orange."`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Router decision overhead (150 EN/HI/Hinglish cmds) | p50 **`0.00 ms`**, p95 **`0.01 ms`** | [router-compare.json](docs/reports/router-compare.json) |
| Cold app startup to main window | **`1,519 ms`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Idle RAM (5 Electron processes) | **`457.2 MB`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Automated tests (`npm test`) | **`896 pass / 909`** (`11` fail, `2` skipped)* | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Dependency audit (`npm audit`) | **`0` vulnerabilities** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |

*\*9 fails are upstream Jiwa baseline tests expecting absent upstream doc files; 2 fails are upstream tests expecting weak auto-send/auto-delete in hands-free mode, which MJ keeps blocked. Real-speech WER (30 EN/HI/Hinglish clips) is **OPEN** in [QA_MATRIX.md](docs/QA_MATRIX.md).*

---

## Privacy & safety

- **Safety gate outside the model:** [guard.js](app/controls/guard.js) strips model-supplied `risk`, `approved`, and `confirmed` flags.
- **Emergency stop:** press `Esc` twice (or `Esc` in the dashboard) or say `"stop"` / `"ruko"`.
- **Secrets stay local:** API keys are stored only in OS `safeStorage`; activity clears on exit; 7-day memory is optional and encrypted.
- **Analytics:** optional and **off by default** (`MJ_GA4_ID` unset — see [ANALYTICS.md](ANALYTICS.md)).
- **Security policy:** [SECURITY.md](SECURITY.md) · **Architecture:** [ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## How MJ compares

*Independent open-source project — not affiliated with OpenAI, Google, Anthropic, or Apple.*

| Feature | MJ v2.0.0 | Cloud-only assistants |
| --- | --- | --- |
| Local offline Ollama UI & routing | Yes ([OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md), 2026-12-20) | Usually cloud-only |
| Strict `local-only` privacy mode | Yes ([router.test.js](test/router.test.js), 2026-12-20) | No |
| English + Hindi + Hinglish | Yes ([router-compare.json](docs/reports/router-compare.json), 2026-12-20) | Varies |
| Always-ask floor outside model | Yes ([doom-safety-attacks.test.js](test/doom-safety-attacks.test.js), 2026-12-20) | Provider-managed |
| License | MIT ([LICENSE](LICENSE)) | Proprietary |

---

## Troubleshooting & FAQ

- **Ollama says "Not running":** Open Ollama or run `ollama serve`, then press **Refresh**.
- **Ollama says "No models":** Click **Download** under **Recommended models**, or run `ollama pull qwen2.5:3b`.
- **Model feels slow:** Pick a smaller model (`qwen2.5:3b` on CPU; `qwen2.5vl:7b` on 6 GB+ GPU). `keep_alive` keeps it warm.
- **Mic not heard:** Check **Voice → Test microphone** and Windows **Settings → Privacy & security → Microphone**.
- **SmartScreen warning:** Normal for unsigned builds — confirm the SHA-256 hash above before running.

---

## Roadmap

- [x] Full Chocolate truffle UI across all 22 CSS/HTML views
- [x] Dedicated **Settings** tab inside the main dashboard
- [x] Local Ollama UI, 4 states, pull/cancel, and live 8/8 check
- [x] Gemini Live echo gate & text-field click-resume fix
- [ ] Record fresh MJ light/dark screenshots & 15–20s demo GIF
- [ ] Record 30 real EN/HI/Hinglish voice clips & publish WER
- [ ] Test clean install on Windows 10, macOS, and Linux
- [ ] Code signing certificate for Windows installer

---

## Build from source

```bash
git clone https://github.com/Priya-Ranjan-0201/MJ.git
cd MJ
npm ci
npm test
npm start
```

Windows installer:
```bash
npx electron-builder --win --x64 --publish never
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add commands, language packs, or models.

---

## Credits & License

MIT License — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- **MJ Voice Agent** — maintained by **Priya Ranjan**.
- Built on **[Jiwa](https://github.com/AryaBandhu/jiwa)** by **Aryabandhu and Yashu Developer** (MIT).
- Based on **Opensky** by **Saad Kamal and contributors** (MIT).
- Safety/routing concepts carried over from Freefall-inspired prior work (MIT).
