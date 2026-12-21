# Contributing to MJ

MJ is maintained by **Priya Ranjan** and distributed under the MIT License. See [`LICENSE`](LICENSE) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for attribution notices.

## Rules
1. **Never weaken the safety gate:** `app/controls/doom-safety.js` and `app/controls/guard.js` must keep high-impact actions (`pay`, `delete`, `send`, `run`, `agree`) confirmed even in hands-free mode.
2. **Never tune against frozen benchmarks:** `benchmarks/heldout_set_v2.json` is SHA-256 frozen (`node scripts/check-heldout-freeze.js`).
3. **Keep notices intact:** Preserve all copyright and license notices in `LICENSE` and `THIRD_PARTY_NOTICES.md`.
4. **No secrets or personal paths:** Run `npm run lint` and `npm test` before opening a PR.

## Local Checks
```bash
npm ci
npm run lint
node scripts/check-heldout-freeze.js
npm test
```
