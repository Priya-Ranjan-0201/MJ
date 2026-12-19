# Smart Model Routing (`docs/MODEL_ROUTING.md`)

MJ routes every request through the **fastest model that meets the accuracy bar and privacy setting**.

## 5-Lane Order (`app/router/router.js`)
1. **Instant lane (no model):** Direct local commands (`< 100 ms`).
2. **Small local model (Ollama):** Intent/slot filling, short replies, translation.
3. **Local vision model (Ollama):** Only when screen context is actually needed after checking accessibility tree/text first.
4. **Larger local model (Ollama):** Multi-step planning if memory headroom allows (`1.25×` model size, or `1.4×` on battery).
5. **Cloud model (Gemini Live, OpenAI, OpenRouter, etc.):** Only when permitted by privacy settings and within daily/per-task limits.

## Privacy Modes
- **`local-only`:** Never contacts any cloud provider (enforced before scoring, fallback, and racing).
- **`ask-before-cloud` *(default)*:** Requires per-provider user consent before sending text, audio, or screenshots.
- **`cloud-allowed`:** Uses user-enabled cloud providers when they score highest.
- **Sensitive content:** Never raced and never sent to cloud automatically.

## Ollama Commands (No Auto-Install, Localhost Only by Default)
```powershell
node scripts/mj-models.js check
```
Uses official Ollama endpoints: `GET /api/tags`, `GET /api/ps`, `POST /api/show`, and `POST /api/chat` (`keep_alive: "15m"`). Remote Ollama hosts are blocked unless explicitly enabled.

## Scoring Weights (`config/router-policy.json`)
`latency (0.40) + accuracy (0.35) + privacy (0.15) + cost (0.10) + warmBonus (0.08 if loaded)`.
Models failing `3` times enter a `60 s` circuit-breaker cooldown. Structured plan output strips any model-supplied `risk`, `approved`, or `confirmed` flags so the external safety gate always decides.
