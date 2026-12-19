# MJ Voice Agent v2.0.0

## Highlights
- **End-to-end Local Ollama Integration:** Live 4-state detection (`not_installed`, `installed_not_running`, `running_no_models`, `running_with_models`), installed model list with Vision/Text & Loaded badges, 30s auto-refresh, host/port field with non-local warning, TTFT connection test, click-to-download recommendations with progress & cancel, and strict `local-only` privacy mode. Verified **8/8 PASS** on Ollama `v0.40.22` + `qwen2.5vl:7b` (`254.4 ms` warm streaming TTFT).
- **Full Dashboard Settings Tab:** Moved **Settings** out of the floating bar popup into a dedicated responsive dashboard section matching Home, Voice, Connections, and Activity.
- **Chocolate truffle Design System:** All 22 CSS/HTML views unified on `#713600`, `#C05800`, `#FDFBD4`, and `#38240D` with smooth animations and `prefers-reduced-motion` support.
- **Stability & Voice Fixes:** Fixed text-field click halt (`Message...`), `Carry on` false-pause after focus return, fractional DPI `putBack()`, paused bar clipping, and Gemini Live playback self-echo apology loop.

## Installer & Verification (Windows 11 x64)
- **File:** `MJ-2.0.0-win-x64-Setup.exe` (`122.33 MB`)
- **SHA-256:** `d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3`
- Verify in PowerShell:
  ```powershell
  Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256
  ```
- **Unsigned build warning:** Windows SmartScreen may warn *"Windows protected your PC"* until code signing is configured.

## Platform Status
- **Windows 11 (x64):** Tested on HP Victus 15 (Ryzen 7 7445HS, RTX 3050 6GB, 15.2 GB RAM)
- **Windows 10:** Untested
- **macOS:** Experimental (untested)
- **Linux:** Experimental (untested)

## Known Issues / Open
- 30 real spoken EN/HI/Hinglish voice clip WER benchmark pending owner recordings.
- Short demo GIF and light/dark screenshots pending capture.
- Clean uninstall, 8-hour idle soak test, and multi-monitor/200% scaling checks pending.
