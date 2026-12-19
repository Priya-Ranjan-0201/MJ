# Analytics — DOOM DOOM 2.0

The upstream project's GA4 measurement ID (`G-HTC2XB1M3Q`) has been **completely removed**.

- `app/analytics.js` reads `process.env.DOOM_GA4_ID || ""`.
- When empty (default), analytics transport **never opens**, `allowed()` always returns `false`, and zero network requests are made.
- If you supply your own GA4 ID in the future, analytics remain **opt-in** inside an isolated Electron session (`https://doom-doom.invalid/`) with zero preload, zero Node access, and no command/screenshot/key data.
