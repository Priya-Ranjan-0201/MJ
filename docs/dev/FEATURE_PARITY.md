# DOOM DOOM 2.0 Feature Parity Matrix (`docs/dev/FEATURE_PARITY.md`)

**Date:** `2026-12-20`  
**Base:** `AryaBandhu/jiwa` `v0.8.0` (`8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`)

| # | Feature | Primary Source File(s) | Status | Test / Verification |
| ---: | --- | --- | :---: | --- |
| 1 | Hands-free voice, wake phrase (`Hey DOOM DOOM`), chime, "Listening" | `app/wake.js`, `app/wake.json`, `app/wake.ps1` | `tested` *(mic **OWNER**)* | `test/wake.test.js` PASS; real mic pending |
| 2 | Hindi, English & Hinglish + reply language setting | `app/hinglish.js`, `app/languages.js`, `app/i18n.js` | `tested` | `hinglish`, `languages`, `i18n` PASS |
| 3 | Screen understanding & named/ordinal UI clicks | `app/controls/map.js`, `app/controls/windows.js`, `app/pointing.js` | `tested` | `windows-controls`, `aim` PASS |
| 4 | Floating bar + shortcut (`Ctrl+Space` / Mac `Control+Space`) | `app/bar.js`, `app/bar-bounds.js`, `app/hotkey.js` | `tested` | `bar-bounds`, `bar-preview`, `shortcuts` PASS |
| 5 | Smart mouse (click preview & return pointer) | `app/motion.js`, `app/overlay.js` | `tested` | `motion.test.js` PASS |
| 6 | Voice follow-ups (`"thoda aur"`, `"dono ko side by side"`) | `app/desktop-voice.js` | `tested` | `desktop-tasks.test.js` PASS |
| 7 | Window layouts (2–4 windows, swap, undo, grid, monitor 2) | `app/layout.js`, `app/window-control.js` | `tested` | `layout`, `window-targets` PASS |
| 8 | Workspaces & ordered 8-step plans w/ progress & resume | `app/workspace.js`, `app/task-plan.js` | `tested` | `workflows`, `desktop-tasks` PASS |
| 9 | Conversation memory (session + optional 7-day encrypted) | `app/context-memory.js` | `tested` | `conversation.test.js` PASS |
| 10 | App launching, tabs, scrolling, notes, screenshots, desktop show | `app/commands.js`, `app/windows-apps.js`, `app/browser-tabs.js`, `app/desktop-state.js` | `tested` | `windows-apps`, `browser-tabs`, `desktop-state` PASS |
| 11 | Gmail attach & send flow | `app/workflows.js`, `app/main.js` | `tested` *(manual **OWNER**)* | `workflows.test.js` PASS |
| 12 | Provider connections (Gemini Live, OpenAI, OpenRouter, custom, local) + OS keychain | `app/providers.js`, `app/gemini.js`, `app/openai.js`, `app/openrouter.js`, `app/local-vision.js` | `tested` | `gemini`, `openai`, `local`, `connections` PASS |
| 13 | Dashboard, light/dark themes, voice/connections/activity views | `app/jiwa.html`, `app/jiwa.js`, `app/jiwa-view.js`, `app/brand.css` | `tested` *(visual QA **OWNER**)* | `jiwa.test.js` PASS (`design.test.js` needs upstream `design/` JSON) |
| 14 | In-app updater with progress (detached to `Priya-Ranjan-0201/Doom-Doom-2`) | `app/updates.js` | `tested` | `updates.test.js` PASS |
| 15 | Windows installer, portable ZIP, Mac Apple Silicon DMG | `package.json`, `.github/workflows/release.yml` | `todo` *(unbuilt)* | Installer build & Mac DMG **untested** |
| 16 | Headless runner & approval suite | `app/headless/*.js` | `tested` | `headless-cli`, `headless-runner`, `headless-approve` PASS |
