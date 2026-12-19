<p align="center">
  <img src="assets/mj-dark.png" alt="MJ Voice Agent logo (Chocolate truffle mark)" width="96" height="96" />
</p>

<h1 align="center">MJ Voice Agent</h1>

<p align="center">
  <strong>Speak in English, Hindi, or Hinglish. MJ runs your computer — local-first with Ollama, safe by design.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-C05800?style=flat-square" /></a>
  <img alt="Platform: Windows 11 tested" src="https://img.shields.io/badge/Windows%2011-tested-713600?style=flat-square" />
  <img alt="macOS and Linux: experimental / untested" src="https://img.shields.io/badge/macOS%20%2F%20Linux-untested-38240D?style=flat-square" />
  <a href="docs/QA_MATRIX.md"><img alt="Automated tests: 896 pass / 909" src="https://img.shields.io/badge/tests-896%2F909%20pass-C05800?style=flat-square" /></a>
  <a href="docs/reports/OLLAMA_CHECK.md"><img alt="Ollama live check: 8/8 PASS" src="https://img.shields.io/badge/Ollama%20check-8%2F8%20PASS-713600?style=flat-square" /></a>
  <a href="README.hi.md"><img alt="हिन्दी README" src="https://img.shields.io/badge/%E0%A4%B9%E0%A4%BF%E0%A4%A8%E0%A5%8D%E0%A4%A6%E0%A5%80-README-FDFBD4?style=flat-square&labelColor=38240D" /></a>
</p>

> **Credits:** MJ is built on [Jiwa](https://github.com/AryaBandhu/jiwa) by Aryabandhu and Yashu Developer (MIT), which is based on Opensky by Saad Kamal and contributors (MIT), and includes safety/routing concepts carried over from Freefall-inspired prior work. MJ adds the Chocolate truffle brand, end-to-end local Ollama UI & smart model router, full dashboard Settings tab, Hindi/Hinglish routing improvements, playback echo-suppression gate, and hardened always-ask safety defaults. Maintained by Priya Ranjan.

---

## Download

Only platforms tested on real hardware are listed for download. macOS and Linux builds are **untested / experimental** until verified on real devices ([PLATFORMS.md](docs/PLATFORMS.md)).

| File | Platform | Status | Size | SHA-256 |
|---|---|---|---:|---|
| `MJ-2.0.0-win-x64-Setup.exe` | Windows 11 (x64) | Tested ([QA_MATRIX.md](docs/QA_MATRIX.md)) | 122.33 MB | `d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3` |
| macOS DMG / ZIP | macOS | Experimental (**untested**) | — | — |
| Linux AppImage | Linux (x64) | Experimental (**untested**) | — | — |

> **Unsigned build note:** `MJ-2.0.0-win-x64-Setup.exe` is currently unsigned, so Windows SmartScreen may show *"Windows protected your PC"*. Verify the hash with PowerShell before running:
> ```powershell
> Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256
> ```

*(A short demo GIF and dark/light screenshots from the final release build are pending capture — see [QA_MATRIX.md](docs/QA_MATRIX.md).)*

---

## Why MJ

- **English, Hindi, and Hinglish built in** — speak naturally (`"Notepad kholo"`, `"नोटपैड खोलो"`, `"Open Notepad"`) with local shortcut routing and multilingual model support ([router-compare.json](docs/reports/router-compare.json)).
- **Free & offline with local Ollama** — connects to `http://localhost:11434`, detects installed/loaded models, shows vision vs text capabilities, downloads models only on your click, and blocks cloud calls in `local-only` mode ([OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md)).
- **Smart model routing** — instant local rules run in `0.00–0.01 ms` overhead; complex or visual tasks route to local Ollama or an allowed cloud model with automatic fallback and circuit breaking ([MODEL_ROUTING.md](docs/MODEL_ROUTING.md)).
- **Safety gate outside the model** — critical actions (`pay`, `delete`, `send`, `run`, `agree`) **always** ask for confirmation, even in Full Permission mode; models cannot lower risk levels or pre-approve steps ([QA_MATRIX.md](docs/QA_MATRIX.md)).
- **Chocolate truffle design** — cohesive 4-color palette (`#713600`, `#C05800`, `#FDFBD4`, `#38240D`) with WCAG-verified contrast checks ([tokens.json](branding/tokens.json)), full Settings tab, dark/light themes, and `prefers-reduced-motion` support.
- **Open source (MIT)** — full notices and third-party licenses in [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Getting Started (4 Steps)

1. **Install MJ** — download `MJ-2.0.0-win-x64-Setup.exe` (or build from source below) and run it.
2. **Connect a model (Ollama or Cloud):**
   - **Local & free (recommended):**
     1. Install [Ollama](https://ollama.com/download) and start it (`ollama serve`).
     2. Pull a model for your PC (e.g. `ollama pull qwen2.5vl:7b` for 16 GB RAM + GPU, or `ollama pull qwen2.5:3b` for lighter laptops).
     3. Open MJ → **Connections → Local models (Ollama)** → press **Test connection** (shows real time to first token).
   - **Optional cloud model:** Open **Connections → Add API key** and paste your Gemini, OpenAI, OpenRouter, or custom OpenAI-compatible key. Keys stay in the OS credential store (`safeStorage`).
3. **Allow permissions** — check **Settings → Access & Permissions** to verify microphone access on Windows.
4. **Say the wake phrase or type** — open **Voice** to enable *"Hey MJ"*, or type directly in the dashboard / floating bar (`Ctrl + Space`).

Full walkthrough: [GUIDE.md](GUIDE.md).

---

## Things to Say

| English | Hindi | Hinglish | What MJ does |
|---|---|---|---|
| `Open Notepad` | `नोटपैड खोलो` | `Notepad kholo` | Launches Notepad locally |
| `Scroll down` | `नीचे स्क्रॉल करो` | `Niche scroll karo` | Scrolls active window down |
| `Show numbers` | `नंबर दिखाओ` | `Number dikhao` | Overlays clickable number tags |
| `Search YouTube` | `यूट्यूब पर खोजो` | `YouTube par AI tutorials search karo` | Opens YouTube search |
| `Close tab` | `टैब बंद करो` | `Tab band karo` | Closes active tab (asks in Half Permission) |
| `Stop` | `रुको` | `Ruko` | Cancels active turn immediately |

---

## Models & Privacy Modes

| Option | Runs where | Privacy mode | Good for |
|---|---|---|---|
| Built-in rules | On device | Always local | Opening apps, scrolling, tabs, stop (`< 1 ms` routing) |
| Ollama (`qwen2.5:1.5b` / `3b` / `7b`) | On device | `local-only` safe | Free offline EN/HI/Hinglish chat & intent routing |
| Ollama Vision (`qwen2.5vl:3b` / `7b`, `gemma3:4b`) | On device | `local-only` safe | Reading screens & finding controls offline |
| Gemini Live / OpenAI / Codex / OpenRouter | Cloud (your key) | `ask-before-cloud` / `cloud-allowed` | Real-time voice & multi-step reasoning |

**Privacy modes (Connections → Local models):**
- **`local-only`** — strict offline; zero outbound cloud calls ([router.test.js](test/router.test.js)).
- **`ask-before-cloud`** *(default)* — asks before sending voice/screen context to a cloud provider.
- **`cloud-allowed`** — uses allowed cloud providers when faster or better.

---

## Speed and Accuracy (Measured)

**Test machine:** HP Victus 15-fb3xxx · AMD Ryzen 7 7445HS · NVIDIA GeForce RTX 3050 6GB · 15.2 GB RAM · Windows 11 (`10.0.26300.0`) · Date: `2026-12-20`.

| Metric | Measured Result | Source |
|---|---|---|
| Ollama `qwen2.5vl:7b` warm streaming TTFT | **`254.4 ms`** (`16` chunks, `2006.3 ms` total) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` cold chat load | `10,423 ms` (`"OK"`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Ollama `qwen2.5vl:7b` vision check (`64×64` `#C05800` PNG) | `3,640.4 ms` (`"Orange."`) | [OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md) |
| Smart router decision overhead (150 EN/HI/Hinglish cmds) | p50 **`0.00 ms`**, p95 **`0.01 ms`** | [router-compare.json](docs/reports/router-compare.json) |
| Cold app launch to main window ready | **`1,519 ms`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Idle total WorkingSet (5 Electron processes) | **`457.2 MB`** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Automated test suite (`npm test`) | **`896 pass / 909`** (`11` fail, `2` skipped)* | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |
| Dependency audit (`npm audit`) | **`0` vulnerabilities** | [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md) |

*\*9 fails are upstream Jiwa baseline tests expecting absent upstream doc files; 2 fails are upstream tests expecting weak auto-send/auto-delete in hands-free mode, which MJ intentionally keeps blocked.*
*Real spoken clip WER (30 clips in quiet/noisy EN/HI/Hinglish) is currently **OPEN** — pending owner recordings ([QA_MATRIX.md](docs/QA_MATRIX.md)).*

---

## Safety and Privacy

- **Two permission modes + always-ask floor:**
  - **Half Permission** *(default)*: asks before closing tabs/windows and sensitive actions.
  - **Full Permission (Hands-free)**: routine actions & closing tabs/windows run in 1 click, **but `pay`, `delete`, `send`, `run`, and `agree` ALWAYS ask**.
- **Emergency stop:** press `Esc` twice (or `Esc` in the dashboard) or say `"stop"` / `"ruko"`.
- **Outside the model:** the safety gate ([guard.js](app/controls/guard.js)) validates every step and strips any model-supplied `risk`, `approved`, or `confirmed` flags.
- **Local storage:** API keys live only in OS `safeStorage`. Activity history clears on exit. Conversation memory is optional, encrypted locally, and limited to 7 days.
- **Analytics:** optional and **off by default** (`ANALYTICS.md`).
- **Self-echo protection:** during Gemini Live playback (+ `450 ms` reverb tail), mild speaker echo is gated while loud direct speech breaks through for barge-in ([gemini.js](app/gemini.js)).

See [SECURITY.md](SECURITY.md) and [ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## How MJ Compares

*Independent open-source project — not affiliated with OpenAI, Google, Anthropic, or Apple.*

| Capability | MJ Voice Agent (2.0) | Cloud-only assistants |
|---|---|---|
| Local offline models (Ollama) | Yes — verified (`OLLAMA_CHECK.md`, checked 2026-12-20) | Varies (typically cloud-required) |
| Strict `local-only` privacy mode | Yes — tested (`test/router.test.js`, checked 2026-12-20) | No |
| English + Hindi + Hinglish commands | Yes (`router-compare.json`, checked 2026-12-20) | Varies |
| Always-ask safety gate outside model | Yes (`test/doom-safety-attacks.test.js`, checked 2026-12-20) | Provider-managed |
| License | MIT (`LICENSE`) | Proprietary |

---

## Troubleshooting & FAQ

- **Ollama shows "Not running":** Open the Ollama app or run `ollama serve`, then click **Refresh** in **Connections → Local models (Ollama)**.
- **Ollama shows "No models":** Expand **Recommended models** in **Connections**, click **Download**, or run `ollama pull qwen2.5:3b`.
- **Model is slow:** Use a smaller model (e.g. `qwen2.5:3b` on CPU or `qwen2.5vl:7b` with a 6 GB+ GPU). Keep it loaded (`keep_alive` stays active automatically).
- **Microphone not heard:** Open **Voice → Test microphone** and check Windows **Settings → Privacy & security → Microphone**.
- **Windows SmartScreen warning:** Expected on unsigned builds — verify the SHA-256 hash above before clicking *More info → Run anyway*.
- **Full FAQ:** [GUIDE.md](GUIDE.md).

---

## Roadmap

- [x] Full Chocolate truffle UI across all 22 CSS/HTML views (`e717901`)
- [x] Dedicated **Settings** tab inside the main dashboard (`e717901`)
- [x] End-to-end Ollama integration, 4 states, pull/cancel UI, live 8/8 check (`12bafe0`)
- [x] Gemini Live echo-suppression gate & text-field click-resume fix (`b5ba2d7`)
- [ ] Record 30 real EN/HI/Hinglish voice clips and publish honest WER
- [ ] Capture short demo GIF & light/dark screenshots from final release
- [ ] Windows 10 clean-install test & code signing certificate
- [ ] Real macOS & Linux hardware testing

---

## Build from Source

```bash
git clone <your-repo-url>
cd mj-voice-agent
npm ci
npm test
npm start
```

Windows installer:
```bash
npx electron-builder --win --x64 --publish never
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for adding commands, language packs, or models.

---

## Credits and License

MIT License — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- **MJ Voice Agent** is maintained by **Priya Ranjan**.
- Built on **[Jiwa](https://github.com/AryaBandhu/jiwa)** by **Aryabandhu and Yashu Developer** (MIT).
- Which is based on **Opensky** by **Saad Kamal and contributors** (MIT).
- Routing/safety ideas carry over MIT concepts from Freefall-inspired prior work. All copyright notices are preserved verbatim.
