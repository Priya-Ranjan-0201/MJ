# MJ Voice Agent — User Guide

Welcome to **MJ**, a desktop voice and screen assistant supporting **English, Hindi, and Hinglish**, with local-first **Ollama** support and strict safety defaults.

---

## 1. Install & Verify (Windows 11)

1. Download `MJ-2.0.0-win-x64-Setup.exe` (`122.33 MB`).
2. Verify its SHA-256 hash in PowerShell:
   ```powershell
   Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256
   ```
   Expected: `d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3`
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
   - Confirm the badge reads **1 model** (or more).
   - Click **Test connection** to measure live time to first token (TTFT).
   - Recommended models show right below with click-to-download progress bars and a **Cancel** button.

---

## 3. Privacy Modes

Choose in **Connections → Local models (Ollama)**:
- **Local-only:** Strict offline. Zero outbound cloud calls.
- **Ask first (`ask-before-cloud`, default):** MJ asks before sending voice or screenshots to any cloud provider.
- **Cloud OK (`cloud-allowed`):** Uses your allowed cloud providers when faster or more capable.

---

## 4. Permission Modes & Safety

Switch in **Settings → Safety & Approvals** (or **Connections → Full Permission**):
- **Half Permission (default):** Routine actions run directly; closing tabs/windows and sensitive actions ask first.
- **Full Permission (Hands-free):** Routine actions and closing tabs/windows run without prompts.
- **Always-ask floor:** `pay`, `delete`, `send`, `run`, and `agree` **always** require confirmation in both modes.
- **Emergency stop:** Say `"stop"` / `"ruko"` or press `Esc` twice.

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
| Ollama shows **Not running** | Start Ollama app or run `ollama serve`, then click **Refresh**. |
| Ollama shows **No models** | Click **Download** on a recommended model or run `ollama pull qwen2.5:3b`. |
| Non-local Ollama URL blocked | Use `http://localhost:11434` unless you explicitly allow remote hosts. |
| Mic not picking up voice | Run **Voice → Test microphone** and verify Windows Microphone permission. |
| Speaker echo interrupts Gemini Live | Use headphones if loud speakers still break past the `1800` RMS double-talk gate. |
| Stuck after clicking **Carry on** | Press `Esc`, then re-issue the command. |
