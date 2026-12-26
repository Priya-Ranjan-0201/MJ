---
last-verified: 2026-12-26
---

# External Security Audit Status (`SECURITY-AUDIT-STATUS.md`)

**No third-party security audit has been performed as of 2026-12-26.**

## Planned External Audit Scope
1. **Desktop & IPC hardening:** Electron `contextIsolation`, `sandbox`, CSP, trusted-sender IPC validation, and `UNTRUSTED_ORIGIN_SOURCES` enforcement.
2. **Prompt-injection & Intent Firewall (R5, R6, R11):** Syntactic sanitization, semantic classification, Router Starvation resistance, and Tier 3 action firewall override semantics.
3. **Voice-specific audit scope (R4):** Speaker-verification Equal Error Rate (EER) under **replay attacks**, **TTS-clone attacks**, and **RVC voice-conversion attacks** — not just text prompt injection.
4. **Tamper-evident consent ledger (R7, R8, R9, R10, R12):** MMR inclusion proofs, tail-truncation detection, and external witness anchoring.
5. **Reversible recovery & compensation (R1, R2):** Ensuring irreversible boundaries are never silently undone and `CompensationPatch` derives strictly from committed action history.

To report a vulnerability privately, follow [`SECURITY.md`](SECURITY.md) (90-day coordinated disclosure window).
