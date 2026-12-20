<div align="center">

<img src="assets/mj-dark.png" width="88" height="88" alt="MJ Voice Agent logo (Chocolate truffle mark)" />

# MJ

**The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.**

An open-source, local-first desktop voice &amp; screen assistant for **Windows 11**, powered by local **Ollama** and protected by an always-ask safety gate.

<br />

[![Download Windows Installer](https://img.shields.io/badge/Download-Windows%2011%20Installer%20(.exe)-C05800?style=for-the-badge&logo=windows&logoColor=FDFBD4)](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64-Setup.exe)
[![Download Portable ZIP](https://img.shields.io/badge/Download-Windows%20Portable%20(.zip)-713600?style=for-the-badge&logo=windows&logoColor=FDFBD4)](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64.zip)
[![macOS Releases](https://img.shields.io/badge/macOS-Build%20from%20source-38240D?style=for-the-badge&logo=apple&logoColor=FDFBD4)](#build-from-source)
[![Linux Releases](https://img.shields.io/badge/Linux-Build%20from%20source-38240D?style=for-the-badge&logo=linux&logoColor=FDFBD4)](#build-from-source)
[![License: MIT](https://img.shields.io/badge/License-MIT-713600?style=for-the-badge)](LICENSE)

[![Release v0.9.0-beta](https://img.shields.io/badge/Release-v0.9.0--beta-C05800?style=flat-square)](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/tag/v0.9.0-beta)
[![Security Model](https://img.shields.io/badge/Safety%20Gate-Always--Ask%20Floor-713600?style=flat-square)](docs/SECURITY-MODEL.md)
[![Hindi README](https://img.shields.io/badge/Hindi-README-FDFBD4?style=flat-square&labelColor=38240D)](README.hi.md)

<br />

<img src="build/brand/hero.png" width="100%" alt="MJ Voice Agent — Speak. MJ handles it. Local-first Ollama support, Smart Local + Cloud routing, Safety Gate ON" />

<sub>v0.9.0-beta · <a href="docs/USAGE.md">User Guide</a> · <a href="docs/ARCHITECTURE.md">Architecture</a> · <a href="docs/SECURITY-MODEL.md">Security Model</a> · <a href="README.hi.md">Hindi README</a> · <a href="https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases">All Releases</a></sub>

</div>

<br />

---

## Download

| Platform | Download | Status | Size | Notes |
| --- | --- | --- | ---: | --- |
| **Windows 11** (64-bit) | [**MJ-0.9.0-beta-win-x64-Setup.exe**](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64-Setup.exe) | **Beta (Windows 11)** | — | One-click installer · adds Desktop &amp; Start Menu shortcuts |
| **Windows 11** (Portable) | [**MJ-0.9.0-beta-win-x64.zip**](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64.zip) | **Beta (Windows 11)** | — | Unzip anywhere &amp; run `MJ.exe` (no install) |
| **Checksums** | [**SHA256SUMS.txt**](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/SHA256SUMS.txt) | **On release** | — | Verify download integrity before running |
| **Windows 10** (64-bit) | [Build from source](#build-from-source) | **Untested** | — | Not yet tested on Windows 10 hardware |
| **macOS** (Apple Silicon / Intel) | [Build from source](#build-from-source) | **Untested** (experimental) | — | Not yet built or tested on macOS hardware |
| **Linux** (x64) | [Build from source](#build-from-source) | **Untested** (experimental) | — | Not yet built or tested on Linux hardware |

<details>
<summary><strong>SHA-256 verification &amp; SmartScreen note (unsigned Windows build)</strong></summary>

<br />

The Windows installer is currently unsigned, so SmartScreen may show *"Windows protected your PC"*. Verify the hash against `SHA256SUMS.txt` on the release page before clicking **More info → Run anyway**:

```powershell
Get-FileHash .\MJ-0.9.0-beta-win-x64-Setup.exe -Algorithm SHA256
Get-FileHash .\MJ-0.9.0-beta-win-x64.zip -Algorithm SHA256
```

</details>

---

## Why MJ

<table>
<tr>
<td width="33%" valign="top">
<h3>Local-First Ollama</h3>
Connects straight to <code>localhost:11434</code>. Shows live model status, Vision/Text &amp; Loaded badges, 30s auto-refresh, TTFT connection test, and click-to-download models with cancel.
</td>
<td width="33%" valign="top">
<h3>English · Hindi · Hinglish</h3>
Speak naturally — <em>"Notepad kholo"</em>, <em>"नोटपैड खोलो"</em>, or <em>"Open Notepad"</em>. Local rules handle everyday commands immediately without cloud calls.
</td>
<td width="33%" valign="top">
<h3>Always-Ask Safety</h3>
Half Permission (default) asks before closing tabs &amp; sensitive steps. Even in Full Permission, <strong>pay, delete, send, run, and agree always ask</strong>.
</td>
</tr>
</table>

### Highlights in v0.9.0-beta

- **Full Settings tab** inside the main dashboard (`General & Startup`, `Safety & Approvals`, `Language & Controls`, `Access & Permissions`, `Updates & About`).
- **Chocolate truffle design** unified across all views (`#713600`, `#C05800`, `#FDFBD4`, `#38240D`) with WCAG-verified contrast ([tokens.json](build/brand/tokens.json)) and `prefers-reduced-motion` support.
- **Strict privacy modes** (`local-only`, `ask-before-cloud`, `cloud-allowed`) — `local-only` makes **0 outbound cloud calls** ([router.test.js](test/router.test.js)).
- **Stability &amp; live voice improvements:** clean focus release on `Carry on`, fractional DPI handling, and Gemini Live speaker echo gating (`450 ms` tail, `1800` RMS double-talk barge-in).

---

## Get started in 4 steps

| Step | What to do |
| :---: | --- |
| **1** | Download &amp; run [**MJ-0.9.0-beta-win-x64-Setup.exe**](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64-Setup.exe) (or unzip the [portable build](https://github.com/Priya-Ranjan-0201/mj-voice-agent/releases/latest/download/MJ-0.9.0-beta-win-x64.zip)). |
| **2** | **Offline (recommended):** Install [Ollama](https://ollama.com/download), run `ollama serve`, pull a model (`ollama pull qwen2.5vl:7b` or `ollama pull qwen2.5:3b`), then press **Test connection** in **Connections → Local models (Ollama)**.<br />**Cloud (optional):** Click **Add API key** for Gemini, OpenAI, OpenRouter, or custom servers (stored in OS `safeStorage`). |
| **3** | Open **Settings → Access &amp; Permissions** to confirm Microphone access. |
| **4** | Enable *"Hey MJ"* in **Voice**, type on **Home**, or press **`Ctrl + Space`** for the floating bar. |

Full guide: [**docs/USAGE.md**](docs/USAGE.md)

---

## Things to say

| English | Hindi | Hinglish | Action |
| --- | --- | --- | --- |
| `Open Notepad` | `नोटपैड खोलो` | `Notepad kholo` | Launches Notepad |
| `Scroll down` | `नीचे स्क्रॉल करो` | `Niche scroll karo` | Scrolls active window |
| `Show numbers` | `नंबर दिखाओ` | `Number dikhao` | Overlays clickable number tags |
| `Search YouTube` | `यूट्यूब पर खोजो` | `YouTube par AI tutorials search karo` | Opens YouTube search |
| `Close tab` | `टैब बंद करो` | `Tab band karo` | Closes tab (asks in Half Permission) |
| `Stop` | `रुको` | `Ruko` | Cancels immediately |

---

## Models &amp; privacy

| Option | Runs where | Privacy mode | Best for |
| --- | --- | --- | --- |
| Built-in rules | On device | Always local | Apps, scroll, tabs, stop |
| Ollama (`qwen2.5:1.5b` / `3b` / `7b`) | On device | `local-only` safe | Free offline EN/HI/Hinglish chat |
| Ollama Vision (`qwen2.5vl:3b` / `7b`, `gemma3:4b`) | On device | `local-only` safe | Offline screen reading &amp; control |
| Gemini Live / OpenAI / Codex / OpenRouter | Cloud (your key) | `ask-before-cloud` / `cloud-allowed` | Real-time voice &amp; multi-step tasks |

- **Emergency stop:** press `Esc` twice (or `Esc` in dashboard) or say `"stop"` / `"ruko"`.
- **Outside the model:** [guard.js](app/controls/guard.js) strips model-supplied `risk`, `approved`, and `confirmed` flags.
- **Analytics:** hard-off by default (`MJ_GA4_ID` unset).
- **Docs:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [SECURITY-MODEL.md](docs/SECURITY-MODEL.md) · [USAGE.md](docs/USAGE.md) · [SECURITY.md](SECURITY.md)

---

<details>
<summary><strong>Troubleshooting &amp; FAQ</strong></summary>

<br />

- **Ollama shows "Not running":** Start Ollama or run `ollama serve`, then click **Refresh**.
- **Ollama shows "No models":** Click **Download** under **Recommended models**, or run `ollama pull qwen2.5:3b`.
- **Model feels slow:** Pick a smaller model (`qwen2.5:3b` on CPU; `qwen2.5vl:7b` on 6 GB+ GPU).
- **Microphone not heard:** Check **Voice → Test microphone** and Windows **Settings → Privacy &amp; security → Microphone**.
- **SmartScreen warning:** Expected on unsigned builds — verify the SHA-256 hash before running.

</details>

<details>
<summary><strong>Build from source</strong></summary>

<br />

```bash
git clone https://github.com/Priya-Ranjan-0201/mj-voice-agent.git
cd mj-voice-agent
npm ci
npm run lint
npm test
npm start
```

Windows installer:
```bash
npm run dist
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for adding commands, language packs, or models.

</details>

---

## Roadmap

- [x] Full Chocolate truffle UI across all views
- [x] Dedicated **Settings** tab inside the main dashboard
- [x] End-to-end local Ollama UI &amp; smart model router
- [x] Gemini Live echo gate &amp; text-field click-resume fix
- [x] Beta `v0.9.0-beta` positioning, clean repo layout, and 100% passing test suite
- [ ] Capture fresh MJ light/dark screenshots &amp; demo GIF
- [ ] Record real EN/HI/Hinglish voice clips &amp; publish WER
- [ ] Test clean install on Windows 10, macOS, and Linux
- [ ] Windows code signing certificate

---

<div align="center">

**Built with ❤️ by Priya Ranjan**

MIT License · [LICENSE](LICENSE) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

</div>
