# `v0.9.8-beta` Release Verification (`proof/artifacts/release-check.md`)

Measured directly from GitHub Release `v0.9.8-beta` (Actions run [`53132715582`](https://github.com/Priya-Ranjan-0201/MJ/actions/runs/53132715582)) and fresh download on Windows 11 x64.

## Authoritative Release Assets (`v0.9.8-beta`)
| Asset | Size | Exact SHA-256 |
|---|---:|---|
| `MJ-0.9.8-beta-win-x64-Setup.exe` / `MJ-Windows-Setup.exe` | **113.73 MB** (`119,253,545` B) | `711f1859c3ad44d896bfacac54549b27049a9380c1360fdf4ba0c49c9515d17a` |
| `MJ-0.9.8-beta-win-x64.zip` / `MJ-Windows-Portable.zip` | **141.73 MB** (`148,617,399` B) | `a3b878ae89258709f647f766b38773e1eef578a7d75e1765f9abf2f30fbf8169` |
| `MJ-0.9.8-beta-win-x64-Setup.exe.blockmap` | `125,331` B | `e1e6bdd4a6a8fe6c81049df3ae19c0ee2f55627a8f87d633262b16e5fe386be1` |
| `latest.yml` | `364` B | `e1f43040a3572fac9d6c3351f79a6670d534602266fd858f81cfa14798eacadc` |
| `MJ-Windows-Setup.exe.sig` | `96` B | `ff983d9afe9f9086edab96cf83733c69013dd72e1e4259fae9cae4d705497385` |
| `MJ-Windows-Setup.exe.pem` | `3,360` B | `206f0b03fe45572330557d3b6e096f860e4e28a88092ef4e0215fa779fc20dd8` |
| `SHA256SUMS.txt` | `557` B | `aa6a4f021fc4136f210062038a159f9aa0ffd3c2264c14bda90e6af83d563c6a` |

## Fresh Download Verification
- **Download matches `SHA256SUMS.txt`:** **YES** (`711f1859c3ad44d896bfacac54549b27049a9380c1360fdf4ba0c49c9515d17a`, `119,253,545` B)
- **Windows Authenticode (`Get-AuthenticodeSignature`):** **`NotSigned`** — Windows SmartScreen warning will appear until an Authenticode certificate is configured.
- **Sigstore keyless `cosign` (.sig/.pem):** Attached by CI workflow (`53132715582`, `windows` job succeeded).
- **Authoritative build:** The GitHub Release CI asset (`113.73 MB` / `711f1859...`) is authoritative over the earlier local unsigned rebuild (`139.17 MB`).

## CI Runs Observed
- Release `53132715582` (`v0.9.8-beta`): `release` = **success**, `windows` = **success**, `mac` = **in_progress** (`Build the disk image and zip for Apple silicon`, no `linux` job in `release.yml`). Release object is currently `isDraft: true` until the macOS job completes; README labels **Windows 10**, **macOS**, and **Linux** as **untested**.
- CI `53132707847` (`main`): 1 test failure in `test/phase11-13-rc.test.js:63` (`actual: true, expected: false`). **Root cause reproduced & fixed on `fix/final-loose-ends`:** when `proof.leafHash` started with `"0"` (1/16 runs), `"0" + proof.leafHash.slice(1)` was a no-op! Reproduced `11/200` failures before fix; `0/200` failures after fix (`const flippedFirst = proof.leafHash[0] === "0" ? "1" : "0"`).
- Installed `--hidden` RAM snapshot (`proof/artifacts/idle-ram-v098-installed.json`, SHA-256 `2b8eac7b5cae432c539979e5c5f1578279704d2e99164e524025628865f9ec8f`): `7` processes, `721.97 MB` total WorkingSet, `393.61 MB` Private Memory (12 s after launch).
- `node scripts/verify-ledger.js`: `entries=20 reverified=18 mismatches=5` (`EXIT=1`, 3 historical artifact hash mismatches + 2 entries missing path/sha fields; left un-forged and documented honestly).
