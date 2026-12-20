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

*Measured across all **7 live Electron processes** spawned for MJ with an isolated temp `userData` directory.*

| Metric | Measured | Budget | Status |
| --- | ---: | ---: | --- |
| Cold start (launch -> mj.html ready) | 1149.00 ms | < 2500 ms | **PASS** |
| Idle CPU (2 s window, all processes) | 0 % | < 3 % | **PASS** |
| Idle RAM (working set, all processes) | 677.3 MB | < 400 MB | **MISS** |
| Speech-end -> action-start p95 | Pending owner clips | < 1500 ms | **PENDING** |

- **Action-route latency (50 EN/HI/Hinglish samples):** p50 = `0.030 ms (< 0.1 ms)`, p95 = `0.47 ms`

## 2. Real Electron E2E Verification (`scripts/e2e-electron.js`)

- **Mode:** `real-electron` (`bootedMain: true`, renderer errors: `0`) · **Summary:** **6/6 PASS**

| Check | Scope | Status |
| --- | --- | --- |
| Dashboard, Bar, and Overlay load cleanly in Electron | `electron-main-ipc` | **PASS** |
| Ctrl+K command palette opens, filters, and closes | `electron-ui` | **PASS** |
| Tasks / Plan view and Dry-run preview render | `electron-ui` | **PASS** |
| History / Action Log renders entries | `electron-ui` | **PASS** |
| Stop button triggers cancel cleanly | `electron-main-ipc` | **PASS** |
| Safety gate blocks unconfirmed shutdown/delete/send until 'yes, confirm' | `electron-main-ipc` | **PASS** |

## 3. Real Electron Click-Grounding Accuracy (`scripts/click-accuracy-real.js`)

*Real Chromium `BrowserWindow` DOM `getBoundingClientRect()` + `click-grounding` round-trip + `document.elementFromPoint()` hit test across 12 target controls per scale factor.*

- **Overall:** **48/48 (100.0%)**

| Scale Factor | Measured DPR | Hits / Total | Accuracy | Max Error |
| ---: | ---: | ---: | ---: | ---: |
| 1× | 1.25 | 12/12 | 100.0% | 0.536 px |
| 1.25× | 1.5625 | 12/12 | 100.0% | 0.699 px |
| 1.5× | 1.875 | 12/12 | 100.0% | 0.600 px |
| 2× | 2.5 | 12/12 | 100.0% | 0.758 px |

## 4. Synthetic Multi-Monitor Offset Harness (`scripts/click-accuracy-harness.js`)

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

## 6. Held-Out Freeze & Router Snapshot

- **Held-out freeze (`scripts/check-heldout-freeze.js`):** **PASS** (`heldout_set_v2 freeze: ok`)
- **Checked-in router snapshot (`2026-12-19`, `benchmarks/heldout_set_v2.json (210 frozen unseen phrases)`):** 7/177 (4%) trigger recall, 0/33 (0%) false match, p50 = `0.090 ms (< 0.1 ms)`, p95 = `1.44 ms`.

## 7. Real-Speech WER (`npm run bench:wer`)

- **Status:** **PENDING** — awaits owner's 30 recorded English / Hindi / Hinglish clips (`node scripts/record-wer-clips.js`).

## Platform Verification Status

- **Windows 11 (x64):** Active development & live Electron measurement host.
- **Windows 10 (x64):** **Untested**.
- **macOS (Apple Silicon / Intel):** **Untested**.
- **Linux (x64):** **Untested**.
