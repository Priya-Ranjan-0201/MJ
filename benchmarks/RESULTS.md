# MJ Benchmark Results

> Generated directly by `node scripts/gen-benchmarks-md.js` (`npm run bench:results`). Every number below is measured on the host machine or read verbatim from a checked-in snapshot — no fabricated figures.

## Test Environment

| Field | Value |
| --- | --- |
| **Version** | `v0.9.0-beta` |
| **Date (UTC)** | `2026-12-20T22:34:41.725Z` (2026-12-20) |
| **OS** | Windows_NT 10.0.26300 (win32 x64) |
| **CPU** | AMD Ryzen 7 7445HS w/ Radeon 740M Graphics (12 logical cores) |
| **RAM** | 15.2 GB total (4.8 GB free at run time) |
| **Node.js** | `v26.15.0` |

## Dev / Synthetic vs Held-Out Separation

| Suite | Category | Source | Purpose |
| --- | --- | --- | --- |
| **Click-grounding harness** | Dev / synthetic | `scripts/click-accuracy-harness.js` | Tests DPI scaling (100%–200%) & multi-monitor offset math on synthetic UIA + OCR targets. |
| **Node micro-budget** | Dev / local runtime | `scripts/perf-budget.js` | Measures cold module load, CLI slice heap, `buildScreenState()`, and safety+intent loop latency. |
| **Held-out v2 freeze guard** | Held-out (frozen) | `benchmarks/heldout_set_v2.json` | Verifies SHA-256 integrity of the 210 unseen phrases and ensures zero verbatim leakage into router code. |
| **Real-speech WER** | Held-out (audio) | `npm run bench:wer` | **Pending** owner's 30 recorded English / Hindi / Hinglish clips (`scripts/record-wer-clips.js`). |

## 1. Held-Out Freeze Integrity (`scripts/check-heldout-freeze.js`)

- **Status:** PASS (exit `0`)
- **Output:** `heldout_set_v2 freeze: ok`

## 2. Click-Grounding Accuracy Harness (`scripts/click-accuracy-harness.js`)

*Synthetic UIA + OCR targets verifying logical-to-physical DPI conversion within `<= 1 px`. Does not replace live desktop vision testing.*

- **Status:** PASS (exit `0`) · **Overall:** **48/48 (100.0%)**

| Monitor Configuration | Hits / Total | Accuracy |
| --- | ---: | ---: |
| 100% primary | 8/8 | 100.0% |
| 125% primary | 8/8 | 100.0% |
| 150% primary | 8/8 | 100.0% |
| 200% primary | 8/8 | 100.0% |
| 125% right monitor | 8/8 | 100.0% |
| 150% left monitor (-offset) | 8/8 | 100.0% |

## 3. Performance Micro-Budgets (`scripts/perf-budget.js`)

*Measured inside local Node process (`v26.15.0`). Sub-millisecond timings under `0.1 ms` are shown explicitly rather than rounded to zero.*

- **CLI Status:** PASS (exit `0`)

| Metric | Measured | Budget | Status |
| --- | ---: | ---: | --- |
| Agent modules load | 5.58 ms | <= 250 ms | PASS |
| Heap used (CLI slice) | 5.91 MB | <= 128 MB | PASS |
| buildScreenState() | 2.09 ms | <= 15 ms | PASS |
| Safety+intent avg | 0.017 ms (< 0.1 ms) | <= 5 ms | PASS |

## 4. Checked-In Held-Out v2 Router Snapshot (`benchmarks/mj_router_heldout_v2.json`)

*Snapshot recorded on `2026-12-19` on `benchmarks/heldout_set_v2.json (210 frozen unseen phrases)`. Measures whether the local router fires vs escalates to AI; semantic intent accuracy requires matching slot targets too.*

| Metric | Value |
| --- | ---: |
| Total unseen phrases | 210 |
| Positive matched (trigger recall) | 7 / 177 (4%) |
| Negative false matches | 0 / 33 (0%) |
| Route latency p50 | 0.090 ms (< 0.1 ms) |
| Route latency p95 | 1.44 ms |

## 5. Real-Speech WER (`npm run bench:wer`)

- **Status:** **PENDING** — real spoken English, Hindi, and Hinglish Word Error Rate has not yet been measured.
- **How to run once recorded:** Record the 30 owner clips with `node scripts/record-wer-clips.js`, then execute `npm run bench:wer`.

## Platform Verification Status

- **Windows 11 (x64):** Active development & local measurement host.
- **Windows 10 (x64):** **Untested**.
- **macOS (Apple Silicon / Intel):** **Untested**.
- **Linux (x64):** **Untested**.
