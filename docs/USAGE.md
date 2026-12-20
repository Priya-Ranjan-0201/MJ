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

Switch in **Settings → Safety & Approvals** (or **Connections → Full Permission**):
- **Half Permission (default):** Routine actions run directly; closing tabs/windows and sensitive actions ask first.
- **Full Permission (Hands-free):** Routine actions and closing tabs/windows run without prompts.
- **Always-ask floor:** `pay`, `delete`, `send`, `run`, and `agree` **always** require confirmation in both modes.
- **Emergency stop:** Say `"stop"` / `"ruko"` or press `Esc` twice.

See [`docs/SECURITY-MODEL.md`](SECURITY-MODEL.md) for full details.

---

## 5. Dashboard Sections

- **Home:** Command bar, live waveform, quick-action chips, and *"Enable Hey MJ"*.
- **Voice:** Local microphone check, smart mouse preview, Space shortcuts, wake phrase, and sound toggles.
- **Connections:** Active AI provider, API key setup, Full Permission toggle, screen context & encrypted 7-day memory, and **Local models (Ollama)**.
- **Activity:** Live session log (cleared automatically on exit).
- **Settings:** Startup (`Open at login`), `Show MJ in` (Tray/Taskbar/Both), Appearance (Light/Dark/Auto), Safety & Approvals, Language, Shortcut, OS Access & Permissions, and Updates.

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
