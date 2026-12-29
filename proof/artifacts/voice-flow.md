# MJ Live Voice Flow Trace (`feature/simple-background`)

Grounded directly in `app/voice/bridge.js` and `app/mj.js` (line numbers measured before the wake-gate fix in this run).

## Exact Path Today (Why MJ Reacted to Everything)
1. `app/mj.js:145–148` — `getVoiceBridge()` arms hands-free listening via `createVoiceBridge({ mode: "wake" })`.
2. `app/voice/bridge.js:469` — `startLoop()` immediately calls `loop.wake("start_loop")`.
3. `app/voice/bridge.js:753` — VAD calls `loop.wake("speech_detected")` on **any** speech burst (no Stage-2 phrase check).
4. `app/voice/bridge.js:555` — `activeStt.transcribe(audio, ...)` sends every voiced segment straight to the full STT model.
5. `app/voice/bridge.js:682` — `routeWithFastPath(transcript.text)` executes **without checking** whether the user said `"Hey MJ"` or `"Mishu"`.

## Fix Applied in This Run
- Added strict **wake-word enforcement in `app/voice/bridge.js`** right before `routeWithFastPath(transcript.text)`:
  - Uses `app/voice/wake-detector.js` (`createWakeDetector`) when `voiceMode === "wake"`.
  - Any utterance without `"hey mj"`, `"hey em jay"`, `"हे एमजे"`, `"mishu"`, `"mishoo"`, `"मिशु"`, or `"मीशू"` (and outside an open confirmation/question window or `"stop"`/`"ruko"`/`"रुको"` barge-in) is **rejected with `{ ok: false, reason: "no_wake_phrase" }`, `0` fast-path calls, `0` actions**.
  - Bare `"MJ"` never triggers.
  - Same-breath commands (`"Mishu, open Notepad"`) strip the wake phrase and route the remaining command.

## Honest Remaining Gap
- Moving Stage 2 to a **separate tiny acoustic keyword-spotter model** (before `activeStt.transcribe` on line 555) and running a **60-minute speaker-into-mic live test** remain **PENDING** (require a downloaded keyword-spotter model and an interactive 60-min acoustic session).
