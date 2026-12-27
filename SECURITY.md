# Security Policy — MJ

MJ can see your screen and control your mouse and keyboard.

## Reporting a Vulnerability
Please report vulnerabilities privately via GitHub **Private Security Advisories** on [`Priya-Ranjan-0201/mj-voice-agent`](https://github.com/Priya-Ranjan-0201/mj-voice-agent/security/advisories). Do **not** open a public issue for unpatched security bugs.

## Current Safeguards
- **Encrypted credentials:** API keys are stored via OS secure storage (Electron `safeStorage`) and never committed to git.
- **Analytics hard-off:** Analytics stay disabled unless `MJ_GA4_ID` is explicitly provided at runtime.
- **Default-ON safety gate:** Default `reviewMode` is `"matters"` (Half Permission). Critical actions (`pay`, `delete`, `send`, `run`, `agree`) always ask for confirmation, even in Full Permission mode.
- **Privacy modes:** `local-only` blocks all outbound cloud requests inside `SmartModelRouter.canUseCloud()`.

## v3.0 Modular Security Architecture (`src/mj/`)
- **Dual-LLM CaMeL Isolation (`src/mj/safety/dual_llm.py`):** `QuarantinedReader` (`HAS_TOOLS=False`, taint-marked `ReaderOutput`, injection regex detection, control/delimiter sanitization) is strictly separated from `PrivilegedPlanner` (never accepts tainted external data).
- **3-Tier Permission Gate (`src/mj/safety/permission_gate.py`):** `TIER_0` (read-only/safe), `TIER_1` (reversible + `UndoLog`), `TIER_2` (destructive hard-stop requiring exact boolean `True` confirmation, timeout auto-cancel, and kill-switch abort). Policy tiers are non-downgradeable (`max(call.tier, policy_tier)`).
- **Electron ↔ Python Security Bridge (`app/agent/python-security-bridge.js`):** Enforces `shell: false` with validated argument arrays (rejecting shell metacharacters), strict loopback-only HTTP endpoints (`127.0.0.1` / `localhost` / `::1`, no credentials), `MJ:security` IPC channel with trusted-sender checks, `#F59E0B` amber confirmation cards, and kill-switch abort.
- **Undo Time-Machine (`src/mj/safety/undo_log.py`):** SQLite WAL undo history (`~/.mj/undo_history.db`) with per-row HMAC-SHA256 verification and tamper detection (`UndoIntegrityError`).
- **MCP SHA-256 Schema Pinning (`src/mj/mcp/bridge.py`):** Disabled by default with an empty allowlist and local transports only; pins canonical SHA-256 hashes of tool schemas and fails closed on silent mutations (`MCPSchemaMutationError`).
- **Ghost Macros (`src/mj/macros/ghost_macro.py`):** Blocks password managers, terminals, and auth windows; strips secret parameter keys and raw keystrokes; supports `dry_run()` preview and single-step deletion.

## Verifying Release Checksums (Windows)
Release builds generate `SHA256SUMS.txt` directly from the built installer via PowerShell `Get-FileHash -Algorithm SHA256` and inject the exact hash into the GitHub Release notes:

```powershell
Get-FileHash .\MJ-Windows-Setup.exe -Algorithm SHA256
```

Unsigned / self-built releases are explicitly labelled in the release notes when code-signing certificate secrets (`CSC_LINK` / `CSC_KEY_PASSWORD`) are not configured.

For full technical details, see [`docs/SECURITY-MODEL.md`](docs/SECURITY-MODEL.md).
