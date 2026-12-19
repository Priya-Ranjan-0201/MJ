# MJ Voice Agent — Honest Launch Kit

> Share these posts **personally, one at a time**, following each community's self-promotion rules. No bots, fake accounts, vote manipulation, or mass cross-posting.

## 1. 20-Second Demo Video Script
- **0–3s:** Dashboard opens in Chocolate truffle dark mode. Show `Settings` tab and `Connections → Local models (Ollama)` (`qwen2.5vl:7b`, `254.4 ms` warm streaming TTFT).
- **3–8s:** Say *"Notepad kholo"* (or click quick chip) → Notepad launches immediately.
- **8–13s:** Show `local-only` privacy toggle ON (`0` outbound cloud calls) and run *"Scroll down"* / *"Show numbers"*.
- **13–18s:** Show a sensitive action triggering the approval dialog (default: No) — explain that `pay`, `delete`, `send`, `run`, and `agree` **always ask**.
- **18–20s:** End frame: `MJ Voice Agent · MIT · Windows 11 tested · Built on Jiwa & Opensky`.

## 2. Hacker News (`Show HN`)
**Title:** `Show HN: MJ – Local-first Windows voice & screen agent (English, Hindi, Hinglish + Ollama)`

**Body:**
I built MJ Voice Agent, an MIT-licensed desktop voice and screen assistant focused on English, Hindi, and Hinglish.

- Local-first with Ollama: detects installed/loaded models, shows vision vs text, lets you download recommended models with progress & cancel, and enforces a strict `local-only` mode (`0` cloud calls).
- Live check on an RTX 3050 6GB laptop (`qwen2.5vl:7b`, Ollama 0.40.22): `254.4 ms` warm streaming TTFT, `3640 ms` vision check, `1519 ms` cold launch.
- Safety gate outside the model: `pay`, `delete`, `send`, `run`, and `agree` always ask for confirmation even in hands-free mode.
- Honest status: Windows 11 is tested; Windows 10, macOS, and Linux are currently untested/experimental; the Windows installer is unsigned for now; real-speech WER (30 clips) is still open.

Credits: Built on Jiwa (Aryabandhu & Yashu Developer, MIT) and Opensky (Saad Kamal & contributors, MIT).
All claims and benchmark reports live in `docs/`. Feedback and Hindi/Hinglish test reports are welcome!

## 3. Reddit (`r/LocalLLaMA` / `r/opensource`)
Title: `MJ Voice Agent v2.0 (MIT) – English/Hindi/Hinglish desktop agent wired to local Ollama + always-ask safety gate`

Short honest summary pointing to `README.md`, `docs/reports/OLLAMA_CHECK.md` (with machine specs & exact commands), `docs/QA_MATRIX.md`, and explicitly noting Windows 11 tested / macOS & Linux untested / unsigned binary.

## 4. X / Twitter
`Built MJ Voice Agent v2.0 (MIT): speak English, Hindi, or Hinglish to control your Windows 11 PC — local-first with Ollama.`
`- 254.4 ms warm streaming TTFT on RTX 3050 6GB (qwen2.5vl:7b)`
`- strict local-only mode`
`- pay/delete/send/run/agree always ask`
`Built on Jiwa & Opensky (MIT). macOS/Linux still untested. Repo: <link>`

## 5. LinkedIn
Short builder post explaining the problem (multilingual voice desktop control without sending screens/audio to the cloud), the architecture (`docs/ARCHITECTURE.md`), honest measured numbers from `docs/reports/OLLAMA_CHECK.md` and `docs/QA_MATRIX.md`, MIT credits to Jiwa and Opensky, and inviting contributors for Hindi/Hinglish evaluation clips and macOS/Linux testing.
