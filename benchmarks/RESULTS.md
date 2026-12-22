# MJ Benchmark Results

> Generated directly by `node scripts/gen-benchmarks-md.js` (`npm run bench:results`). Every number below is freshly measured on this host machine or read verbatim from a checked-in snapshot — no fabricated figures, and budgets that miss are honestly marked **MISS**.

## Test Environment

| Field | Value |
| --- | --- |
| **Version** | `v0.9.0-beta` |
| **Date (UTC)** | `2026-12-20T22:48:23.479Z` (2026-12-20) |
| **OS** | Windows_NT 10.0.26300 (win32 x64) |
| **CPU** | AMD Ryzen 7 7445HS w/ Radeon 740M Graphics (12 logical cores) |
| **RAM** | 15.2 GB total (4.4 GB free at run time) |
| **Node.js** | `v26.15.0` |
| **Electron** | `45.7.0` |

## 1. Live Electron Performance Budgets (`scripts/perf-budget.js --live`)

*Measured across all **5 live Electron processes** spawned for MJ with an isolated temp `userData` directory (Phase 32 lazy-created `overlay` and `pulse` windows + lazy-loaded voice/agent bridges + disabled unused Chromium features, reduced from **7 processes / 677.3 MB**).*

| Metric | Measured | Budget | Status |
| --- | ---: | ---: | --- |
| Cold start (launch -> mj.html ready) | 1152.00 ms | < 2500 ms | **PASS** |
| Idle CPU (2 s window, all processes) | 2.16 % | < 3 % | **PASS** |
| Idle RAM (working set, all processes) | 513.0 MB | < 400 MB | **MISS** *(−164.3 MB vs 677.3 MB baseline)* |
| Speech-end -> action-start p95 | Pending owner clips | < 1500 ms | **PENDING** |

- **Action-route latency (50 EN/HI/Hinglish samples):** p50 = `0.058 ms (< 0.1 ms)`, p95 = `0.96 ms`
- **Per-process RAM profile (5 live processes, `507.8 MB` WS / `317.4 MB` private):** GPU `157.9 MB`, Browser `121.6 MB`, `mj.html` `100.8 MB`, `bar.html` `78.1 MB`, Network Service `49.4 MB`.
- **Other GPU flags profiled (not enabled by default for stability/transparency):** `--in-process-gpu` (`4` procs, `411.5 MB` WS / `277.4 MB` private — merges GPU crashes into Browser process); `app.disableHardwareAcceleration()` (`5` procs, `451.4 MB` WS / `150.4 MB` private — software rendering risk on transparent windows).

## 2. Real Electron E2E Verification (`scripts/e2e-electron.js` & `scripts/e2e-writing-flow.js`)

- **Core E2E (`scripts/e2e-electron.js`):** `real-electron` (`bootedMain: true`, renderer errors: `0`) · **6/6 PASS** (including live renderer → IPC round-trip: `toolCount: 19`, `reviewBlocked: true`, `runToolBlocked: true`, `execActionBlocked: true`, `pluginBlocked: true`, `sttFound: true`, `faster-whisper`).
- **Writing flow E2E (`scripts/e2e-writing-flow.js`):** **PASS (6/6 steps)** — `dictate → read back → weak confirmation rejected → send blocked (dom sentCount=0) → "yes, confirm" → sent (dom sentCount=1)`.

| Check | Scope | Status |
| --- | --- | --- |
| Dashboard, Bar, and Overlay load cleanly in Electron | `electron-main-ipc` | **PASS** |
| Ctrl+K command palette opens, filters, and closes | `electron-ui` | **PASS** |
| Tasks / Plan view and Dry-run preview render | `electron-ui` | **PASS** |
| History / Action Log renders entries | `electron-ui` | **PASS** |
| Stop button triggers cancel cleanly | `electron-main-ipc` | **PASS** |
| Safety gate blocks unconfirmed shutdown/delete/send until 'yes, confirm' | `electron-main-ipc` | **PASS** |
| Writing flow: dictate → read back → voice confirm → send (local DOM test page) | `electron-main-ipc` | **PASS** |

## 3. Real-App Windows UIA Click Accuracy (`scripts/click-accuracy-apps.js`)

*Measured live on Windows 11 (`10.0.26300`, x64) using `System.Windows.Automation` + `SetForegroundWindow` + `FromPoint` verification across 4 real apps (`0` skipped). Every failure is listed explicitly.*

| App | Hits / Total | Accuracy | Status | Failures |
| --- | ---: | ---: | --- | --- |
| File Explorer (`CabinetWClass`) | 8/12 | 66.7% | **PARTIAL** | 4× `"Filter dropdown"` (Button) → `disambiguate` (refused to guess duplicate label) |
| Notepad | 12/12 | 100.0% | **PASS** | None |
| Settings (`ApplicationFrameWindow`) | 10/10 | 100.0% | **PASS** | None |
| Browser *(local Chromium test page harness, 1×–2×)* | 48/48 | 100.0% | **PASS** | None |
| **Combined (4 apps tested, 0 skipped)** | **78/82** | **95.1%** | — | 4 duplicate-label disambiguations in File Explorer |

## 4. Harness Numbers (Local Chromium & Synthetic Offset Math)

*The tables below are **harness numbers** verifying coordinate math inside controlled test fixtures — not arbitrary third-party web pages.*

### 4a. Local Chromium DOM Harness (`scripts/click-accuracy-real.js`)

- **Overall:** **48/48 (100.0%)**

| Scale Factor | Measured DPR | Hits / Total | Accuracy | Max Error |
| ---: | ---: | ---: | ---: | ---: |
| 1× | 1.25 | 12/12 | 100.0% | 0.536 px |
| 1.25× | 1.5625 | 12/12 | 100.0% | 0.699 px |
| 1.5× | 1.875 | 12/12 | 100.0% | 0.600 px |
| 2× | 2.5 | 12/12 | 100.0% | 0.758 px |

### 4b. Synthetic Multi-Monitor Offset Harness (`scripts/click-accuracy-harness.js`)

*Synthetic UIA + OCR targets checking logical-to-physical DPI math including negative left-monitor offsets. Complements the real Chromium test above.*

- **Status:** PASS · **Overall:** **48/48 (100.0%)**

| Monitor Configuration | Hits / Total | Accuracy |
| --- | ---: | ---: |
| 100% primary | 8/8 | 100.0% |
| 125% primary | 8/8 | 100.0% |
| 150% primary | 8/8 | 100.0% |
| 200% primary | 8/8 | 100.0% |
| 125% right monitor | 8/8 | 100.0% |
| 150% left monitor (-offset) | 8/8 | 100.0% |

## 5. CLI Micro-Budget Slice (`scripts/perf-budget.js`)

| Metric | Measured | Budget | Status |
| --- | ---: | ---: | --- |
| Agent modules load | 8.61 ms | <= 250 ms | **PASS** |
| Heap used (CLI slice) | 6.78 MB | <= 128 MB | **PASS** |
| buildScreenState() | 2.44 ms | <= 15 ms | **PASS** |
| Safety+intent avg | 0.015 ms (< 0.1 ms) | <= 5 ms | **PASS** |

## 6. Held-Out Hygiene & Router Snapshot (`text-only`)

> **Important (Held-Out Hygiene):** `heldout_set_v3.json`, `heldout_set_v4.json`, and `heldout_set_v5.json` were consulted during code fixes and are now formally classified as **DEVELOPMENT** sets — not unseen held-out benchmarks.

| Dataset | Role | Label | n | Accuracy | False Matches | Irreversible Block | p50 / p95 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `DEV_SET` | Development | `text-only` | 367 | `367/367` (`100.0%`) | `0` (`0.0%`) | `36/36` (`100.0%`) | `0.090` / `0.802 ms` |
| `heldout_set_v3.json` | **Development** *(reclassified)* | `text-only` | 165 | Historical snapshot | — | `18/18` (`100.0%`) | — |
| `heldout_set_v4.json` | **Development** *(reclassified)* | `text-only` | 210 | `208/210` (`99.0%`) | `0` (`0.0%`) | `21/21` (`100.0%`) | `0.071` / `0.654 ms` |
| `heldout_set_v5.json` | **Development** *(reclassified)* | `text-only` | 210 | `204/210` (`97.1%`) | `0` (`0.0%`) | `21/21` (`100.0%`) | `0.088` / `0.529 ms` |
| **`benchmarks/owner_commands.txt`** | **True Frozen Held-Out** | `text-only` | — | **PENDING** *(owner file not yet provided)* | — | — | — |

- **Remaining `v5` false matches:** **`0` (`0.0%`)** — the prior Hindi temporal-noun false positive (`"अच्छा लैपटॉप चुनते समय क्या देखें"`) was resolved by the general `(?:ते|ने|के)\s+(?:समय|वक्त)` rule.
- **Held-out freeze (`scripts/check-heldout-freeze.js`):** **PASS** (`heldout_set_v2 freeze: ok`).
- **Checked-in router snapshot (`2026-12-19`, `benchmarks/heldout_set_v2.json`):** 7/177 (4%) trigger recall, 0/33 (0%) false match, p50 = `0.090 ms (< 0.1 ms)`, p95 = `1.44 ms`.

## 7. Real-Speech WER (`npm run bench:wer`)

- **Status:** **PENDING** — awaits owner's 30 recorded English / Hindi / Hinglish clips (`node scripts/record-wer-clips.js`).

## Platform Verification Status

- **Windows 11 (x64):** Active development & live Electron measurement host.
- **Windows 10 (x64):** **Untested**.
- **macOS (Apple Silicon / Intel):** **Untested**.
- **Linux (x64):** **Untested**.
