---
name: Port Request (macOS / Linux / Windows 10)
about: Track platform-porting work or report OS-specific issues
title: "[PORT] "
labels: ["port", "enhancement"]
---

## Target OS & Version
(e.g. Windows 10 22H2, macOS 15 arm64, Ubuntu 24.04)

## Required Platform Work
Which adapter methods in `app/agent/platform/contract.md` are affected?
- [ ] `captureScreen()`
- [ ] `click(x, y)`
- [ ] `type(text)`
- [ ] `getForegroundWindow()`
- [ ] `readUIATree()`

## Notes
Windows 11 is the currently supported target; other OSes are experimental/untested.
