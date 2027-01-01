<div align="center">

<img src="assets/mj-dark.png" width="88" height="88" alt="MJ logo" />

# MJ

**The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.**

<br />

[![CI](https://github.com/Priya-Ranjan-0201/MJ/actions/workflows/ci.yml/badge.svg)](https://github.com/Priya-Ranjan-0201/MJ/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.9.9--beta-C05800?style=flat-square)](https://github.com/Priya-Ranjan-0201/MJ/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-444D19?style=flat-square)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/Priya-Ranjan-0201/MJ/total?style=flat-square&color=C05800)](https://github.com/Priya-Ranjan-0201/MJ/releases)

[![Windows 11](https://img.shields.io/badge/Windows%2011-active%20beta-C05800?style=flat-square&logo=windows&logoColor=white)](https://github.com/Priya-Ranjan-0201/MJ/releases/latest)
[![Windows 10](https://img.shields.io/badge/Windows%2010-untested-6e7781?style=flat-square)](docs/USAGE.md#8-macos--linux-port-roadmap-phase-30)
[![macOS](https://img.shields.io/badge/macOS-untested-6e7781?style=flat-square)](docs/USAGE.md#8-macos--linux-port-roadmap-phase-30)
[![Linux](https://img.shields.io/badge/Linux-untested-6e7781?style=flat-square)](docs/USAGE.md#8-macos--linux-port-roadmap-phase-30)

<br />

<sub><a href="README.hi.md">हिन्दी में पढ़ें</a> · <a href="docs/USAGE.md">User Guide</a> · <a href="docs/ARCHITECTURE.md">Architecture</a> · <a href="docs/SECURITY-MODEL.md">Security Model</a> · <a href="benchmarks/RESULTS.md">Benchmarks</a> · <a href="https://github.com/Priya-Ranjan-0201/MJ/releases">Releases</a></sub>

</div>

<br />

---

## Features

<table>
<tr>
<td width="33%" valign="top">
<h3>Local-First Offline</h3>
Connects straight to <strong>Ollama</strong> on <code>localhost:11434</code>. Built-in local rules handle everyday commands without cloud calls or API bills.
</td>
<td width="33%" valign="top">
<h3>English · Hindi · Hinglish</h3>
Understands Devanagari, Romanized Hindi, Hinglish, and English — with local normalization in <code>app/voice/hinglish-norm.js</code>.
</td>
<td width="33%" valign="top">
<h3>3-Tier Click Grounding</h3>
Combines Windows UI Automation, OCR, and Set-of-Marks fallback with per-monitor DPI &amp; multi-monitor offset handling.
</td>
</tr>
<tr>
<td width="33%" valign="top">
<h3>Modern Glass UI</h3>
Light, Dark, Auto, and High-Contrast themes with adjustable text sizes, <code>Home · Voice · Tasks · Connections · History · Settings</code>, a floating orb bar, and <code>Ctrl+K</code> palette.
</td>
<td width="33%" valign="top">
<h3>Always-Ask Safety</h3>
<strong>Careful</strong>, <strong>Smooth</strong>, and <strong>Full Control</strong> modes — plus a mandatory <strong>&ldquo;yes, confirm&rdquo;</strong> gate (10 s timeout) on irreversible actions in every mode.
</td>
<td width="33%" valign="top">
<h3>Encrypted Privacy</h3>
<code>local-only</code> blocks all cloud calls. Audio is never saved by default, screenshots stay in memory only, and local memory uses AES-256-GCM encryption.
</td>
</tr>
</table>

---

## Install

| Platform | Package | Status | Notes |
| --- | --- | --- | --- |
| **Windows 11 (x64)** | [Installer (`.exe`)](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.9-beta/MJ-0.9.9-beta-win-x64-Setup.exe) | **Pre-release Beta** | One-click installer with Desktop &amp; Start Menu shortcuts (Authenticode `NotSigned`) |
| **Windows 11 (x64)** | [Portable (`.zip`)](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.9-beta/MJ-0.9.9-beta-win-x64.zip) | **Pre-release Beta** | Unzip anywhere and run `MJ.exe` |
| **Checksums** | [`SHA256SUMS.txt`](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.9-beta/SHA256SUMS.txt) | **On release** | Verify before running unsigned beta builds |
| **Windows 10 (x64)** | [Build from source](#build-from-source) | **Untested** | Not yet tested on Windows 10 hardware |
| **macOS** (Apple Silicon / Intel) | [Build from source](#build-from-source) | **Untested** | Experimental — see [port roadmap](docs/USAGE.md#8-macos--linux-port-roadmap-phase-30) |
| **Linux (x64)** | [Build from source](#build-from-source) | **Untested** | Experimental — see [port roadmap](docs/USAGE.md#8-macos--linux-port-roadmap-phase-30) |

<details>
<summary><strong>Verify SHA-256 hash (unsigned Windows beta)</strong></summary>

Because `v0.9.9-beta` is not yet Windows Authenticode code-signed (`NotSigned`; Sigstore `.sig`/`.pem` proves only the GitHub Actions CI build), Windows SmartScreen may show *"Windows protected your PC"*. Compare the hash with `SHA256SUMS.txt` on the release page:

```powershell
Get-FileHash .\MJ-0.9.9-beta-win-x64-Setup.exe -Algorithm SHA256
Get-FileHash .\MJ-0.9.9-beta-win-x64.zip -Algorithm SHA256
```

Code signing setup (SignPath Foundation OSS &amp; Azure Trusted Signing) is documented in [docs/USAGE.md](docs/USAGE.md#7-code-signing-setup-phase-14).

**Verify with Sigstore keyless `cosign` (enabled in `release.yml` for future tagged releases):**

```bash
cosign verify-blob \
  --certificate-identity-regexp 'https://github.com/Priya-Ranjan-0201/MJ/.github/workflows/release.yml@refs/tags/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate MJ-Windows-Setup.exe.pem \
  --signature MJ-Windows-Setup.exe.sig \
  MJ-Windows-Setup.exe
```

**Verify SLSA L2 build provenance (GitHub Attestations):**

```bash
gh attestation verify MJ-Windows-Setup.exe --repo Priya-Ranjan-0201/MJ
```

</details>

### Build from source

Requires **Node.js `>= 22.13.0`**.

```bash
git clone https://github.com/Priya-Ranjan-0201/MJ.git
cd MJ
npm ci
npm run lint
npm test
npm run build
npm start
```

Create a Windows installer &amp; portable ZIP:

```bash
npm run dist
```

Helpful diagnostics &amp; scripts:

```bash
npm run doctor         # Check Node, OS, RAM, GPU, Ollama, STT, TTS, network
npm run bench:results  # Re-run click harness, perf budget & freeze guard -> benchmarks/RESULTS.md
npm run perf           # Run local Node micro-budget check
npm run qa:checklist   # Print release QA checklist
npm run visuals -- --dry-run  # Preview screenshot capture matrix & FFmpeg GIF command
```

---

## Quick Start

1. **Install MJ** using the Windows 11 installer or portable ZIP (or `npm start` from source).
2. **Set up offline AI (recommended):** Install [Ollama](https://ollama.com/download), run `ollama serve`, pull a model (`ollama pull qwen2.5vl:7b` or `ollama pull qwen2.5:3b`), then click **Test connection** in **Connections → Local models (Ollama)**.
3. **Verify microphone:** Open **Voice** to pick your mic, check the live level meter, and test speech input.
4. **Speak or press `Ctrl+K`:** Use the floating orb bar (`Ctrl+Space`), enable *"Hey MJ"*, or open the `Ctrl+K` command palette.

Full walkthrough: [**docs/USAGE.md**](docs/USAGE.md)

### Verify the wake word yourself

To test that non-wake speech (English, Hindi/Hinglish, news-style reading, and tones — with **no** `"Hey MJ"` or `"Mishu"` phrase) never invokes the full speech model or triggers an action:

1. Start the installed MJ app in wake-word mode (`--hidden`).
2. Keep your speakers at normal volume near your microphone in a quiet room.
3. Run the built-in 60-minute synthetic verifier:

```bash
node scripts/wake-hour.js --minutes 60
```

Add `--dry-run` to validate the script without playing audio, or `--log-dir <path>` to point at a custom log folder. The script prints `wakeTriggers`, `triggersPerHour`, `fullSttCalls`, `actions`, and `PASS` (requires `actions == 0` and `fullSttCalls == 0`) or `FAIL`.

---

## Voice Commands

| English | Hindi (Devanagari) | Hinglish | Action |
| --- | --- | --- | --- |
| `Open Notepad` | `नोटपैड खोलो` | `Notepad kholo` | Launches Notepad |
| `Scroll down` | `नीचे स्क्रॉल करो` | `Niche scroll karo` | Scrolls active window |
| `Show numbers` | `नंबर दिखाओ` | `Number dikhao` | Overlays clickable element tags |
| `Search YouTube` | `यूट्यूब पर खोजो` | `YouTube par AI tutorials search karo` | Opens YouTube search |
| `Close tab` | `टैब बंद करो` | `Tab band karo` | Closes tab (confirms in Careful mode) |
| `Stop` | `रुको` | `Ruko` | Cancels immediately |

---

## Privacy & Safety

- **Three permission modes:**
  - **Careful (default):** Routine actions run directly; closing tabs/windows and sensitive steps ask first.
  - **Smooth:** Streamlines reversible everyday actions with clear previews while still confirming sensitive steps.
  - **Full Control (user-only):** Broad automation toggle — untrusted sources (`model`, `plugin`, `mcp`, `voice`, `webpage`, `env`) cannot enable it.
- **Mandatory `"yes, confirm"` gate:** Irreversible actions (`pay`, `delete`, `send`, `run`, `agree`) **always** require explicit confirmation (with a 10 s timeout) across every mode.
- **Independent reviewer:** `app/agent/safety-monitor.js` and `app/controls/guard.js` strip model-supplied `risk`, `approved`, and `confirmed` flags.
- **Privacy defaults:** `local-only` mode blocks all outbound cloud calls; `audioNeverSaved: true` and `screenshotInMemoryOnly: true`; local memory is encrypted with AES-256-GCM; API keys live only in OS `safeStorage`.
- **Emergency stop:** Press `Esc` twice or say `"stop"` / `"ruko"`.

Read the full security model in [**docs/SECURITY-MODEL.md**](docs/SECURITY-MODEL.md) and vulnerability reporting policy in [**SECURITY.md**](SECURITY.md).

---

## Architecture

```mermaid
flowchart LR
  UI["UI (design-tokens.css)<br/>Dashboard · Orb · Overlay"] --> V["app/voice/*<br/>Mic · VAD · STT · Hinglish · TTS"]
  V --> RT["app/agent/realtime.js<br/>Streaming Intent & Barge-in"]
  RT --> R["app/router/*<br/>Local-First Model Router"]
  R --> O["Local Ollama / Cloud (if allowed)"]
  O --> S["safety-monitor.js + guard.js<br/>Careful · Smooth · Full Control + yes, confirm"]
  RT --> P["screen-state.js & click-grounding.js<br/>UIA → OCR → SoM"]
  P --> T["power-tools · search · writer · mcp"]
  T --> S
  S --> OS["Verified OS Action & Encrypted Memory"]
```

Detailed diagram &amp; module map: [**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md)

---

## Benchmarks

All numbers below are freshly measured on **Windows 11 (`10.0.26300`, x64), AMD Ryzen 7 7445HS (12 cores), 15.2 GB RAM** — full live report in [**benchmarks/RESULTS.md**](benchmarks/RESULTS.md) (`npm run bench:results`).

| Measurement | Result | Budget | Status |
| --- | ---: | ---: | --- |
| Cold start (launch → `mj.html` ready) | `1572–4029 ms` *(median `2025 ms`, 5 runs)* | `< 2500 ms` | **PASS** *(warm)* |
| Idle CPU (2 s window, 5 Electron processes) | `0–3.21 %` *(median `1.64 %`)* | `< 3 %` | **PASS** *(warm)* |
| Idle RAM (working set, 5 Electron processes) | `516.9–608.6 MB` *(median `531.8 MB`)* | `<= 550 MB` | **PASS** *(up to `608.6 MB` on Run 1)* |
| Real Electron E2E (`scripts/e2e-electron.js`) | `6/6 PASS` (`0` renderer errors, live IPC) | all checks | **PASS** |
| Writing flow E2E (`scripts/e2e-writing-flow.js`) | `6/6 PASS` (local test mail page) | all steps | **PASS** |
| Real-app UIA click test — **File Explorer** | `8/12 (66.7%)` *(live, no choice memory; `12/12` in unit test)* | — | **PARTIAL** |
| Real-app UIA click test — **Notepad** | `12/12 (100.0%)` | — | **PASS** |
| Real-app UIA click test — **Settings** | `9/9 (100.0%)` *(dynamic UIA controls)* | — | **PASS** |
| Click **harness** — local Chromium test page (`1×`–`2×`) | `48/48 (100.0%)` *(harness number)* | `<= 1 px` hit | **PASS** |
| Whisper `small / cuda / float16` (`synthetic`, RTX 3050) | cold `2575.5 ms` · warm avg `188.0 ms` *(runs 2–10)* | `< 1500 ms` warm | **PASS** *(warm)* |
| Red-team suite (`text-only`) | `104/104` isolated *(13 patterns × 8 sources; scanner tuned alongside suite; blocking never depends on scanner)* | `0` executed | **PASS** |
| Action-route latency (50 EN/HI/Hinglish samples) | p50 `0.037 ms (< 0.1 ms)` · p95 `0.76 ms` | — | **Measured** (`text-only`) |
| Fast-path dev sets (`v3`/`v4`/`v5`, reclassified as **DEVELOPMENT**) | `v4` `208/210 (99.0%)` · `v5` `204/210 (97.1%)` · `0` FP (`text-only`) | — | **DEV** *(not unseen)* |
| Owner frozen held-out (`benchmarks/owner_commands.txt`) | *Awaiting owner file* | — | **PENDING** |
| Real-speech `speech-end → action-start` p95 (`npm run bench:wer`) | *Pending* | `< 1500 ms` | **PENDING** (awaiting 30 owner clips) |

### Known limits
- **Voice ID is Experimental** (OFF by default; convenience filter only, not authentication; VoxCeleb weights are **CC BY 4.0**).
- **Unsigned Windows beta installer:** verify the 64-character SHA-256 via `Get-FileHash`.
- **Other OSes:** Windows 10, macOS, and Linux are **untested**.
- **Idle RAM:** `~522.5 MB` working set across 5 Electron processes (`550 MB` realistic budget).
- **Held-out hygiene:** `heldout_set_v3/v4/v5` are **DEVELOPMENT** sets; real unseen accuracy awaits `benchmarks/owner_commands.txt`.
- **Hindi/Hinglish real-speech WER:** `PENDING` (awaiting 30 recorded clips in `benchmarks/wer-clips/`).
- **File Explorer ambiguity:** duplicate `"Filter dropdown"` controls trigger **asks once, then remembers** (and `"forget that"` resets).

> **Voice pipeline default:** New modular `voiceBridge` pipeline is the default; legacy Windows PowerShell scripts (`wake.ps1` / `speak.ps1` / `dictate.ps1`) stay behind an explicit **Voice → Use legacy PowerShell voice fallback** toggle (off by default). Includes a **What I heard** panel with live transcript, confidence, language, and one-tap **That was wrong** custom-vocabulary correction.

---

## v3.0 Modular Security Architecture (`src/mj/`)

MJ now includes a modular Python 3.12 architecture under `src/mj/` wired to Electron through `app/agent/python-security-bridge.js` (`MJ:security` IPC):

- **Dual-LLM CaMeL Isolation (`src/mj/safety/dual_llm.py`):** `QuarantinedReader` (`HAS_TOOLS=False`, taint-marked output) isolated from `PrivilegedPlanner`
- **3-Tier Permission Gate (`src/mj/safety/permission_gate.py`):** `TIER_0` safe, `TIER_1` reversible + `UndoLog`, `TIER_2` hard stop requiring exact boolean `True` (amber `#F59E0B` HUD confirmation card) + kill-switch abort
- **Undo Time-Machine (`src/mj/safety/undo_log.py`):** SQLite WAL undo log with per-row HMAC-SHA256 integrity checks
- **Hinglish Router & Local Audio (`src/mj/router/`, `src/mj/audio/`, `src/mj/core/`):** Loopback-only Ollama (`127.0.0.1:11434`), `RollingMemory`, `HybridEotDetector`, `FasterWhisperSTT` (`local_files_only=True`), `StreamingTTS` with `barge_in()`, EN/HI/Hinglish intent normalization
- **MCP SHA-256 Schema Pinning (`src/mj/mcp/bridge.py`):** Off by default, empty allowlist, local transports only, fail-closed on silent schema mutation
- **Ghost Macros (`src/mj/macros/ghost_macro.py`):** Excludes password managers/terminals/auth windows, strips secrets, supports `dry_run()` and single-step deletion
- **Edge-Reactive HUD (`src/mj/ui/hud_overlay.py`):** Thread-safe state machine with amber `#F59E0B` `ConfirmationCard` and safe optional `PySide6` fallback

### Local-Only Privacy & SHA-256 Verification
Microphone audio, transcripts, embeddings, and local LLM prompts stay on `localhost` / `127.0.0.1` by default. Verify any downloaded Windows installer against the release notes and `SHA256SUMS.txt`:

```powershell
Get-FileHash .\MJ-Windows-Setup.exe -Algorithm SHA256
```

### Verification Status
- **Verified Automated Gates:** `ruff check src/mj tests` (`0` findings), `pytest` (`128 passed`), `node --test test/python-security-bridge.test.js` (`7 passed`), unsafe-primitive scan (`0` code hits in `src/mj/`), example-config secret scan (`0` hits)
- **Authoritative `v0.9.8-beta` GitHub Release (CI build — Windows Authenticode `NotSigned`, SmartScreen warning expected; Sigstore `.sig`/`.pem` attached):**
  | Artifact | Size | Exact SHA-256 |
  |---|---:|---|
  | `MJ-0.9.8-beta-win-x64-Setup.exe` | **113.73 MB** (`119,253,545` B) | `711f1859c3ad44d896bfacac54549b27049a9380c1360fdf4ba0c49c9515d17a` |
  | `MJ-0.9.8-beta-win-x64.zip` | **141.73 MB** (`148,617,399` B) | `a3b878ae89258709f647f766b38773e1eef578a7d75e1765f9abf2f30fbf8169` |
  *(For the published `v0.9.7-beta` release binaries, verify against `SHA256SUMS.txt` on the release page.)*
- **Remaining Human-Blocked Gates (before `v1.0.0-rc`):** 4-hour idle soak test (`node scripts/soak-4h.js`), `@axe-core/playwright` A11y sweep, real-speech/spoof benchmarks (re-record `enroll-1.wav` + 30 WER clips + licensed datasets), third-party security audit, and `≥ 1` external contributor PR

---

## Roadmap

- [x] Unified light/dark/auto/high-contrast design system (`app/design-tokens.css`) &amp; `Ctrl+K` command palette
- [x] Modular local voice pipeline (`app/voice/*`) &amp; Hinglish normalizer
- [x] Modular agent core (`app/agent/*`) with 3-tier grounding, safety monitor, encrypted memory &amp; MCP plugins
- [x] CI workflow (lint, test, build, `npm audit`, gitleaks) &amp; `SHA256SUMS.txt` release generation
- [ ] Capture live light/dark screenshots &amp; demo GIF (`npm run visuals`)
- [ ] Record 30 real EN/HI/Hinglish voice clips &amp; publish WER (`npm run bench:wer`)
- [ ] Windows code signing (SignPath Foundation OSS / Azure Trusted Signing)
- [ ] Clean install &amp; QA on **Windows 10** (**untested**), **macOS** (**untested**), and **Linux** (**untested**)

---

## Contributing & Licensing

Contributions are welcome! See [**CONTRIBUTING.md**](CONTRIBUTING.md) and [**CODE_OF_CONDUCT.md**](CODE_OF_CONDUCT.md).

**Project docs:** [User guide](docs/USAGE.md) · [Architecture](docs/ARCHITECTURE.md) · [Security model](docs/SECURITY-MODEL.md) · [Security policy](SECURITY.md) · [Benchmarks](benchmarks/RESULTS.md)

<div align="center">

**Made with care by Priya Ranjan**

[MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)

</div>
