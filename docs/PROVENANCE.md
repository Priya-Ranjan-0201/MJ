---
last-verified: 2026-12-26
---

# Provenance & Rebranding Record (`docs/PROVENANCE.md`)

## Upstream Base & Preserved Notices
- MJ builds upon an MIT-licensed upstream desktop base (`v0.8.0`, commit `8ce5784b93d13d0a112bca8b5a330ebc5e1358a5`, Copyright (c) 2026 Aryabandhu and Yashu Developer) and Opensky (MIT, Copyright (c) 2026 Saad Kamal and Opensky contributors).
- Full original MIT copyright notices and dependency/model licenses are preserved in [`LICENSE`](../LICENSE) and [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## Rebrand Rename Map
| Legacy Identifier | Current MJ Identifier | Notes |
| --- | --- | --- |
| `doom-doom-*` / `jiwa-*` internal package & UI identifiers | `mj-*` (`mj-voice-agent`) | Completed during repo cleanup while preserving all upstream MIT notices in `LICENSE` & `THIRD_PARTY_NOTICES.md`. |
| `benchmarks/doom/` | `benchmarks/` | Renamed cleanly during repository overhaul. |

## Legal Status
- No upstream copyright notice has been removed.
- Pretrained WeSpeaker VoxCeleb weights (optional opt-in) retain Apache-2.0 (code) and **CC BY 4.0** (weights) attribution in `THIRD_PARTY_NOTICES.md`.
- NVIDIA CUDA/cuDNN wheels are **not bundled** by MJ; users may install them directly from PyPI or use CPU `int8` fallback.
