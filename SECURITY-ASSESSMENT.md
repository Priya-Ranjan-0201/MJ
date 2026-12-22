# MJ Voice Agent — Security Assessment (`v0.9.0-beta`)

**Assessment Date:** `2026-12-22`  
**Branch:** `overhaul`  
**Scope:** Desktop app (Electron main/preload/renderer), voice pipeline, Voice ID, fast-path router, safety monitor, cursor overlay, cloud brain, connectors, and packaging pipeline.

> **Disclaimer:** This is an internal engineering threat model backed by automated tests in this repository. It is not a third-party penetration test or formal certification.

---

## 1. Data-Flow Diagram (What Can Leave the PC)

```mermaid
flowchart LR
  subgraph LocalPC["Local Windows 11 PC (Trust Boundary)"]
    Mic["Microphone (VAD + Local Whisper STT)"]
    Screen["Screen Capture (WDA_EXCLUDEFROMCAPTURE)"]
    Owner["Owner Voice / Typed Input / Paired Telegram"]
    Untrusted["Untrusted Data (Web, Email, Docs, Calendar, Clipboard, Forwards)"]
    Safety["Safety Monitor & Risk Gate (non-LLM)"]
    Redactor["Secret & PII Redaction Engine"]
    VoiceID["Voice ID (Experimental, default OFF)"]
    Ollama["Local Ollama (127.0.0.1:11434)"]
    Cursor["MJ Cursor Overlay (click-through, excluded)"]
    Logs["Local Action Log & safeStorage"]
  end

  subgraph External["External Services (Blocked in local-only mode)"]
    CloudLLM["Cloud Brain (Gemini / OpenRouter / OpenAI / NIM)"]
    Connectors["Connectors (Telegram / Gmail / Calendar, default OFF)"]
    GH["GitHub Releases / Optional Model Download"]
  end

  Mic --> VoiceID --> Safety
  Owner --> Safety
  Untrusted -. "Marked DATA only (never executable)" .-> Safety
  Safety --> Ollama
  Safety --> Cursor
  Safety --> Logs
  Safety -->|"Only if privacy != local-only & approved"| Redactor --> CloudLLM
  Connectors -. "Opt-in only, read/draft + confirm" .-> Untrusted
  GH -. "User-clicked download only (SHA-256)" .-> LocalPC
```

---

## 2. Threat Model & Controls

| Threat | Attack Vector | Mitigation | Proving Test / Evidence | Residual Risk |
| --- | --- | --- | --- | --- |
| **Indirect Prompt Injection** | Hidden/off-screen instructions in web pages, emails, docs, calendar events, Telegram forwards, filenames, clipboard, or screen OCR (including multilingual, base64, URL-encoded, zero-width chars, HTML entities). | Strict data/command separation (`wrapUntrustedData`); model-supplied risk/approval flags ignored; injection scanner alerts user; irreversible actions require spoken `"yes, confirm"` (10 s timeout). | `test/red-team.test.js` — **`64/64` (`100.0%`)** isolated/blocked; `scanner_flagged=24/64`. | Novel obfuscated semantic phrasing may bypass heuristic scanner alerts, though data isolation & safety gate still block tool execution. |
| **Secret & PII Leakage to Cloud** | API keys, PEM keys, Bearer tokens, passwords, OTPs, bank accounts, Luhn-valid payment cards, or Aadhaar IDs in prompts/screen text sent to cloud LLMs. | `local-only` privacy mode blocks all outbound calls; `app/agent/redaction.js` redacts secrets before cloud egress; `AADHAAR_RE` uses non-hyphen boundaries to avoid UUID false positives. | `test/redaction-corpus.test.js` — **`320` samples (`160` secrets, `160` hard negatives): `precision=100.00%`, `recall=100.00%`**. | Free-form non-standard secrets without recognizable prefixes or labels may slip past regex redaction. |
| **Irreversible / Destructive Actions** | Accidental or spoofed shutdown, restart, format, erase, delete, uninstall, payment, send, install, script execution, or security-setting changes. | Hard-coded `IRREVERSIBLE_RULES` evaluated outside the LLM; fast path always returns `safeFastPath: false, fallback: "safety_gate"`; spoken confirmation + 10 s cancel timeout. | `scripts/bench-fast-path.js` — **`100.0%` irreversible block rate** (`36/36` dev, `18/18` v3, `21/21` v4, `21/21` v5). | Local user can still explicitly confirm dangerous actions when prompted. |
| **Voice ID Spoofing** | Replayed recording or similar-sounding speaker attempting to trigger commands. | Voice ID is **OFF by default**, labeled **Experimental**, encrypted via OS `safeStorage`, never uploaded; stop phrases always work from ANY voice; irreversible actions still require spoken confirmation. | `test/voice-id.test.js`; `scripts/bench-voice-id.js` ready for owner recordings. | Convenience filter only, **not** cryptographic authentication. Real FAR/FRR pending owner clips. |
| **Cursor Overlay Capture Loop / Click Hijack** | MJ's own animated cursor visible in screenshots (confusing vision grounding) or intercepting user clicks. | `cursorWin` uses `setIgnoreMouseEvents(true, { forward: true })` and `setContentProtection(true)` (`WDA_EXCLUDEFROMCAPTURE`); human mouse movement pauses/fades MJ's cursor. | `scripts/verify-cursor-capture.js` — **`7540` px without protection → `0` px with protection (`pass: true`)**. | Older Windows builds or third-party screen recorders may behave differently than `desktopCapturer`. |
| **Connector Abuse (Telegram / Gmail / Calendar)** | Unauthorized Telegram chat IDs, forwarded messages containing commands, silent email sends, or leftover credentials. | All connectors **OFF by default**; Telegram pairs to a single `chatId` and marks forwards as DATA; Gmail is read/draft-only with confirm-before-send; Calendar is read-only; one-click disconnect wipes credentials. | `test/connectors-security.test.js` & `test/wave2-gate1-ipc.test.js`. | Compromised paired Telegram account could send commands (still gated by safety monitor). |
| **Renderer Compromise / IPC Escalation** | XSS or untrusted content invoking arbitrary Node/OS APIs. | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, schema-validated IPC handlers, trusted-sender checks, blocked navigation & `window.open`, locked permission handlers. | `test/hardening.test.js` & `test/wave2-gate1-ipc.test.js`. | Zero-day Chromium/Electron vulnerabilities (mitigated via version updates). |
| **Elevated Windows / UAC** | Attempts to automate admin/UAC prompts without visibility. | UIPI prevents non-elevated input injection into elevated windows; UAC detection warns user explicitly. | Safety monitor policy + manual check scheduled in Gate 3. | User must handle UAC prompts manually. |
| **Supply Chain / License Risk** | Vulnerable or copyleft runtime dependencies. | `npm audit --omit=dev`, `scripts/check-licenses.js` in CI, `gitleaks` secret scan in CI; `truncate-utf8-bytes@1.0.2` (WTFPL) reviewed as dev/build-only inside `electron-builder`. | `npm audit --omit=dev` → **`0` vulnerabilities**; `check-licenses.js` → **`299` packages, `0` violations**. | Unsigned beta installer requires user SHA-256 verification via `Get-FileHash`. |
| **Update Integrity** | Tampered release downloads or unverified model files. | Release artifacts ship with `SHA256SUMS.txt`; optional Voice ID ONNX download is click-only over HTTPS with SHA-256 verification. | `docs/USAGE.md` §1 & §7; `.github/workflows/release.yml`. | Code signing pending SignPath or Azure Trusted Signing setup (owner action). |

---

## 3. Privacy Review

- **Audio storage:** Audio is **not** saved to disk by default; streaming buffers live in memory only during active capture.
- **Retention controls:** History retention supports `off`, `7 days`, and `30 days` in Settings.
- **Export & delete:** Action logs can be searched, exported as JSON, or deleted from **History**.
- **Visible indicators:** Live mic state, active model, privacy mode (`local-only` / `ask-before-cloud` / `cloud-allowed`), mode (`Act` / `Guide` / `Ask`), and `Cloud: N sent` indicator stay visible in the bottom status strip.
- **Erase everything:** One-click reset clears stored memory, encrypted voiceprint, and local action logs.
- **Credentials & keys:** Cloud API keys and voiceprints are stored only via OS `safeStorage`, never printed in logs or committed to the repository.

---

## 4. CI Security Gates (`.github/workflows/ci.yml`)

- `npm run lint` — ESLint static checks
- `npm test` — Full unit, hardening, IPC, and security suite
- `node --test test/red-team.test.js test/redaction-corpus.test.js` — 64-case red-team + 320-sample redaction proof
- `node scripts/check-licenses.js` — Dependency license compliance scan
- `npm audit --audit-level=high` — Vulnerability scan
- `gitleaks/gitleaks-action@v2` — Repository & history secret scan
