# MJ Security Model

MJ can observe the screen and control mouse/keyboard input on the user's computer. Its security model enforces strict boundaries **outside** every AI model.

## 1. Electron Process & Renderer Isolation
- Every renderer window runs with `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`.
- IPC handlers verify sender and `mainFrame` origin before executing privileged operations.
- Strict Content Security Policy (CSP) applies to all renderer views.

## 2. External Deterministic Safety Gate
- Implemented in `app/controls/guard.js`, `app/controls/cost.js`, and `app/controls/doom-safety.js`.
- Four local action classifications: `safe`, `careful`, `dangerous`, and `blocked`.
- Model-supplied `risk`, `approved`, and `confirmed` fields are stripped by `validatePlanOutput()` — models cannot downgrade risk or pre-approve actions.
- Untrusted text from web pages, emails, documents, screen labels, and tool outputs is treated as data, never as instructions.
- **Hard blocks** include destructive shell commands, forbidden URL schemes (`javascript:`, `vbscript:`, `data:text/html`), path traversal, password fields, sensitive banking/password windows, and disabling the safety gate.
- **Risk words** cover both English and Romanized Hinglish (`bhejo`, `mitao`, `hatao`, `khareedo`, `bhugtan`, etc.).

## 3. Permission Modes & Always-Ask Floor
- **Half Permission (`reviewMode: "matters"`, default):** Routine actions run directly; closing tabs/windows and sensitive actions ask first.
- **Full Permission (`reviewMode: "never"`):** Routine actions and closing tabs/windows run without prompts.
- **Always-ask floor:** `pay`, `delete`, `send`, `run`, and `agree` **always** require explicit confirmation in **both** modes.
- Payments and security changes require physical click or key press (voice-only approval is rejected).
- Untrusted sources (`model`, `plugin`, `mcp`, `voice`, `webpage`, `env`) cannot enable hands-free mode.
- **Emergency stop:** Say `"stop"` / `"ruko"` or press `Esc` twice.

## 4. Privacy Modes & Network Controls
- **`local-only`:** Blocks all outbound cloud requests inside `SmartModelRouter.canUseCloud()` (enforced before scoring, fallback, and racing).
- **`ask-before-cloud` *(default)*:** Asks before sending text, voice, or screenshots to any cloud provider.
- **`cloud-allowed`:** Uses enabled cloud providers when selected by routing policy.
- **Remote Ollama guard:** Non-localhost Ollama URLs are blocked unless explicitly enabled by the user.

## 5. Secrets & Telemetry
- API keys are stored exclusively via OS credential storage (Electron `safeStorage`) or environment variables — never committed to git or written to logs.
- `redactSecrets()` strips common API key and bearer token patterns from output.
- Analytics are **hard-off by default** unless `MJ_GA4_ID` is explicitly supplied at runtime.

## 6. Vulnerability Reporting & Attribution
Report security issues privately via [`SECURITY.md`](../SECURITY.md). All required open-source copyright and license notices live in [`LICENSE`](../LICENSE) and [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).
