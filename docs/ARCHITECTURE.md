# MJ Architecture

This diagram shows how MJ's Electron main process, renderer windows, smart local-and-cloud model router, providers, safety gate, and encrypted storage fit together.

```mermaid
flowchart TD
  subgraph UI["Renderer Windows (Chocolate truffle UI)"]
    DASH["Dashboard renderer<br/>Home · Voice · Connections · Activity · Settings"]
    BAR["Floating Bar (app/bar.html)<br/>Quick prompt, mic, Carry on, Stop"]
    OVL["Screen Overlay (app/overlay.html)<br/>Pointer preview & click ripple"]
    REV["Approval Dialog (app/controls/review.html)<br/>Default: Deny / No"]
    SET["First-run Setup (app/setup.html)"]
    PLS["Pulse Toast (app/pulse.html)"]
  end

  subgraph MAIN["Electron Main Process (app/main.js & dashboard controller)"]
    IPC["Strict IPC Handlers<br/>(sender & mainFrame verified)"]
    WAKE["Wake Word & Dictation<br/>(wake.ps1 / dictate.ps1 / speak.ps1)"]
    RTR["Smart Model Router<br/>(app/router/router.js & registry.js)"]
    GATE["External Safety Gate<br/>(app/controls/guard.js, cost.js, doom-safety.js)"]
    INP["Input Guard & DPI Alignment<br/>(app/input-guard.js)"]
    UIA["Windows UIA / Native Controls<br/>(app/controls/windows.js)"]
    STR["Encrypted Storage<br/>(Electron safeStorage)"]
  end

  subgraph PROV["Providers"]
    OLL["Local Ollama<br/>(http://localhost:11434)<br/>app/router/ollama.js"]
    CLD["Optional Cloud Providers<br/>(Gemini Live, OpenAI, Codex, OpenRouter, Custom)"]
  end

  DASH --> IPC
  BAR --> IPC
  REV --> IPC
  SET --> IPC
  IPC --> WAKE
  IPC --> RTR
  IPC --> STR
  RTR -->|"local-only or preferred"| OLL
  RTR -->|"only if privacyMode allows"| CLD
  OLL --> GATE
  CLD --> GATE
  GATE -->|"approve/deny"| REV
  GATE -->|"preview"| OVL
  GATE -->|"safe action"| INP
  INP --> UIA
  IPC --> PLS
```

## Key Security Boundaries
1. **Renderer isolation:** Every window uses `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`, with a strict CSP.
2. **External safety gate:** Models cannot override risk levels or pre-approve actions; `validatePlanOutput()` strips `risk`, `approved`, and `confirmed` fields. Critical actions (`pay`, `delete`, `send`, `run`, `agree`) always ask, even in Full Permission mode.
3. **Privacy modes:** `local-only` blocks all outbound cloud requests inside `SmartModelRouter.canUseCloud()`. Default is `ask-before-cloud`.
4. **Remote Ollama guard:** Non-localhost Ollama endpoints are blocked until explicitly allowed and show a warning banner.
5. **Credential storage:** API keys live only in the OS credential store via Electron `safeStorage` (or environment variables), never in repo files or logs.
