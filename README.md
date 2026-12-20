<div align="center">

<img src="assets/mj-dark.png" width="88" height="88" alt="MJ Voice Agent logo (Chocolate truffle mark)" />

# MJ

**Speak. MJ handles it.**

An open-source, local-first **Skydive alternative with Windows 11 support** â€” voice &amp; screen control for **English, Hindi, and Hinglish**.<br />
Runs free and offline with **Ollama**, protected by an always-ask safety gate.

<br />

[![Download Windows Installer](https://img.shields.io/badge/Download-Windows%2011%20Installer%20(.exe)-C05800?style=for-the-badge&logo=windows&logoColor=FDFBD4)](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64-Setup.exe)
[![Download Portable ZIP](https://img.shields.io/badge/Download-Windows%20Portable%20(.zip)-713600?style=for-the-badge&logo=windows&logoColor=FDFBD4)](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64.zip)
[![macOS Releases](https://img.shields.io/badge/macOS-Build%20from%20source-38240D?style=for-the-badge&logo=apple&logoColor=FDFBD4)](#build-from-source)
[![Linux Releases](https://img.shields.io/badge/Linux-Build%20from%20source-38240D?style=for-the-badge&logo=linux&logoColor=FDFBD4)](#build-from-source)
[![License: MIT](https://img.shields.io/badge/License-MIT-713600?style=for-the-badge)](LICENSE)

[![Release v2.0.0](https://img.shields.io/badge/Release-v2.0.0-C05800?style=flat-square)](https://github.com/Priya-Ranjan-0201/MJ/releases/tag/v2.0.0)
[![Ollama live check](https://img.shields.io/badge/Ollama%20Live%20Check-8%2F8%20PASS-713600?style=flat-square)](docs/reports/OLLAMA_CHECK.md)
[![Tests](https://img.shields.io/badge/Tests-896%2F909%20pass-C05800?style=flat-square)](docs/QA_MATRIX.md)
[![Security Audit](https://img.shields.io/badge/npm%20audit-0%20vulns-713600?style=flat-square)](docs/reports/POLISH_PHASE_2_REPORT.md)
[![Hindi README](https://img.shields.io/badge/Hindi-README-FDFBD4?style=flat-square&labelColor=38240D)](README.hi.md)

<br />

<img src="media/hero.png" width="100%" alt="MJ Voice Agent â€” Speak. MJ handles it. Dual Chocolate truffle logos, local-first Ollama 254 ms warm TTFT, 8/8 live check pass, 0 cloud calls in local mode" />

<sub>v2.0.0 Â· Chocolate truffle Edition Â· <a href="GUIDE.md">User Guide</a> Â· <a href="README.hi.md">Hindi README</a> Â· <a href="docs/reports/OLLAMA_CHECK.md">Live Check</a> Â· <a href="https://github.com/Priya-Ranjan-0201/MJ/releases">All Releases</a></sub>

</div>

<br />

---

## Download

| Platform | Download | Status | Size | Notes |
| --- | --- | --- | ---: | --- |
| **Windows 11** (64-bit) | [**MJ-2.0.0-win-x64-Setup.exe**](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64-Setup.exe) | **Tested** ([QA](docs/QA_MATRIX.md)) | 122.33 MB | One-click installer Â· adds Desktop & Start Menu shortcuts |
| **Windows 11** (Portable) | [**MJ-2.0.0-win-x64.zip**](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64.zip) | **Ready** | 153.54 MB | Unzip anywhere & run `MJ.exe` (no install) |
| **Checksums** | [**SHA256SUMS.txt**](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/SHA256SUMS.txt) | **Verified** | 184 B | Verify download integrity before running |
| **Windows 10** (64-bit) | [Build from source](#build-from-source) | Untested | â€” | Not yet tested on Windows 10 hardware |
| **macOS** (Apple Silicon / Intel) | [Build from source](#build-from-source) Â· [Releases](https://github.com/Priya-Ranjan-0201/MJ/releases) | Experimental (**untested**) | â€” | Pending macOS build & real Mac test ([PLATFORMS.md](docs/PLATFORMS.md)) |
| **Linux** (x64) | [Build from source](#build-from-source) Â· [Releases](https://github.com/Priya-Ranjan-0201/MJ/releases) | Experimental (**untested**) | â€” | Pending Linux build & desktop test ([PLATFORMS.md](docs/PLATFORMS.md)) |

<details>
<summary><strong>SHA-256 verification &amp; SmartScreen note (unsigned Windows build)</strong></summary>

<br />

The Windows installer is currently unsigned, so SmartScreen may show *"Windows protected your PC"*. Verify the hash in PowerShell before clicking **More info â†’ Run anyway**:

```powershell
Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256
# Expected: 95191ab7e30f011a6f7e805ecd2748a83b307420b91d03c80632c7aa6944995a

Get-FileHash .\MJ-2.0.0-win-x64.zip -Algorithm SHA256
# Expected: e1f1f47fab0da9d847320e89b9d8283148d77523bd7cf73ebfef64e398d41129
```

</details>

---

## Why MJ

<table>
<tr>
<td width="33%" valign="top">
<h3>Local-First Ollama</h3>
Connects straight to <code>localhost:11434</code>. Shows 4 live states, Vision/Text &amp; Loaded badges, 30s auto-refresh, TTFT connection test, and click-to-download models with cancel.
</td>
<td width="33%" valign="top">
<h3>English Â· Hindi Â· Hinglish</h3>
Speak naturally â€” <em>"Notepad kholo"</em>, <em>"à¤¨à¥‹à¤Ÿà¤ªà¥ˆà¤¡ à¤–à¥‹à¤²à¥‹"</em>, or <em>"Open Notepad"</em>. Local rules route everyday commands in <strong>0.00â€“0.01 ms</strong> overhead.
</td>
<td width="33%" valign="top">
<h3>Always-Ask Safety</h3>
Half Permission (default) asks before closing tabs &amp; sensitive steps. Even in Full Permission, <strong>pay, delete, send, run, and agree always ask</strong>.
</td>
</tr>
</table>

### Highlights in v2.0.0

- **Full Settings tab** inside the main dashboard (`General & Startup`, `Safety & Approvals`, `Language & Controls`, `Access & Permissions`, `Updates & About`) â€” no more floating popup.
- **Chocolate truffle design** unified across all 22 CSS/HTML views (`#713600`, `#C05800`, `#FDFBD4`, `#38240D`) with WCAG-verified contrast ([tokens.json](branding/tokens.json)), smooth animations, and `prefers-reduced-motion` support.
- **Strict privacy modes** (`local-only`, `ask-before-cloud`, `cloud-allowed`) â€” `local-only` makes **0 outbound cloud calls** ([router.test.js](test/router.test.js)).
- **Stability & live voice fixes:** text-field clicks (`Message...`) never halt with *"Did that work?"*, `Carry on` releases focus cleanly, fractional DPI rounding won't false-pause, and Gemini Live gates mild speaker echo (`450 ms` tail, `1800` RMS double-talk barge-in).

---

## Get started in 4 steps

| Step | What to do |
| :---: | --- |
| **1** | Download &amp; run [**MJ-2.0.0-win-x64-Setup.exe**](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64-Setup.exe) (or unzip the [portable build](https://github.com/Priya-Ranjan-0201/MJ/releases/latest/download/MJ-2.0.0-win-x64.zip)). |
| **2** | **Offline (recommended):** Install [Ollama](https://ollama.com/download), run `ollama serve`, pull a model (`ollama pull qwen2.5vl:7b` or `ollama pull qwen2.5:3b`), then press **Test connection** in **Connections â†’ Local models (Ollama)**.<br />**Cloud (optional):** Click **Add API key** for Gemini, OpenAI, OpenRouter, or custom servers (stored in OS `safeStorage`). |
| **3** | Open **Settings â†’ Access &amp; Permissions** to confirm Microphone access. |
| **4** | Enable *"Hey MJ"* in **Voice**, type on **Home**, or press **`Ctrl + Space`** for the floating bar. |

Full guide: [**GUIDE.md**](GUIDE.md)

---

## Things to say

| English | Hindi | Hinglish | Action |
| --- | --- | --- | --- |
| `Open Notepad` | `à¤¨à¥‹à¤Ÿà¤ªà¥ˆà¤¡ à¤–à¥‹à¤²à¥‹` | `Notepad kholo` | Launches Notepad |
| `Scroll down` | `à¤¨à¥€à¤šà¥‡ à¤¸à¥à¤•à¥à¤°à¥‰à¤² à¤•à¤°à¥‹` | `Niche scroll karo` | Scrolls active window |
| `Show numbers` | `à¤¨à¤‚à¤¬à¤° à¤¦à¤¿à¤–à¤¾à¤“` | `Number dikhao` | Overlays clickable number tags |
| `Search YouTube` | `à¤¯à¥‚à¤Ÿà¥à¤¯à¥‚à¤¬ à¤ªà¤° à¤–à¥‹à¤œà¥‹` | `YouTube par AI tutorials search karo` | Opens YouTube search |
| `Close tab` | `à¤Ÿà¥ˆà¤¬ à¤¬à¤‚à¤¦ à¤•à¤°à¥‹` | `Tab band karo` | Closes tab (asks in Half Permission) |
| `Stop` | `à¤°à¥à¤•à¥‹` | `Ruko` | Cancels immediately |

---

## Speed, accuracy & verification

**Measured on:** HP Victus 15-fb3xxx Â· AMD Ryzen 7 7445HS Â· NVIDIA RTX 3050 6GB Â· 15.2 GB RAM Â· Windows 11 (`10.0.26300.0`) Â· `2026-12-20`.

| Metric | Result | Evidence |
| --- | --- | --- |
| Ollama `qwen2.5vl:7b` warm streaming TTFT | **`254.4 ms`** (`16` chunks, `2006.3 ms` total) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` cold chat load | `10,423 ms` (`"OK"`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` vision (`64Ã—64` caramel PNG) | `3,640.4 ms` (`"Orange."`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Smart router overhead (150 EN/HI/Hinglish cmds) | p50 **`0.00 ms`**, p95 **`0.01 ms`** | [router-compare.json](docs/reports/router-compare.json) |
| Cold app launch to main window | **`1,519 ms`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Idle RAM (5 Electron processes) | **`457.2 MB`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Automated tests (`npm test`) | **`896 pass / 909`** (`11` fail, `2` skipped)* | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Dependency audit (`npm audit`) | **`0` vulnerabilities** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Secret scan (`gitleaks v8.30.1`) | **`0` real secrets** (1 upstream test fixture) | [PUBLISH_REPORT.md](docs/reports/PUBLISH_REPORT.md) |

*\*9 fails are upstream baseline tests expecting absent doc files; 2 fails assert weak auto-send/auto-delete in hands-free mode, which MJ intentionally keeps blocked. Real-speech WER (30 clips) is marked **OPEN** in [QA_MATRIX.md](docs/QA_MATRIX.md).*

---

## Models & privacy

| Option | Runs where | Privacy mode | Best for |
| --- | --- | --- | --- |
| Built-in rules | On device | Always local | Apps, scroll, tabs, stop |
| Ollama (`qwen2.5:1.5b` / `3b` / `7b`) | On device | `local-only` safe | Free offline EN/HI/Hinglish chat |
| Ollama Vision (`qwen2.5vl:3b` / `7b`, `gemma3:4b`) | On device | `local-only` safe | Offline screen reading & control |
| Gemini Live / OpenAI / Codex / OpenRouter | Cloud (your key) | `ask-before-cloud` / `cloud-allowed` | Real-time voice & multi-step tasks |

- **Emergency stop:** press `Esc` twice (or `Esc` in dashboard) or say `"stop"` / `"ruko"`.
- **Outside the model:** [guard.js](app/controls/guard.js) strips model-supplied `risk`, `approved`, and `confirmed` flags.
- **Analytics:** hard-off by default (`MJ_GA4_ID` unset â€” [ANALYTICS.md](ANALYTICS.md)).
- **Architecture:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) Â· **Security:** [SECURITY.md](SECURITY.md)

---

<details>
<summary><strong>Troubleshooting &amp; FAQ</strong></summary>

<br />

- **Ollama shows "Not running":** Start Ollama or run `ollama serve`, then click **Refresh**.
- **Ollama shows "No models":** Click **Download** under **Recommended models**, or run `ollama pull qwen2.5:3b`.
- **Model feels slow:** Pick a smaller model (`qwen2.5:3b` on CPU; `qwen2.5vl:7b` on 6 GB+ GPU).
- **Microphone not heard:** Check **Voice â†’ Test microphone** and Windows **Settings â†’ Privacy &amp; security â†’ Microphone**.
- **SmartScreen warning:** Expected on unsigned builds â€” verify the SHA-256 hash above before running.

</details>

<details>
<summary><strong>Build from source</strong></summary>

<br />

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

See [CONTRIBUTING.md](CONTRIBUTING.md) for adding commands, language packs, or models.

</details>

---

## Roadmap

- [x] Full Chocolate truffle UI across all 22 CSS/HTML views
- [x] Dedicated **Settings** tab inside the main dashboard
- [x] End-to-end local Ollama UI + live 8/8 check (`254.4 ms` warm TTFT)
- [x] Gemini Live echo gate & text-field click-resume fix
- [x] Public `v2.0.0` Windows installer & portable ZIP downloads
- [ ] Capture fresh MJ light/dark screenshots & 15â€“20s demo GIF
- [ ] Record 30 real EN/HI/Hinglish voice clips & publish WER
- [ ] Test clean install on Windows 10, macOS, and Linux
- [ ] Windows code signing certificate

---

<div align="center">

**Built with â¤ï¸ by Priya Ranjan**

MIT License Â· [LICENSE](LICENSE) Â· [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) Â· [CLAIMS_CHECK.md](docs/CLAIMS_CHECK.md)

</div>
