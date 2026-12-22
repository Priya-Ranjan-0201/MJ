# MJ Voice Agent — User Guide

Welcome to **MJ** — *The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.*

> **Platform status:** Built and tested on **Windows 11 (x64)**. **Windows 10, macOS, and Linux are currently untested.**

---

## 1. Install & Verify (Windows 11)

1. Download `MJ-0.9.0-beta-win-x64-Setup.exe`.
2. Verify its SHA-256 checksum in PowerShell (compare with `SHA256SUMS.txt` from the release page):
   ```powershell
   Get-FileHash .\MJ-0.9.0-beta-win-x64-Setup.exe -Algorithm SHA256
   ```
3. Run the installer. Because the beta build is unsigned, click **More info → Run anyway** if Windows SmartScreen appears.

---

## 2. Connect Local Ollama (Free & Offline)

1. Install [Ollama](https://ollama.com/download).
2. Start Ollama (open the app or run `ollama serve`).
3. Pull a model suited to your PC:
   - **Low (8 GB RAM):** `ollama pull qwen2.5:1.5b`
   - **Medium (12 GB+ RAM):** `ollama pull qwen2.5:3b` or `ollama pull qwen2.5vl:3b` (vision)
   - **High (16 GB RAM + 6 GB+ GPU):** `ollama pull qwen2.5vl:7b` (vision) or `ollama pull qwen2.5:7b`
4. Open MJ → **Connections → Local models (Ollama)**:
   - Confirm the status badge shows your downloaded model(s).
   - Click **Test connection** to measure live time to first token (TTFT).
   - Recommended models appear below with download progress bars and a **Cancel** button.

CLI check:
```powershell
node scripts/mj-models.js check
```
MJ uses official Ollama endpoints: `GET /api/tags`, `GET /api/ps`, `POST /api/show`, and `POST /api/chat` (`keep_alive: "15m"`). Remote Ollama hosts are blocked unless explicitly enabled.

---

## 3. Smart Model Routing & Privacy Modes

MJ routes requests in a 5-lane order (`app/router/router.js`):
1. **Instant lane (no model):** Direct local commands.
2. **Small local model (Ollama):** Intent/slot filling, short replies, translation.
3. **Local vision model (Ollama):** Only when screen context is needed.
4. **Larger local model (Ollama):** Multi-step planning when memory headroom allows (`1.25×` model size, or `1.4×` on battery).
5. **Cloud model (Gemini Live, OpenAI, OpenRouter, etc.):** Only when allowed by privacy mode and limits.

Scoring weights (`config/router-policy.json`):
`latency (0.40) + accuracy (0.35) + privacy (0.15) + cost (0.10) + warmBonus (0.08 if loaded)`.
Models failing `3` times enter a `60 s` circuit-breaker cooldown.

Privacy modes in **Connections → Local models (Ollama)**:
- **`local-only`:** Strict offline. Zero outbound cloud calls.
- **`ask-before-cloud` *(default)*:** Asks before sending voice or screenshots to any cloud provider.
- **`cloud-allowed`:** Uses allowed cloud providers when faster or more capable.

---

## 4. Permission Modes & Safety

Switch in **Settings → Safety & Approvals**:
- **Careful (default):** Routine actions run directly; closing tabs/windows and sensitive actions ask first.
- **Smooth:** Streamlines reversible everyday actions with clear step previews while still confirming sensitive steps.
- **Full Control (user-only toggle):** Broad automation access — untrusted sources (`model`, `plugin`, `mcp`, `voice`, `webpage`, `env`) cannot enable it.
- **Mandatory `"yes, confirm"` gate:** Irreversible actions (`pay`, `delete`, `send`, `run`, and `agree`) **always** require explicit confirmation (with a 10 s timeout) in every mode.
- **Emergency stop:** Say `"stop"` / `"ruko"` or press `Esc` twice.

See [`docs/SECURITY-MODEL.md`](SECURITY-MODEL.md) for full details.

---

## 5. Dashboard Sections

- **Home:** Composer, live waveform, bilingual quick-action chips, wake toggle, and task progress.
- **Voice:** Microphone device picker, live level meter, no-speech diagnostic callout, and Hands-free toggle.
- **Tasks:** Act / Guide / Ask selector, step-by-step plan with animated checkmarks, dry-run preview, and quick routines.
- **Connections:** Active AI provider, API key setup, Ollama 4-state status, privacy mode, and cloud configuration.
- **History:** Searchable action log, filters, JSON export, stats/cost transparency, and retention controls.
- **Settings:** Inline settings for Permission modes (`Careful` / `Smooth` / `Full Control`), Appearance (Light / Dark / Auto / High Contrast), text size, speed mode, mouse speed, EN/HI language, memory view/erase, Health check (`npm run doctor`), Updates, and About (`v0.9.0-beta`).
- **Command Palette (`Ctrl+K`):** Instant search across actions, views, and themes with full keyboard navigation.

---

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| Ollama shows **Not running** | Start the Ollama app or run `ollama serve`, then click **Refresh**. |
| Ollama shows **No models** | Click **Download** on a recommended model or run `ollama pull qwen2.5:3b`. |
| Non-local Ollama URL blocked | Use `http://localhost:11434` unless you explicitly allow remote hosts. |
| Mic not picking up voice | Run **Voice → Test microphone** and verify Windows Microphone permission. |
| Speaker echo interrupts Gemini Live | Use headphones if loud speakers break past the `1800` RMS double-talk gate. |
| Stuck after clicking **Carry on** | Press `Esc`, then re-issue the command. |

---

## 7. Code Signing Setup (Phase 14)

Current `v0.9.0-beta` Windows builds are **unsigned** and must be verified against `SHA256SUMS.txt` on each GitHub Release. `.github/workflows/release.yml` already wires optional signing placeholders (`CSC_LINK`, `CSC_KEY_PASSWORD`) so signing turns on automatically once secrets are added.

### Option A — SignPath Foundation (Free for Open-Source)
1. Apply at SignPath Foundation with your public GitHub repository, MIT license, and reproducible release workflow (`.github/workflows/release.yml`).
2. After approval, configure a SignPath signing policy requiring maintainer review and signed commits/tags.
3. Add the SignPath GitHub Actions step (or certificate export if applicable) and store credentials solely in **GitHub Repository Secrets** (`SIGNPATH_API_TOKEN`, or `CSC_LINK` + `CSC_KEY_PASSWORD` for PFX-based flows).

### Option B — Azure Trusted Signing
1. Create an **Azure Trusted Signing** account and validate your developer/organization identity.
2. Create a **Public Trust** certificate profile in Azure.
3. Store service principal credentials in GitHub Secrets (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, plus endpoint/account/profile names) and invoke Trusted Signing during the Windows job in `.github/workflows/release.yml` before `SHA256SUMS.txt` is generated.
4. Never commit `.pfx`, `.cer`, or secret tokens to the repository.

---

## 8. macOS & Linux Port Roadmap (Phase 30)

> **Status:** Both **macOS** and **Linux** are currently **untested** on real hardware. Windows 11 (x64) is the only actively tested platform; Windows 10 (x64) is also **untested**.

| Area | Windows 11 (Active) | macOS (**untested**) | Linux (**untested**) |
| --- | --- | --- | --- |
| Screen capture | Electron + Win32 capture | ScreenCaptureKit / TCC permission prompt | X11 / Wayland `xdg-desktop-portal` (`app/gnome-portal.py`) |
| Accessibility & click grounding | Windows UI Automation + DPI scaling | macOS Accessibility (`AXUIElement`) + Retina scale | AT-SPI2 + per-monitor X11/Wayland scale |
| Global hotkeys & stop | Win32 low-level hook (`Esc`×2) | CGEventTap / globalShortcut + Accessibility | X11 grab / portal shortcuts |
| Speech synthesis (TTS) | Windows SAPI | AVSpeechSynthesizer / `say` | `espeak-ng` / `piper` |
| Packaging & signing | NSIS `.exe` + portable `.zip` + `SHA256SUMS.txt` | `.dmg`/`.zip` + Developer ID + notarization | `AppImage` + `tar.gz` (x64) |
| First verification milestone | Active QA (`npm run qa:checklist`) | Compile & smoke-test on Apple Silicon Mac | Verify Ubuntu LTS (X11 + Wayland) clean install |

---

## 9. Cloud Provider Free-Tier Terms & Limits (Reviewed 2026-12-22)

> Cloud providers are **optional** and OFF in `local-only` mode. Limits change frequently; always verify your provider dashboard before heavy use. Model lists in **Settings → Cloud Brain** are user-editable and retired models are surfaced with an error badge.

| Provider | Free Tier Availability | Typical Rate / Daily Limits (2026-12-22) | Data / Privacy Note |
| --- | --- | --- | --- |
| **Ollama (Local)** | Always free & offline | Hardware-limited only | Zero data leaves your PC |
| **OpenRouter (`:free` models)** | Yes (API key required) | `20 RPM`; `50 RPD` (`< $10` lifetime credits) or `1,000 RPD` (`>= $10` lifetime credits); resets `00:00 UTC` | Subject to upstream free-model provider policy |
| **Google Gemini API (Free Tier)** | Yes (per-project) | Flash/Flash-Lite ~`15–30 RPM`, `1M TPM`, `1,500 RPD`; Flash preview ~`10 RPM`/`500 RPD`; Pro/newer previews restricted or paid-only; resets midnight PT | Free-tier prompts may be used to improve Google products outside EEA/UK |
| **NVIDIA NIM (`build.nvidia.com`)** | Free prototyping (no card) | Credit system phased out; dynamic per-model rate limits (~`40 RPM` typical, no free-tier increases) | Non-commercial prototyping only |
| **OpenAI API** | No standing free tier | Pay-as-you-go billing required | API data not used for training by default |
