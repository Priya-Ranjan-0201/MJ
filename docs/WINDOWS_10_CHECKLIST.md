# Windows 10 Verification Checklist

> **Platform Status:** Windows 10 (x64) is currently **untested**. Use this checklist when verifying on real Windows 10 hardware.

1. **Download & Hash Check:** Download `MJ-0.9.1-beta-win-x64-Setup.exe` and verify its 64-character SHA-256 against `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\MJ-0.9.1-beta-win-x64-Setup.exe -Algorithm SHA256
   ```
2. **SmartScreen Warning:** Because beta builds are unsigned, click **More info → Run anyway** only after the hash matches.
3. **First-Run Wizard:** Verify microphone permission prompt, live level meter, language selection (EN / HI / Hinglish), and local Ollama or offline mode.
4. **Core Commands:** Test `"open notepad"`, `"what time is it"`, `"Ctrl+K"` command palette, and `"?"` shortcut cheat-sheet modal.
5. **Safety Gate:** Test a destructive phrase (e.g. `"delete file"`) and confirm it blocks without spoken `"yes, confirm"`.
6. **Clean Uninstall:** Run **Settings → Apps → MJ → Uninstall**, verify `Program Files` / `%LOCALAPPDATA%\Programs\mj-voice-agent` is removed, and confirm user data is deleted only if selected.
