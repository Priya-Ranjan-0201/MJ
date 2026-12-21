# Security Policy — MJ

MJ can see your screen and control your mouse and keyboard.

## Reporting a Vulnerability
Please report vulnerabilities privately via GitHub **Private Security Advisories** on [`Priya-Ranjan-0201/mj-voice-agent`](https://github.com/Priya-Ranjan-0201/mj-voice-agent/security/advisories). Do **not** open a public issue for unpatched security bugs.

## Current Safeguards
- **Encrypted credentials:** API keys are stored via OS secure storage (Electron `safeStorage`) and never committed to git.
- **Analytics hard-off:** Analytics stay disabled unless `MJ_GA4_ID` is explicitly provided at runtime.
- **Default-ON safety gate:** Default `reviewMode` is `"matters"` (Half Permission). Critical actions (`pay`, `delete`, `send`, `run`, `agree`) always ask for confirmation, even in Full Permission mode.
- **Privacy modes:** `local-only` blocks all outbound cloud requests inside `SmartModelRouter.canUseCloud()`.

For full technical details, see [`docs/SECURITY-MODEL.md`](docs/SECURITY-MODEL.md).
