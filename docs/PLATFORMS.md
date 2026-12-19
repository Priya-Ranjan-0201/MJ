# Platform Status (`docs/PLATFORMS.md`)

| Platform | Status | Evidence |
| --- | :---: | --- |
| **Windows 11 (`x64`)** | **Verified (source & tests)** | `node --test`: `881/892` pass (`9` upstream missing-`docs/` tests); Phase 3 parity `370/370`; Phase 4 safety `72/72`; `electron.exe` & `koffi.node` present. *Clean installer & real-mic wake test **OPEN — OWNER**.* |
| **Windows 10 (`x64`)** | **Untested** | No Windows 10 host available. |
| **macOS (`arm64`)** | **Untested** | No Mac host available (CI workflow exists in `.github/workflows/release.yml`, not yet run on new repo). |
| **Linux** | **Unsupported / not claimed** | Leftover upstream scripts present; not tested or advertised. |
