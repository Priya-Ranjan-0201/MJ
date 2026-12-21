# MJ Architecture

This diagram shows how MJ's Electron main process, unified design system, voice pipeline, modular agent core, smart model router, safety boundaries, and encrypted local storage fit together.

```mermaid
flowchart TD
  subgraph UI["Renderer Windows (app/design-tokens.css)"]
    DASH["Dashboard (app/mj.html)<br/>Home · Voice · Tasks · Connections · History · Settings + Ctrl+K"]
    BAR["Floating Orb Bar (app/bar.html)<br/>Compact orb, waveform, transcript, Stop"]
    OVL["Screen Overlay (app/overlay.html)<br/>Highlight ring, element tags, Guide mode"]
    REV["Approval Dialog (app/controls/review.html)<br/>Default: Deny / No"]
  end

  subgraph MAIN["Electron Main Process (app/main.js & app/mj.js)"]
    IPC["Strict IPC Handlers<br/>(sender & mainFrame verified)"]
    RT["Realtime Coordinator (app/agent/realtime.js)<br/>Streaming intent, barge-in, replay JSONL"]
    RTR["Smart Model Router (app/router/*)<br/>router.js · registry.js · ollama.js"]
    STR["Encrypted Storage & Privacy<br/>app/agent/memory-privacy.js (AES-256-GCM) + safeStorage"]
  end

  subgraph VOICE["Voice Pipeline (app/voice/*)"]
    MIC["mic-pipeline.js & vad.js"]
    STT["stt-engine.js & hinglish-norm.js"]
    TTS["tts.js & hands-free-loop.js"]
  end

  subgraph AGENT["Agent Core (app/agent/*)"]
    PERC["screen-state.js<br/>UIA + OCR + frame diff + injection scan"]
    GND["click-grounding.js<br/>UIA → OCR → SoM + DPI offsets"]
    TOOLS["power-tools.js · search-engine.js · writer.js · mcp-plugins.js"]
    SAFE["safety-monitor.js + app/controls/guard.js<br/>Careful / Smooth / Full Control + yes, confirm"]
  end

  subgraph PROV["Providers"]
    OLL["Local Ollama (localhost:11434)"]
    CLD["Optional Cloud Providers<br/>(only when privacy mode allows)"]
  end

  DASH --> IPC
  BAR --> IPC
  REV --> IPC
  IPC --> VOICE
  MIC --> STT --> RT
  RT --> RTR
  RTR -->|"local-only / preferred"| OLL
  RTR -->|"ask-before-cloud / allowed"| CLD
  OLL --> SAFE
  CLD --> SAFE
  PERC --> GND --> TOOLS
  RT --> PERC
  TOOLS --> SAFE
  SAFE -->|"confirm"| REV
  SAFE -->|"preview"| OVL
  SAFE -->|"speak"| TTS
  IPC --> STR
```

## Module Map

| Area | Path | Responsibility |
| --- | --- | --- |
| **Design tokens & theme** | `app/design-tokens.css` | Unified light/dark/auto/high-contrast CSS tokens, typography (with Devanagari fallback), radii, shadows, and accessible accent ramp. |
| **Voice pipeline** | `app/voice/` | `mic-pipeline.js`, `vad.js`, `stt-engine.js`, `hinglish-norm.js`, `tts.js`, `hands-free-loop.js` — offline-ready EN/HI/Hinglish voice loop. |
| **Agent core** | `app/agent/` | `screen-state.js`, `click-grounding.js`, `search-engine.js`, `writer.js`, `power-tools.js`, `safety-monitor.js`, `memory-privacy.js`, `mcp-plugins.js`, `realtime.js`. |
| **Model router** | `app/router/` | `router.js`, `registry.js`, `ollama.js` — 5-lane local-first routing with privacy enforcement and circuit breakers. |
| **OS controls & guard** | `app/controls/` | `guard.js`, `cost.js`, `windows.js` — deterministic risk checks and Windows UI Automation actions. |

## Key Security Boundaries
1. **Renderer isolation:** Every window uses `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`, with a strict CSP.
2. **External safety gate:** Models cannot override risk levels or pre-approve actions; `app/agent/safety-monitor.js` and `app/controls/guard.js` strip `risk`, `approved`, and `confirmed` fields. Irreversible actions require explicit `"yes, confirm"` with a 10 s timeout in every mode.
3. **Prompt-injection boundary:** `screen-state.js` flags hidden/off-screen/invisible-unicode and instruction-like text as untrusted data.
4. **Privacy modes:** `local-only` blocks all outbound cloud requests before scoring, fallback, or racing. Audio is never saved by default (`audioNeverSaved: true`), and screenshots stay in memory only (`screenshotInMemoryOnly: true`).
5. **Credential storage:** API keys live only in the OS credential store via Electron `safeStorage` (or environment variables), never in repo files or logs. Local memory uses AES-256-GCM encryption.
