# Bug 1 Trace — Windows Startup (`HKCU\...\Run`)

Measured on `main` @ `26afcf4` (Windows 11 x64, Ryzen 7 7445HS).

## Observed State
- `HKCU:\Software\Microsoft\Windows\CurrentVersion\Run` has **NO MJ entry**.
- `HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run` has **NO MJ entry**.

## Exact Root Causes Found in Code
1. **`app/mj.js:375`:** `app.setLoginItemSettings({ openAtLogin: Boolean(opts.openAtLogin), args: opts.args || [] })` omitted `path: process.execPath` and `name: "MJ"`, and used generic args `["--hidden", "--delayed"]` instead of explicit `["--hidden", "--start-delay=25"]`.
2. **No startup self-heal:** `bgManager` was initialized lazily (`let bgManager = null`), so toggling `"Start with Windows"` saved `mj-settings.json`, yet restarting MJ never re-applied `app.setLoginItemSettings(...)` if the registry entry was missing.
3. **No `StartupApproved` detection:** Windows could disable the login item in Task Manager without MJ reporting it to the user.

## Fix Applied (`fix/startup-and-bar`)
- Added `applyLoginItem(openAtLogin)` using explicit `{ openAtLogin, path: process.execPath, name: "MJ", args: ["--hidden", "--start-delay=25"] }`.
- Called `applyLoginItem(loadMainSettings().startAtLogin)` on launch to self-heal missing registry entries.
- Added `startupGetStatus` IPC returning `app.getLoginItemSettings(...)` plus `StartupApproved\Run` disabled detection (`execFile("reg.exe", ...)` with `shell: false`).
- Added `scripts/verify-startup.ps1` for post-sign-in verification.
