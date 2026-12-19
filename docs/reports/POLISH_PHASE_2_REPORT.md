# Polish Phase 2 Report — QA Matrix, Architecture, Audit & Build Verification

- **Date:** 2026-12-20
- **Branch:** `mj/brand-and-router` (local only — NOT pushed, tagged, or released)
- **Installer:** `MJ-2.0.0-win-x64-Setup.exe` (`122.33 MB`, `SHA-256: d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3`)
- **Machine:** HP Victus 15-fb3xxx · AMD Ryzen 7 7445HS · NVIDIA RTX 3050 6GB · 15.2 GB RAM · Windows 11 (`10.0.26300.0`)

## Deliverables
- [QA_MATRIX.md](../QA_MATRIX.md) — full scenario-by-scenario matrix with honest `PASS` / `OPEN` / `UNTESTED` / `INFO` status.
- [ARCHITECTURE.md](../ARCHITECTURE.md) — Mermaid architecture diagram of Electron main process, windows, Smart Model Router, providers, external Safety Gate, and `safeStorage`.

## Measured Verification Results

| Check | Result |
|---|---|
| `npm test` (full repo suite) | `909` tests: **`896 pass / 11 fail / 2 skipped`** (`4.52 s`) |
| `npm audit --json` | **`0` vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`) |
| `node --check` sweep (`app/` + `scripts/`) | **`179 / 179` JS files OK**, `0` syntax errors |
| Color purity sweep (22 CSS/HTML files) | **`0` stray non-truffle hexes** |
| Dashboard DOM ID check | **`93 / 93` IDs verified** |
| Bundle sizes | `app/=1.39 MB`, `assets/=2.08 MB`, `Setup.exe=122.33 MB` |
| Cold launch to main window ready | **`1519 ms`** (`PID 19080`) |
| Idle total WorkingSet (5 Electron processes) | **`457.2 MB`** |
| `gitleaks` on PATH | Not installed on PATH in this shell (`OPEN` for Phase 4 gate 4) |

### Honest Breakdown of the 11 Upstream Test Fails
- **9 fails (P2):** Upstream Jiwa v0.8.0 tests asserting deleted/missing upstream `docs/` files (`costs.test.js`, `demo.test.js`, `design.test.js`, `desktop-demo.test.js`, `language-guides.test.js`).
- **2 fails (INFO — intentional safety hardening):** `test/desktop-tasks.test.js:135,150` assert that `reviewMode="never"` skips confirmation on `send`/`delete`. MJ intentionally keeps `pay`, `delete`, `send`, `run`, and `agree` **always asking** even in Full Permission mode.

## Open / Untested Items (Owner or Hardware Needed)
- Clean **uninstall** check on Windows 11.
- Clean **Windows 10** install (`UNTESTED` — no Win 10 VM/PC).
- **macOS** and **Linux** runtime builds (`UNTESTED` — experimental).
- 30 real spoken clips (quiet/noisy EN/HI/Hinglish) for WER measurement.
- Physical room noise wake-word false-trigger/hr test + speaker echo test.
- Multi-monitor & 200% scaling visual walk.
- 8-hour idle soak test, sleep/wake recovery, and network switch test.
- `gitleaks` secret scan before Phase 4 publishing.
