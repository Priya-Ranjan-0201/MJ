# Polish Phase 1 Report — Local Ollama Integration

- **Date:** 2026-12-20
- **Branch:** `mj/brand-and-router` (local only — NOT pushed, tagged, or released)
- **Ollama Client Version Checked:** `0.40.22` (`http://localhost:11434`)
- **Live Model Tested:** `qwen2.5vl:7b` (`5.56 GB`, `vision`, `family=qwen25vl`)

## What Was Built

1. **Upgraded Ollama REST client ([ollama.js](../../app/router/ollama.js))**
   - Uses official Ollama endpoints: `/api/version`, `/api/tags`, `/api/ps`, `/api/show`, `/api/chat`, `/api/pull`.
   - `checkDetailedStatus()` returns all 4 required states: `not_installed`, `installed_not_running`, `running_no_models`, `running_with_models`, with actionable next steps.
   - `friendlyOllamaError()` maps every failure mode without raw stack traces: `not_running`, `model_not_found`, `out_of_memory`, `timeout`, `bad_response`, `port_in_use`, `remote_blocked`.
   - `testConnection()` sends a tiny streaming `/api/chat` probe and measures real **time to first token (`ttftMs`)**.
   - `pullModel()` streams NDJSON progress and supports cancellation via `AbortSignal`. Never auto-downloads.
   - `checkLibraryModel()` verifies recommended names against `https://ollama.com/library/<name>` on user-initiated Refresh (offline-safe).
   - Remote hosts remain blocked unless explicitly allowed (`allowRemote: true`).

2. **Hardware-tier Recommendations ([model-recommendations.json](../../config/model-recommendations.json))**
   - Curated `low`, `medium`, and `high` tiers (3–5 models each) with size, role, capabilities, languages (`en`, `hi`, `hinglish`), and license.

3. **Registry & Router ([registry.js](../../app/router/registry.js), [router.js](../../app/router/router.js))**
   - `discoverFromOllama()` stores `family` and `sizeGB`.
   - Enforces `local-only`, `ask-before-cloud`, and `cloud-allowed` privacy modes; strips model-supplied `risk` / `approved` flags; RAM headroom check; circuit breaker + fallback.

4. **Connections → Local models (Ollama) UI ([jiwa.html](../../app/jiwa.html), [jiwa-view.js](../../app/jiwa-view.js), [jiwa.css](../../app/jiwa.css), [jiwa.js](../../app/jiwa.js), [main.js](../../app/main.js))**
   - Shows live 4-state badge + next step (`Install Ollama` link / `Start Ollama` hint / `Download` list).
   - Privacy mode selector (`Local-only`, `Ask first`, `Cloud OK`).
   - Installed models list (name, size GB, Vision/Text pill, family, `Loaded` badge).
   - Auto-refresh every 30 s while **Connections** is open + manual **Refresh** button.
   - Host/port field with non-local warning banner + **Test connection** (shows real TTFT).
   - Click-to-download recommendations with live progress bar + **Cancel** button.

5. **CLI & Live Check ([mj-models.js](../../scripts/mj-models.js), [OLLAMA_CHECK.md](./OLLAMA_CHECK.md))**
   - Ran `node scripts/mj-models.js check` against real Ollama `v0.40.22` + `qwen2.5vl:7b`.
   - **8 / 8 checks PASSED** (warm streaming TTFT `254.4 ms`, vision identified `64×64` `#C05800` PNG as `"Orange."` in `3640.4 ms`, `keep_alive` kept model in `/api/ps`, `local-only` blocked cloud, fallback recovered).
   - First run caught a real bug: `16×16` PNG triggered HTTP 400 from Qwen2.5-VL (minimum `28×28`); upgraded to `64×64` PNG and re-verified.

## Test Output

- `node --test test/router.test.js test/palette.test.js test/no-old-names.test.js` → **11 pass / 0 fail / 0 skipped** (`218 ms`), including a real `node:http` fake Ollama server covering all 4 states, streaming chat, pull progress, `model_not_found`, `out_of_memory`, `bad_response`, `port_in_use`, `timeout`, and `remote_blocked`.
- `node --check` passed on all modified JS files.
- Dashboard DOM ID check: **93 / 93 IDs verified**, 0 missing.

## Router vs Single Model Comparison ([bench-router-compare.js](../../scripts/bench-router-compare.js))

> Note: Routing overhead is real wall-clock measurement. Inference latencies (`1850 ms` for 7B VLM, `480 ms` for 3B text) are representative modeled figures (`docs/reports/router-compare.json`); live `qwen2.5vl:7b` streaming TTFT on this laptop was measured at `254.4 ms` warm.

| Language | N | Single Model p50 / p95 (ms) | Router p50 / p95 (ms) | Route Overhead p50 / p95 (ms) |
|---|---:|---:|---:|---:|
| en | 50 | 1850 / 1850 | 1.5 / 1850.01 | 0 / 0.01 |
| hi | 50 | 1850 / 1850 | 1.5 / 1850 | 0 / 0 |
| hinglish | 50 | 1850 / 1850 | 1.5 / 1850 | 0 / 0 |

## Open / Untested
- Multi-model live switching with a second downloaded local model (e.g. `qwen2.5:3b`) — only `qwen2.5vl:7b` is currently installed on disk.
- Pull-to-disk end-to-end against `ollama.com` (tested via mock HTTP server to avoid multi-GB automatic downloads).
- macOS and Linux runtime checks (**untested**).
- Note: `MJ.exe` has NOT yet been rebuilt for Phase 1 UI changes (will rebuild after Phase 2 polish or on request).
