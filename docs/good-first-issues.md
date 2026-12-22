# Good First Issues (10 Concrete Contributor Tasks)

Pick any task below, comment on the issue to claim it, and open a PR against `main`.

1. **Add Hindi & Hinglish aliases for 10 popular Windows apps** — Extend `DEFAULT_APPS` in `app/router/fast-path.js` (e.g., Blender, OBS, Figma, Notion, Postman) and add unit tests in `test/app-name-tolerance.test.js`.
2. **Add Telugu or Bengali number words (`0–20`)** — Add a compact optional lookup table alongside `app/voice/hinglish-norm.js` with unit tests.
3. **Add keyboard shortcut cheat-sheet modal** — Wire `?` inside `app/ui/app.js` to list `Ctrl+Space`, `Ctrl+K`, `Esc×2`, and navigation keys.
4. **Add dark/light theme preview swatches in Settings** — Enhance the Appearance section in `app/ui/app.js` with crisp visual swatches using tokens from `app/design-tokens.css`.
5. **Expand `scripts/check-readme-sync.js`** — Also validate Cold Start, Idle CPU, and Idle RAM rows between `benchmarks/RESULTS.md` and `README.md`.
6. **Add a CLI `--json` flag to `scripts/doctor.js`** — Makes health-check diagnostics machine-readable for bug reports and CI.
7. **Add regional accent STT test phrases to `docs/RECORDING_GUIDE.md`** — Suggest short, natural EN/HI/Hinglish phrases covering numbers, apps, and ambiguity.
8. **Improve `test/redaction-realistic.test.js` with YAML & `.env` snippets** — Add 20 more synthetic config-style secret and hard-negative samples.
9. **Add a Windows 10 verification checklist** — Document manual steps for clean install, SmartScreen hash verification, and uninstall cleanup on Windows 10.
10. **Translate `docs/USAGE.md` quick-start section into Hindi (`docs/USAGE.hi.md`)** — Keep code blocks and CLI flags unchanged and link it from `README.hi.md`.
