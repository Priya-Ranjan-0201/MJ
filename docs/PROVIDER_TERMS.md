# Provider Terms & Bundled Asset Review (`docs/PROVIDER_TERMS.md`)

**Date:** `2026-12-20`  
**Note:** Summary of public provider documentation — **not legal advice**. Always re-check each provider's current terms before shipping commercially or bundling models.

| Provider / Model | Key Terms to Respect | Official Source |
| --- | --- | --- |
| **Google Gemini / Gemini Live** | Users bring their own API key (`GEMINI_API_KEY`). Follow Google's Gemini API Additional Terms: do not misrepresent affiliation with Google, respect rate limits & quota caps, and inform users before audio/screenshots leave their device. | https://ai.google.dev/gemini-api/terms |
| **OpenAI (Responses / Realtime)** | Users bring their own API key (`OPENAI_API_KEY`). Do not resell access as an unauthorized proxy, obey OpenAI usage policies, and display factual provider naming only (no OpenAI logos implied as endorsement). | https://openai.com/policies/terms-of-use/ |
| **OpenRouter** | Users bring their own key (`OPENROUTER_API_KEY`). Free-tier models carry provider rate limits and retention policies that vary by upstream model; disclose this before sending screenshots/audio. | https://openrouter.ai/terms |
| **DeepSeek / Vercel AI Gateway / Custom** | Users supply their own keys & endpoints. Local-first mode avoids sending data to any cloud endpoint. | Provider-specific docs |
| **Local Offline (`whisper.cpp` / Ollama / LM Studio)** | App ships without bundled LLM weights; optional `ggml-base-q5_1.bin` is MIT (OpenAI Whisper). Verify each model card's license before redistribution (some weights carry non-commercial or gated licenses). | https://github.com/ggml-org/whisper.cpp |
| **OCR (`@tesseract.js-data/eng`)** | Apache-2.0 (`eng.traineddata.gz`, English only). | https://github.com/tesseract-ocr/tessdata |
