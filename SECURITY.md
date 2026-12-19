# Security Policy — DOOM DOOM 2.0

DOOM DOOM 2.0 can see your screen and control your mouse and keyboard.

## Reporting a Vulnerability
Please report vulnerabilities privately via GitHub **Private Security Advisories** once `Priya-Ranjan-0201/Doom-Doom-2` is live. Do **not** open a public issue for unpatched security bugs.

## Current Safeguards (Session 1 Baseline)
- API keys are stored encrypted via OS secure storage (`safeStorage`) and never committed to git.
- Analytics are **hard-disabled** (upstream GA4 measurement ID removed; `allowed()` returns `false` unless `DOOM_GA4_ID` is explicitly supplied).
- **Note (Session 3 / Phase 4 pending):** The upstream Jiwa base still defaults `reviewMode` to `"never"` (hands-free) until Phase 4 ports DOOM DOOM 1.x's strict **default-ON Safety Gate** (`safe` / `careful` / `dangerous` / `blocked`, Romanized Hinglish risk keywords, and attack suite). Until Phase 4 lands, keep **Connections → Approvals** set to review actions if testing on real accounts.
