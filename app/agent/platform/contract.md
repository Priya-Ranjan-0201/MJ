# Platform Abstraction Contract (`app/agent/platform/`)

Every platform adapter (`win32.js`, `darwin.js`, `linux.js`) MUST implement:

- `captureScreen()` → `{ width, height, buffer }`
- `click(x, y)` → `{ ok }`
- `type(text)` → `{ ok }`
- `getForegroundWindow()` → `{ title, pid, bounds }`
- `readUIATree()` → `{ elements }`

Unsupported platforms throw `NotSupportedError` with a friendly message.
