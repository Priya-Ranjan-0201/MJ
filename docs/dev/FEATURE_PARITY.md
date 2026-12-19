# DOOM DOOM 2.0 Feature Parity Matrix (`docs/dev/FEATURE_PARITY.md`)

**Date:** `2026-12-20`  
**Base:** `AryaBandhu/jiwa` `v0.8.0` (`8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`)

| # | Feature | Primary Source File(s) | Status | Test / Verification |
| ---: | --- | --- | :---: | --- |
| 1 | Hands-free voice, wake phrase, chime, "Listening" state | `app/wake.js`, `app/wake.json`, `app/wake.ps1` | `todo` | `test/wake.test.js` + real mic (**OWNER**) |
| 2 | Hindi, English & Hinglish + reply language setting | `app/hinglish.js`, `app/languages.js`, `app/i18n.js` | `todo` | `test/hinglish.test.js`, `test/languages.test.js`, `test/i18n.test.js` |
| 3 | Screen understanding & named/ordinal UI clicks | `app/controls/map.js`, `app/controls/windows.js`, `app/pointing.js` | `todo` | `test/windows-controls.test.js`, `test/aim.test.js` |
| 4 | Floating bar + shortcut (`Ctrl+Space` / Mac `Control+Space`) | `app/bar.js`, `app/bar-bounds.js`, `app/hotkey.js` | `todo` | `test/bar-bounds.test.js`, `test/bar-preview.test.js`, `test/shortcuts.test.js` |
| 5 | Smart mouse (click preview & return pointer) | `app/motion.js`, `app/overlay.js` | `todo` | `test/motion.test.js` |
| 6 | Voice follow-ups (`"thoda aur"`, `"dono ko side by side"`) | `app/desktop-voice.js` | `todo` | `test/desktop-tasks.test.js` |
| 7 | Window layouts (2–4 windows, swap, undo, grid, monitor 2) | `app/layout.js`, `app/window-control.js` | `todo` | `test/layout.test.js`, `test/window-targets.test.js` |
| 8 | Workspaces & ordered 8-step plans w/ progress & resume | `app/workspace.js`, `app/task-plan.js` | `todo` | `test/workflows.test.js`, `test/desktop-tasks.test.js` |
| 9 | Conversation memory (session + optional 7-day encrypted) | `app/context-memory.js` | `todo` | `test/conversation.test.js` |
| 10 | App launching, tabs, scrolling, notes, screenshots, desktop show | `app/commands.js`, `app/windows-apps.js`, `app/browser-tabs.js`, `app/desktop-state.js` | `todo` | `test/windows-apps.test.js`, `test/browser-tabs.test.js`, `test/desktop-state.test.js` |
| 11 | Gmail attach & send flow | `app/workflows.js`, `app/main.js` | `todo` | `test/workflows.test.js` + manual check (**OWNER**) |
| 12 | Provider connections (Gemini Live, OpenAI, OpenRouter, custom, local) + OS keychain | `app/providers.js`, `app/gemini.js`, `app/openai.js`, `app/openrouter.js`, `app/local-vision.js` | `todo` | `test/gemini.test.js`, `test/openai.test.js`, `test/local.test.js`, `test/connections.test.js` |
| 13 | Dashboard, light/dark themes, voice/connections/activity views | `app/jiwa.html`, `app/jiwa.js`, `app/jiwa-view.js`, `app/brand.css` | `todo` | `test/design.test.js`, `test/jiwa.test.js` |
| 14 | In-app updater with progress (detached to new repo!) | `app/updates.js` | `todo` | `test/updates.test.js` |
| 15 | Windows installer, portable ZIP, Mac Apple Silicon DMG | `package.json`, `.github/workflows/release.yml` | `todo` | Windows build local; Mac **untested** |
| 16 | Headless runner & approval suite | `app/headless/*.js` | `todo` | `test/headless-cli.test.js`, `test/headless-runner.test.js`, `test/headless-approve.test.js` |
