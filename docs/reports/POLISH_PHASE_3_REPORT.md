# Polish Phase 3 Report — README, Hindi README, Docs & Templates

- **Date:** 2026-12-20
- **Branch:** `mj/brand-and-router` (local only — NOT pushed, tagged, or released)

## Deliverables Created / Updated
- [README.md](../../README.md) — Centered Chocolate truffle logo, badges backed by real measurements, Windows 11 download table + SHA-256 + SmartScreen note, 4-step setup (with exact Ollama steps), EN/HI/Hinglish commands table, models & privacy modes table, measured speed/accuracy table, safety/privacy summary, sourced comparison table, troubleshooting FAQ, roadmap, build from source, and **credits for the upstream project, Opensky, and Freefall near the top and end**.
- [README.hi.md](../../README.hi.md) — Natural Hindi README.
- [GUIDE.md](../../GUIDE.md) — Full user guide covering installation, Ollama setup, privacy modes, Full vs Half permission, dashboard sections, and troubleshooting.
- [CLAIMS_CHECK.md](../CLAIMS_CHECK.md) — Maps every factual claim in `README.md` / `README.hi.md` to its evidence file.
- [release-notes-2.0.0.md](../release-notes-2.0.0.md) — Release notes for `v2.0.0` (with unsigned SmartScreen warning, `Get-FileHash` verification, honest platform status, and open items).
- GitHub templates:
  - [.github/ISSUE_TEMPLATE/feature_request.yml](../../.github/ISSUE_TEMPLATE/feature_request.yml)
  - [.github/ISSUE_TEMPLATE/language_pack.yml](../../.github/ISSUE_TEMPLATE/language_pack.yml)
  - [.github/ISSUE_TEMPLATE/model_request.yml](../../.github/ISSUE_TEMPLATE/model_request.yml)
  - [.github/PULL_REQUEST_TEMPLATE.md](../../.github/PULL_REQUEST_TEMPLATE.md)
- Fixed leftover `DoomDoom-${version}-linux-x64` artifact name in [package.json](../../package.json#L23) → `MJ-${version}-linux-x64`.

## Verification Results
- **Relative link & image alt-text checker:** **`37` checked, `0` broken links, `0` images missing alt text**.
- **Palette & branding tests (`test/palette.test.js`, `test/no-old-names.test.js`):** **`4 pass / 0 fail`**.
- Note: Existing `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, `docs/MODEL_ROUTING.md`, and `docs/PLATFORMS.md` were kept intact.

## Open (Not Fabricated)
- Short demo GIF (< 20s) and light/dark screenshots from the final release build are pending capture.
- GitHub rendering preview on desktop/mobile will be checked once the owner approves creating/pushing a repository in Phase 5.
