## RSS diagnosis (Section 2 & 2.5, 2026-12-26)

- **Bare Electron baseline (`45.7.0` / Chromium `156.0.8078.129` / Node `24.23.0`, 1 blank `about:blank` window, 4 procs):** **`314.90 MB`**
- **MJ idle RSS (live installed `MJ.exe`, 5 procs):** **`530.36 MB`** *(earlier 5-run median `521.5 MB`)*
- **Delta over bare Electron:** **`+215.46 MB`**
- **Budget decision (Q1 = NO):** **`550 MB` proposed** (not silently changed in `scripts/perf-budget.js`)

### Where the +215.46 MB delta actually comes from
| Component | Bare | MJ | Delta |
| --- | ---: | ---: | ---: |
| Main UI / Tab | 60.82 | 165.22 | **+104.40** |
| Extra orb/bar window | — | 106.82 | **+106.82** |
| GPU | 117.82 | 126.64 | +8.82 |
| Browser | 89.85 | 80.35 | -9.50 |
| Network Utility | 46.41 | 51.33 | +4.92 |
| **TOTAL** | **314.90** | **530.36** | **+215.46** |

MJ's own logic (voice, agent, ledger, recovery, firewall) = ~4 MB. Structural additions (extra window + richer UI) = ~211 MB.  
`550 MB` budget = Electron floor (`315`) + 2nd window (`~107`) + UI (`~104`) + logic (`~4`) + headroom (`~20`).

### `[2.5-03]` Peak-RSS Validation (`proof/artifacts/peak-rss.json`, `live-node-slice`)
| Scenario | Duration | Peak Delta | RSS After |
| :--- | ---: | ---: | ---: |
| `screen-state-4k-1000-elements` | `1.34 ms` | `+0.54 MB` | `46.15 MB` |
| `intent-firewall-10k-fuzz` | `15.09 ms` | `+2.23 MB` | `48.38 MB` |
| `mmr-ledger-1000-records` | `1,040.24 ms` | `+9.84 MB` | `58.22 MB` |
| `rewind-engine-500-actions` | `1.38 ms` | `+0.00 MB` | `58.22 MB` |

- **Highest Node-slice peak:** **`58.22 MB`** (delta **`+9.84 MB`** above baseline). Adding `+9.84 MB` to `530.36 MB` idle gives **`~540.20 MB`**, leaving **`~9.8 MB`** headroom under `550 MB` (external `qwen2.5:3b` runs in Ollama's separate process, not Electron's RSS).
- **4-hour idle soak:** **`PENDING`** *(cannot be run synchronously inside this session; do not fabricate a soak result)*.

### `[2.5-04]` Orb/Bar Window Investigation (`app/mj.js:545-579`)
- `orbWin` is a **separate always-on-top transparent `BrowserWindow`** (`loadFile("ui/orb.html")`), so Chromium spawns a dedicated renderer process (**`+106.82 MB` RSS**).
- It also loads the full `mj-preload.js` rather than a minimal orb-only preload.
- Cannot share the main UI's renderer without losing independent always-on-top overlay behavior over other Windows apps. A minimal orb-only preload could trim minor JS heap, though the bulk of the `106.82 MB` is Chromium's baseline renderer process footprint.

### Section 2.5 status
- `[2.5-01]` Push + PR body updates: see run output below
- `[2.5-02]` Delta decomposition table: **PASS**
- `[2.5-03]` Peak-RSS check: **PASS** (`~540.2 MB` combined estimate `< 550 MB`); 4-hour soak: **PENDING**
- `[2.5-04]` Orb/bar investigation: **PASS** (root cause documented with `app/mj.js:545-579` evidence)
