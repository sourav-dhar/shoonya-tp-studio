# Vendored copies

Files in this repository that another repository copies byte for byte. Each copy is pinned by a test on both sides, so
a change on one side fails CI until the other side is updated in the same step.

| File | Copied by | sha256 | Pinned by |
|---|---|---|---|
| `scripts/release/archive.py` | the backend repository's frontend puller (3.0-8a: it runs `archive.py inspect` on every downloaded release archive) | `bfa94e9f3766535ac35b8341bdd3321c45cdacbe0cb4c0f328183aa6fb21f781` | `scripts/release/release.test.sh` (case "archive.py's sha256 is recorded in docs/handoff/vendored-copies.md") here; the same value in the backend's puller tests |

## Changing `archive.py`

1. Change the file here with its tests (`npm run test:release`).
2. Replace the sha256 above (`shasum -a 256 scripts/release/archive.py`).
3. In the backend repository: replace the vendored copy and its pinned hash in the same pair of pull requests, and run the
   puller's tests. A release is not dispatched while the two copies differ (the puller would apply the older rules).

The file imports nothing from this repository (standard library only) and states its role in its header comment.
