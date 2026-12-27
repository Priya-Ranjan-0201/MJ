# Contributing to MJ

MJ is maintained by **Priya Ranjan** and distributed under the MIT License. See [`LICENSE`](LICENSE) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for attribution notices.

## Rules
1. **Never weaken the safety gate:** `app/controls/doom-safety.js`, `app/controls/guard.js`, and `src/mj/safety/permission_gate.py` must keep high-impact actions (`pay`, `delete`, `send`, `run`, `agree`) and `TIER_2` actions confirmed with explicit boolean `True` even in hands-free mode.
2. **Preserve v3.0 isolation invariants:** Keep `shell: false` and explicit argument arrays in `app/agent/python-security-bridge.js`, enforce loopback-only Ollama/IPC endpoints (`127.0.0.1` / `localhost` / `::1`), and never pass tainted `ReaderOutput` into `PrivilegedPlanner`.
3. **Never tune against frozen benchmarks:** `benchmarks/heldout_set_v2.json` is SHA-256 frozen (`node scripts/check-heldout-freeze.js`).
4. **Keep notices intact:** Preserve all copyright and license notices in `LICENSE` and `THIRD_PARTY_NOTICES.md`.
5. **No secrets or personal paths:** Run lint and tests for both Node and Python before opening a PR.

## Local Checks
```bash
npm ci
npm run lint
node scripts/check-heldout-freeze.js
npm test
node --test test/python-security-bridge.test.js

# Python v3.0 modular suite (Python 3.12+)
ruff check src/mj tests
pytest -v
```
