# UI Inventory & Simplification Audit (`proof/artifacts/ui-inventory.md`)

Audit of `app/ui/app.js` (`1,714` lines, `83,413` bytes, 7 screens + shell + overlays).
Every screen, section, card, and control is classified as:
- **`CORE`**: Keep directly visible in the simplified 3-tab app (**Home**, **History**, **Settings**).
- **`ADVANCED`**: Move under **Settings → Advanced** (or keep accessible without cluttering daily navigation).
- **`REMOVE`**: Decorative, duplicate, or no-op stub that does not earn screen real estate.

---

## Summary Counts

| Area | `CORE` | `ADVANCED` | `REMOVE` |
| --- | ---: | ---: | ---: |
| Global Shell & Overlays | 7 | 3 | 1 |
| Screen 1: Home (`viewHome`) | 6 | 1 | 1 |
| Screen 2: Voice (`viewVoice`) | 2 | 4 | 0 |
| Screen 3: Tasks (`viewTasks`) | 1 | 4 | 0 |
| Screen 4: Connections (`viewConnections`) | 0 | 2 | 0 |
| Screen 5: History (`viewHistory`) | 3 | 1 | 1 |
| Screen 6: Settings (`viewSettings`) | 6 | 10 | 0 |
| Screen 7: Debug (`viewDebug`) | 0 | 3 | 0 |
| **Total** | **25** | **28** | **3** |

---

## 1. Global Shell & Overlays

| Element | Location (`app/ui/app.js`) | Class | Rationale |
| --- | --- | --- | --- |
| Titlebar brand logo & `"MJ"` wordmark | `render()` | `CORE` | Brand identity and drag region. |
| Titlebar version badge (`v0.9.7-beta`) | `render()` | `ADVANCED` | Useful for bug reports; can live in Settings → About. |
| Titlebar Command Palette trigger (`Ctrl+K`) | `render()` / `openPalette()` | `CORE` | Fast keyboard navigation across all screens/actions. |
| Window controls (Minimize / Maximize / Close) | `render()` | `CORE` | Required frameless Windows chrome. |
| Sidebar primary nav: **Home**, **History**, **Settings** | `render()` | `CORE` | Core 3-tab simplified navigation. |
| Sidebar secondary nav: **Voice**, **Tasks**, **Connections**, **Debug** | `render()` | `ADVANCED` | Fold under Settings / Advanced to eliminate 7-tab sprawl. |
| Sidebar quick theme segmented control (`Light` / `Dark` / `Auto`) | `render()` | `REMOVE` | Duplicates Settings → Appearance → Theme on every screen. |
| Statusbar: mic status dot & active model | `render()` | `CORE` | Always-visible trust & listening state indicator. |
| Statusbar: `Cloud: N sent`, `Privacy`, `Mode` | `render()` | `CORE` | High-trust privacy/safety telemetry at a glance. |
| 5-step Onboarding Wizard (`onboardingWizard`) | `showOnboarding()` | `CORE` | First-run setup flow; re-triggerable from Settings. |
| Keyboard Shortcuts Cheat-Sheet (`?`) | `openShortcuts()` | `CORE` | Lightweight modal on demand; zero idle clutter. |

## 2. Screen: Home (`viewHome`)

| Element | Class | Rationale |
| --- | --- | --- |
| Interactive Orb (`#homeOrb`) | `CORE` | Primary visual affordance for listening/thinking/acting state. |
| Greeting & subtitle (`homeGreeting` / `homeSub`) | `CORE` | Clean hero context. |
| Command composer (`#homePrompt` + Mic/Stop + Send) | `CORE` | Primary text & voice entry point. |
| Language cycle pill (`EN · HI` / `हिं · EN`) | `CORE` | Fast EN/HI/Hinglish switching inline. |
| `MJLiquidWidgets.buildClockAndNowRow(...)` | `REMOVE` | Decorative widget row; adds visual clutter above quick actions without core agent utility. |
| 5 Quick-action cards (`Open app`, `Search web`, `Write email`, `Find file`, `System control`) | `CORE` | Good zero-typing discovery for new users. |
| Recent Tasks summary card (top 3 + View all) | `CORE` | Immediate feedback loop linking to History. |
| System Health summary card (STT + Safety armed + Check) | `ADVANCED` | Belongs under Settings / Diagnostics; Home stays uncluttered. |

## 3. Screen: Voice (`viewVoice`)

| Element | Class | Rationale |
| --- | --- | --- |
| Live listening waveform + Start/Stop + "What I heard" transcript & confidence badge | `CORE` | Essential voice feedback; surface inside Home/Settings Voice. |
| Input device selector + Mic level meter + Test mic | `CORE` | Core setup task; move into Settings → Voice. |
| EN / HI / Hinglish segmented control | `ADVANCED` | Duplicates composer pill & Settings language selector. |
| Listening mode segmented (`Wake` / `PTT` / `Always` / `8 s Cont.`) | `ADVANCED` | Power-user mode; keep in Settings → Advanced → Voice. |
| Custom vocabulary correction input (`That was wrong`) | `ADVANCED` | Useful tuning tool; keep in Settings → Advanced → Voice. |
| Legacy PowerShell fallback toggle | `ADVANCED` | Escape hatch only; belongs in Settings → Advanced → Troubleshooting. |

## 4. Screen: Tasks (`viewTasks`)

| Element | Class | Rationale |
| --- | --- | --- |
| Paused halt banner (`Continue` / `Undo` / `Cancel`) | `CORE` | Critical safety recovery control whenever execution halts. |
| Execution mode segmented (`Act` / `Guide` / `Ask`) | `ADVANCED` | Power-user mode; keep in Settings → Advanced → Automation. |
| Running plan stepper card (`Undo` / `Stop`) | `ADVANCED` | Show inline only while a multi-step plan is actively running. |
| Session usage card (steps, daily/weekly USD cost) | `ADVANCED` | Cloud cost metric; only relevant under Settings → Advanced → Cloud. |
| Dry-run preview card | `ADVANCED` | Developer/power-user preview tool. |

## 5. Screen: Connections (`viewConnections`)

| Element | Class | Rationale |
| --- | --- | --- |
| Privacy mode segmented (`Local-only` / `Ask first` / `Cloud OK`) | `ADVANCED` | Duplicates Settings → Cloud Brain privacy mode; keep one canonical control in Settings. |
| Provider cards (`Ollama`, `Google Gemini`, `OpenAI`, `OpenRouter`) | `ADVANCED` | Move under Settings → Advanced → Models & Connections. |

## 6. Screen: History (`viewHistory`)

| Element | Class | Rationale |
| --- | --- | --- |
| Action search input (`Search actions…`) | `CORE` | Core History filter. |
| Action timeline list (Done/Error badge, text, timestamp) | `CORE` | Core audit trail. |
| Export JSON & Delete/Clear buttons | `CORE` | Privacy & data-portability controls. |
| Per-item Replay button (`ariaLabel: "Replay"`) | `REMOVE` | Currently a no-op toast stub (`Toast("Replay queued: ...")`) without backend execution hook. |
| Link/filter for Voice Debug timeline | `ADVANCED` | Available via Settings → Advanced → Diagnostics. |

## 7. Screen: Settings (`viewSettings`)

| Element / Card | Class | Rationale |
| --- | --- | --- |
| `MJLiquidWidgets.buildControlCenter(...)` | `ADVANCED` | Optional liquid-glass control panel; keep under Appearance/Advanced when glass enabled. |
| Appearance: Theme (`Light` / `Dark` / `Auto` / `Contrast`) + preview swatches | `CORE` | Primary user preference. |
| Appearance: Text size (`S` / `Default` / `L` / `XL`) | `CORE` | Accessibility requirement. |
| Appearance: Glass effects (`Off` / `Reduced` / `Full`) | `ADVANCED` | Preview styling option; defaults Off. |
| Permissions & Privacy: Approval mode (`Careful` / `Smooth` / `Full`) | `CORE` | Core safety setting. |
| Permissions & Privacy: Speed mode & Mouse speed | `ADVANCED` | Fine-tuning controls. |
| Calibrate card (`#voiceCalibrateCard`, 4-stage `npm run calibrate`) | `ADVANCED` | Benchmark/calibration workflow (stays `PENDING` without real clips). |
| Voice ID card (`#voiceIdCard`: Enable, threshold, guest mode, enroll/forget, ONNX download) | `ADVANCED` | Experimental opt-in feature (off by default). |
| MJ Cursor card (`#cursorCard`: enable, size, speed, trail/label/contrast, demo mode) | `ADVANCED` | Overlay customization & recording helper. |
| Cloud Brain card (`#cloudCard`: provider, encrypted API key, privacy mode, daily caps) | `CORE` | Canonical place for opt-in cloud & privacy mode. |
| Optional Connectors card (`#connectorsCard`: Telegram, Gmail, Calendar — all OFF by default) | `ADVANCED` | External integrations; opt-in only. |
| Health check card (Voice path, Local STT, Safety monitor, Re-check) | `CORE` | Plain-language readiness check. |
| General & Voice card (spoken/reply language, replay onboarding, floating orb) | `CORE` | Everyday user settings. |
| Memory, Plugins & Updates card (`Erase memory`, `Check updates`) | `ADVANCED` | Lifecycle/maintenance controls (keep Erase memory easily reachable). |
| About MJ card (version, license credits, `THIRD_PARTY_NOTICES.md`) | `ADVANCED` | Attribution & version info. |

## 8. Screen: Debug (`viewDebug`)

| Element | Class | Rationale |
| --- | --- | --- |
| Live single-line pipeline summary bar | `ADVANCED` | Diagnostics only. |
| Voice pipeline timeline (`mj-dbg-list`, Clear log) | `ADVANCED` | Developer/troubleshooting tool. |
| System diagnostics table (9 rows: Mic, Permissions, Ollama, Models, GPU, STT, TTS, Network, Disk) | `ADVANCED` | Move under Settings → Advanced → Diagnostics. |

---

## Notes
- Per the hard rule on colors, **no color tokens or values** are modified by this inventory (`test/glass-color-baseline.test.js` must remain passing).
- All safety confirmations (`"yes, confirm"` for pay/delete/send/shutdown) and `"stop"`/`"ruko"` emergency stops remain untouched.
