# MJ Voice Agent v2.0.0 — Publish & Outside-In Verification Report

- **Date:** 2026-12-20
- **Repository:** `https://github.com/Priya-Ranjan-0201/MJ`
- **Account:** `Priya-Ranjan-0201`
- **Owner Authorization:** Explicit request in chat (`"in these repo upload you new project by removing the older one"` → `"publish it"`). Gate 1 remains honestly recorded as attributed MIT fork without separate written permission ([PERMISSION.md](../PERMISSION.md)).
- **Merge Method:** Respected `main` branch protection ruleset (*"Changes must be made through a pull request"*). Pushed `release/v2.0.0`, opened **[PR #5](https://github.com/Priya-Ranjan-0201/MJ/pull/5)**, squash-merged into `main` cleanly (`0` force-push), deleted `release/v2.0.0`.

## Outside-In Public Verification (Unauthenticated GitHub API)

| Check | Status | Verified Result |
|---|---|---|
| Repository URL & Visibility | **PASS** | `https://github.com/Priya-Ranjan-0201/MJ` (`public`, `private: false`) |
| Description | **PASS** | `"Local-first voice & screen agent for Windows 11. English, Hindi & Hinglish with Ollama. MIT."` |
| Homepage | **PASS** | `https://github.com/Priya-Ranjan-0201/MJ/releases` |
| Topics (stale removed) | **PASS** | Removed `python`, `faster-whisper`, `skydive`, `skydive-alternative`, `macos`; kept accurate topics (`voice-assistant`, `ai-agent`, `ollama`, `local-llm`, `desktop-automation`, `windows`, `hindi`, `hinglish`, `open-source`, `electron`, `accessibility`, `computer-use`, `mcp`, `speech-to-text`, `whisper`) |
| License shown by GitHub | **PASS** | `MIT (MIT License)` |
| Issues & Discussions | **PASS** | `has_issues: true`, `has_discussions: true` |
| Labels | **PASS** | `good first issue`, `help wanted`, `bug`, `hindi`, `hinglish`, `windows`, `macos`, `ollama` (Chocolate truffle colors) |
| Old v1.x files removed from `main` | **PASS** | `pyproject.toml`: removed · `src/`: removed · `28` clean v2.0.0 root entries live |
| `v2.0.0` Draft Release | **PASS** | `isDraft: true`, `name: "MJ Voice Agent v2.0.0"` |
| Installer asset digest | **PASS** | `MJ-2.0.0-win-x64-Setup.exe` (`128,271,417` bytes) · `sha256:d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3` (**matches local bit-for-bit**) |
| `SHA256SUMS.txt` asset | **PASS** | `94` bytes, `state: "uploaded"` |
| `gitleaks v8.30.1` scan | **PASS** | `0` real secrets (1 upstream mock fixture: `test/deepseek.test.js:175`) |

## Remaining Owner UI Steps (CLI Cannot Do)
1. **Upload Social Preview image:** GitHub → Settings → General → Social preview → upload `branding/` social preview (`1280×640`).
2. **Publish Draft Release (when ready):** Review the `v2.0.0` draft release on GitHub and click **Publish release** (or ask me to run `gh release edit v2.0.0 --draft=false`).
3. **Optional clean-up:** Decide whether to archive/delete the old `v0.1.0-beta` pre-release tag and add a short demo GIF (< 20s) + light/dark screenshots.
4. **Launch personally:** Share posts from [LAUNCH_POSTS.md](../launch/LAUNCH_POSTS.md) one at a time.
