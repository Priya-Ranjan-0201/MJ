# Release Checklist — DOOM DOOM 2.0 (`RELEASE_CHECKLIST.md`)

**Branch:** `v2/doom-on-upstream` (local only — **OWNER publishes after checking every item below**)

## Pre-Publish Owner Checks
- [ ] **Ownership decision:** Confirm `Path A` (MIT fork) or signed `Path B` agreement in [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).
- [ ] **Trademark / Name decision:** Review `"DOOM DOOM"` risk vs backups (`VaaniDesk`, `BolClick`, `SvaraOS`) in [`docs/NAME_CHECK.md`](docs/NAME_CHECK.md).
- [ ] **Real-machine check:** Install `dist/DoomDoom-2.0.0-win-x64-Setup.exe` on a clean Windows 11 machine, verify `"Hey DOOM DOOM"` wake phrase on your mic, test Gemini Live key entry, and test Gmail attach/send.
- [ ] **Fresh screenshots & demo GIF:** Record from the new DOOM DOOM 2.0 app (do **not** reuse upstream-project screenshots/GIF).
- [ ] **GitHub repo & secrets:** Create `Priya-Ranjan-0201/Doom-Doom-2`, configure updater signing keys **outside** the repo, and set release secrets (`GH_TOKEN`, optional signing certs) if enabling automated CI builds.
- [ ] **Verify `SHA256SUMS.txt`:** Run `Get-FileHash dist\DoomDoom-2.0.0-win-x64-Setup.exe -Algorithm SHA256` and confirm match.

## Exact Owner Commands to Push & Draft Release (Do NOT run automatically)
```powershell
cd C:\dev\doom-doom-2
git remote add origin https://github.com/Priya-Ranjan-0201/Doom-Doom-2.git
git push -u origin main
git push -u origin v2/doom-on-upstream
git tag -a v2.0.0 -m "DOOM DOOM 2.0.0 (unsigned Windows beta)"
git push origin v2.0.0
```
Then create a **draft** pre-release attaching `dist/DoomDoom-2.0.0-win-x64-Setup.exe`, `dist/DoomDoom-2.0.0-win-x64.zip`, and `dist/SHA256SUMS.txt`.
