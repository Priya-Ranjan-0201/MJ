# Contributing to DOOM DOOM 2.0

DOOM DOOM 2.0 is maintained by **Priya Ranjan**, built on [**Jiwa**](https://github.com/AryaBandhu/jiwa) (MIT) and **Opensky** (MIT).

## Rules
1. **Shared fixes go upstream:** Improvements to generic Jiwa/Opensky features should be offered cleanly as PRs upstream when applicable.
2. **Never weaken the safety gate:** `app/controls/doom-safety.js` and `app/controls/guard.js` must keep high-impact actions confirmed even in hands-free mode.
3. **Never tune against frozen benchmarks:** `benchmarks/doom/heldout_set_v2.json` is SHA-256 frozen (`node scripts/check-heldout-freeze.js`).
4. **No secrets or personal paths:** Run `gitleaks` and `node --test` before opening a PR.

## Local Checks
```bash
npm ci
node scripts/check-heldout-freeze.js
node --test test/doom-safety-attacks.test.js test/phase4-6-extras.test.js
```
