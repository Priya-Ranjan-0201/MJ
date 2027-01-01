# Decisions Log (`DECISIONS.md`)

1. **Use process-local `D:\Ollama\lib\ollama\cuda_v12` as convenience tier (c) after MJ-bundled & PATH:** Avoids downloading ~1 GB of proprietary NVIDIA CUDA DLLs while enabling RTX 3050 `float16` (`117.8 ms` avg inference). Undo: delete the `ollama_convenience` candidate block in `app/voice/stt-engine.js`.
2. **Do not bundle NVIDIA CUDA 12 DLLs inside the installer:** CUDA Toolkit EULA restricts redistribution to specific redistributables under Attachment A. Undo: obtain explicit EULA review before adding any bundler step.
3. **Keep `benchmarks/owner_commands.txt` absent & `PENDING`:** Never fabricate an owner-authored held-out benchmark. Undo: drop your own `benchmarks/owner_commands.txt` and run the scorer once.
4. **Skip downloading Whisper `small` / `medium` unattended without `hi-IN` audio:** Avoids multi-GB downloads when no `hi-IN` SAPI voice or owner clips exist yet; `tiny`/`base` CPU & CUDA `float16` are already benchmarked. Undo: run `scripts/bench-stt-models.js` after placing clips in `benchmarks/wer-clips/`.
5. **Keep `DECISIONS.md`, `BLOCKED.md`, and `.agent-progress.md` untracked in repo root:** Keeps public git history free of internal agent tracking files while preserving full auditability locally. Undo: remove from `.git/info/exclude` if desired.
6. **Preserve existing git tags `v0.9.6-beta` and `v0.9.7-beta` (NEVER delete or move):** Both tags already exist in the repository alongside `v0.1.0-beta`..`v0.9.5-beta`, `v2.0.0`, and `v2.0.0-legacy`. Moving or deleting published/existing tags would break release history and checksum traceability.
7. **Non-destructive branch strategy (`feature/simple-background`):** All work for the current sprint happens locally on `feature/simple-background` branched from `main` @ `8b3a6b8`, with backup bundle `../mj-backup23.bundle` created beforehand. No push, tag, merge, or force-push is performed by agents. Personal untracked files (`assets/demo.*`, `assets/review/`, `benchmarks/voice-id/`, `benchmarks/wer-clips/`) are never committed.
8. **Preserve visual color baseline unchanged:** All UI inventory and layout simplification work leaves color tokens untouched so `node --test test/glass-color-baseline.test.js` continues to pass.

## 2027-01-01 — Repair Run (`fix/ledger-and-background`)
- **Ledger schema & duplicates:** Removed 3 stale duplicate ledger entries overwritten 1 minute later by newer runs of the same IDs (`first-command-latency-interactive`, `calibrate-screenshot`, `demo-recording`) and normalized `rawOutputPath`/`rawOutputSha256` entries to `artifactPath`/`artifactSha256` by regenerating fresh proof outputs on current HEAD with exact SHA-256 hashes. No hash was manually edited to make a stale file pass.
- **Lazy dashboard on `--hidden`:** Deferred `w.loadFile("ui/index.html")` behind `ensureDashboardLoaded()` inside `app/mj.js` so `--hidden` launches keep the full dashboard unloaded (no dashboard renderer loaded) until `show()` is called.
- **CI enforcement:** Added `node scripts/verify-ledger.js` to `.github/workflows/ci.yml` so any mismatch or missing artifact fails CI and the merge gate.
- **README media:** Verified both `README.md` and `README.hi.md` reference only tracked `assets/mj-dark.png` (and the GitHub Actions CI badge). Personal untracked `assets/demo.gif` / `assets/demo.mp4` are NOT referenced or committed.

## 2027-01-01 — Release `v0.9.9-beta` (`release/v0.9.9-beta`)
- **Anonymous check of `v0.9.8-beta`:** Returned `draft: false, prerelease: false`, published `2027-01-01T11:55:08Z`. Workflow `53132715582` completed with `release`, `mac`, `windows`, and `publish` all `success`. Left `v0.9.8-beta` completely untouched.
- **Release type:** Publishing `v0.9.9-beta` explicitly as a **pre-release** (`prerelease: true`, `draft: false`) after the CI workflow finishes uploading verified assets.
- **Voice-flow 60-min acoustic test:** Marked `BLOCKED` (no unattended speaker-into-mic rig); claim kept out of README.

## 2027-01-01 — Idle CPU Fix (`fix/idle-cpu`)
- **Root causes profiled (`proof/artifacts/cpu-profile.md`):** (1) `url(#mj-liquid-lens)` SVG `<feDisplacementMap>` inside `backdrop-filter` on `.mj-glass-hero`, (2) infinite `orbBreathe` animation in `styles.css`, (3) `setInterval(..., 1000)` clock DOM mutations inside a `.mj-glass` card in `liquid-widgets.js`, (4) missing `body.mj-unfocused` / `data-anim="off|reduced"` pause hooks.
- **Fixes:** Removed `url(#mj-liquid-lens)` from `backdrop-filter`, stopped idle `orbBreathe` animation, switched clock to a minute-aligned timer that skips hidden tabs, added `mjSetAnimations(full|reduced|off)` and `mjSetBatterySaver(on|off)` with `navigator.getBattery()` listener, and added regression test `test/idle-cpu-guards.test.js`.
- **Colour rule:** Zero hues added or modified (`test/glass-color-baseline.test.js` 3/3 PASS).
