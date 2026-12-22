# MJ v0.9.0-beta Launch Drafts

## English Post
Meet **MJ** — the free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.

- Local-first with Ollama & Whisper (`faster-whisper` with RTX CUDA `float16` auto-detection and CPU `int8` fallback)
- Safety gate outside the LLM: untrusted web/email/screen text is DATA, never commands
- Irreversible actions require spoken `"yes, confirm"`; `"stop"` / `"ruko"` works instantly from any voice
- Animated MJ ghost cursor with capture exclusion (`WDA_EXCLUDEFROMCAPTURE`) + optional Demo/recording mode

> Note: `0.9.0-beta` is unsigned on Windows 11 (verify SHA-256 via `Get-FileHash`). Windows 10, macOS, and Linux are currently untested.

## Hindi Post (हिन्दी)
**MJ** से मिलिए — Windows के लिए मुफ़्त, प्राइवेट वॉइस एजेंट। ऑफ़लाइन काम करता है। English, हिन्दी और Hinglish में बात करता है।

- Ollama और स्थानीय Whisper के साथ ऑफ़लाइन-फ़र्स्ट (RTX CUDA `float16` / CPU `int8` फ़ॉलबैक)
- सेफ़्टी गेट: स्क्रीन, ईमेल या वेब का टेक्स्ट सिर्फ़ डेटा है, कमांड नहीं
- संवेदनशील कामों के लिए बोलकर `"yes, confirm"` ज़रूरी; `"stop"` / `"ruko"` तुरंत रोकता है

## Short Demo Script (15–20 s)
1. **0–3 s:** Show MJ Home & animated orb ("Hey MJ").
2. **3–7 s:** Say `"open notepad"` → fast path routes in `< 1 ms`, ghost cursor moves & highlights.
3. **7–12 s:** Ask a destructive action → spoken confirmation dialog appears, blocks without `"yes, confirm"`.
4. **12–16 s:** Cancel with `"stop"` / `"ruko"` → instant halt, action log shows blocked entry.
