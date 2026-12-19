# MJ Ollama Live Check

- Date: 2026-12-19T22:38:04.429Z
- Host: `http://localhost:11434`
- OS: Windows_NT 10.0.26300 (x64)
- RAM: 15.2 GB
- CPUs: 12 × AMD Ryzen 7 7445HS w/ Radeon 740M Graphics     

| Check | Status | Details |
|---|---|---|
| 1. Server reachable | PASS | Ollama v0.40.22 (running_with_models) |
| 2. Models listed | PASS | qwen2.5vl:7b (5.56 GB, vision, family=qwen25vl) |
| 3. Chat works | PASS | `qwen2.5vl:7b` in 10423 ms → "OK" |
| 4. Streaming works | PASS | `qwen2.5vl:7b` TTFT=254.4 ms, total=2006.3 ms, chunks=16 |
| 5. Vision works | PASS | `qwen2.5vl:7b` TTFT=3640.4 ms → "Orange." |
| 6. keep_alive works | PASS | `qwen2.5vl:7b` loaded in memory (expires_at=2026-12-20T04:13:20.8783008+05:30) |
| 7. local-only blocks cloud | PASS | 0 cloud calls in local-only mode |
| 8. Fallback works | PASS | Recovered via `ollama:backup:ok` after 1 failure |

Result: ALL APPLICABLE CHECKS PASSED

## Machine Details
- Laptop: HP Victus 15-fb3xxx
- CPU: AMD Ryzen 7 7445HS (6 cores / 12 threads)
- GPU: NVIDIA GeForce RTX 3050 6GB Laptop GPU + AMD Radeon 740M
- RAM: 15.2 GB
- OS: Windows 11 (10.0.26300.0)
- Ollama models dir: \D:\OllamaModels\`n
