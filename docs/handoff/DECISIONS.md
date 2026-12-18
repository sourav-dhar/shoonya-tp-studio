# Phase 3 decision log

Every decision that changes what a later session does goes here, newest outcome in the row itself. Add a row; never
rewrite history: when a decision changes, mark the old row `superseded by <id>` and add a new one.

**Names.** `D<n>` are owner decisions (asked one at a time, at the task that needs them). `P-<n>` (with a hyphen) are
planner decisions, open to the owner's correction. `P1`-`P7` (no hyphen) are the design's principles
(`docs/superpowers/specs/2026-12-18-phase3-design.md`). Parked owner items live outside this repository in
`/Users/sourav/Workspace/shoonya/PARKED-ITEMS.md` and are cited as "parked item P<n>".

## Owner decisions

D1-D10 come from the design (binding). D11 and D12 were found during planning on 2026-12-18 and are proposed with
defaults; they need the owner's answer like the others.

| ID | Question | Default (recommended) | Asked at | Status |
|---|---|---|---|---|
| D1 | `datasets/create-dataset-and-project` cannot work on this backend (pipeline endpoints missing). | Remove the nav entry and route (404 page), keep the file out of the bundle; delete it after a release. | 3d-5 | open |
| D2 | Automate Datasets lists AI4Bharat models this fork cannot serve. | Hide model options with no working service; keep the screen if one works (if none works, ask whether it follows D1). | 3d-4 | open |
| D3 | No route is role-gated (only nav links). | Client-side route guard mirroring the backend rules, friendly "Not available for your role" page; the backend stays the real gate. | 3a-3 | open |
| D4 | Desktop and mobile navigation differ by role. | One table: roles 1-3 Projects, Analytics; 4 Workspaces, Projects, Datasets, Analytics; 5, 6 Organization, Projects, Datasets, Analytics, Admin. | 3a-3 | open |
| D5 | `/edit-profile` has no inbound link and duplicates the profile form. | Redirect to `/profile/<own id>`; delete the duplicate after a release. | 3a-8 | open |
| D6 | Analytics hard-codes organisation id 1 (`redux/actions/api/Progress/TaskAnalytics.js`; `MetaAnalytics` already uses the user's). | Use the signed-in user's organisation (separate `fix:` commit with test). | 3d-6a | open |
| D7 | Help menu points to AI4Bharat's wiki. | Keep until the owner has own docs; label it "Shoonya (AI4Bharat) FAQ". | 3a-3 | open |
| D8 | Branch protection on both fork repositories. | Yes: PR plus the required checks (`ops/github/*.json`). | 3.0-9 | open |
| D9 | Re-auth dialogs use `window.alert`. | One accessible dialog component, same API calls (`ReauthDialog`, 3a-5); adopted by every card that owns a flow. | 3a-5 | open |
| D10 | Screenshot baselines in git. | Yes, PNG, roles 6 and 1, 1440 and 390 px. 96 files at 3.0-6; tab views added by later cards bring it to about 160 by the end of 3d (planning estimate). | 3.0-6 | open |
| D11 | Removing a super-checker (`MembersTable.jsx:660`) and de-allocating super-checker tasks (`DeallocationAnnotatorsAndReviewers.jsx:270`) are confirmed with **hard-coded client-side PINs**, readable by anyone in the public bundle. | Replace both with the same password check as every other destructive action (`ReauthDialog`). | 3b-6 (applies to 3b-9b) | open, proposed 2026-12-18 |
| D12 | The glossary components (`container/Glossary/*`) render only inside the annotation screens (phase 4-5) and call AI4Bharat's glossary host. | Move them to phase 4; phase 3 keeps the privacy block on glossary writes pinned (`privacyGuard.test.js`). | 3d-8 | open, proposed 2026-12-18 |

## Design decisions (2026-12-18)

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | **Approved by the owner:** split phase 3 into stages 3.0 (pipeline), 3a, 3b, 3c, 3d. | Small, shippable, reviewable steps (goal 5). | One task = one session = one branch = one PR. |
| 2026-12-18 | **Approved by the owner:** the server pulls signed frontend releases (no push deploy). | No server credentials in CI; verify before switch; one-command rollback. | Stage 3.0 tasks 3.0-7, 3.0-8; the backend keeps its scripted deploy. |
| 2026-12-18 | **Approved by the owner:** real-backend tests in CI (`e2e-real`), from the fork at a pinned ref. | Mocked tests alone cannot catch contract drift. | Docker in CI, a guarded seed, a contract test. |
| 2026-12-18 | **Approved by the owner:** handoff files in the repository; private facts outside it. | Sessions are short; nothing may live only in a chat. | `docs/handoff/*`, `PRIVATE-HANDOFF.md` outside git. |
| 2026-12-18 | Token-first, then screen by screen, behind a pinned pipeline (approach 1 of 3). | Shared pieces once; behaviour pinned first. | Stage 3a builds the shared pieces; slower start. |
| 2026-12-18 | Principles P1-P7 (characterize first, restyle is not refactor, one lever, master shippable, see it first, visual diffs reviewed, everything handed off). | Goal 4: no behavioural regressions. | `Characterization-change:` trailer; `fix:` commits separate from `style:`. |

## Planner decisions

P-1 to P-17 are referenced by `stage-3.0-pipeline.md` but were not written down before the first planning session
was interrupted. P-1, P-2, P-3 and P-12 are cited there by number and keep that meaning; the others are reconstructed
from the plan's text on 2026-12-18 and say only what the plan already says.

| ID | Date | Decision | Why | Consequences |
|---|---|---|---|---|
| P-1 | 2026-12-18 | The preview is a standalone compose file (`ops/preview/compose.preview.yml`), not an override of the backend's `docker-compose-local.yml`, and it does not bind-mount backend source. | That file has fixed container names and a bind-mounted database with the owner's local test data; backend `load_dotenv()` would read the private `backend/.env`. | Backend code changes need `scripts/preview.sh up --build`. The older local stack (ports 8001, 3100) is never touched. |
| P-2 | 2026-12-18 | Releases are signed with `ssh-keygen -Y` (namespace `shoonya-frontend-release`), not minisign. | OpenSSH is already on the runner, server and Mac; the namespace limits the key's use. | Key rotation updates `ops/release/allowed_signers` and the backend's copy together (`RELEASE.md`). |
| P-3 | 2026-12-18 | Caddy mounts the releases parent directory and serves `current`, an atomically swapped relative symlink. | A symlink swap is visible inside the container only when the parent is mounted. | One-time compose and Caddyfile change in 3.0-8. |
| P-4 | 2026-12-18 | Stage 3.0 runs CI hardening first and the preview before the seed. | Later jobs inherit timeouts, names and gates; the seed is tested inside the preview. | Order 3.0-1 … 3.0-9 as in the plan. |
| P-5 | 2026-12-18 | The seed creates tasks in-process (`create_parameters_for_task_creation`, not `.delay()`). | Deterministic; no broker needed while seeding. | Celery still runs for app flows (project create in `e2e-real`). |
| P-6 | 2026-12-18 | The neighbour organisation is seeded first, so it gets id 1. | Makes the hard-coded organisation id 1 (D6) visible in tests. | `e2e-real` can assert the user's organisation is requested. |
| P-7 | 2026-12-18 | The seed is guarded (`SHOONYA_ALLOW_SEED=1`, dev/test/ci only, `PROD_SECURITY` off, no user outside `@preview.shoonya.invalid`) and its accounts are throwaway. | It must never write to a real database. | Passwords live only in `scripts/seed/accounts.local-ci-only.json`. |
| P-8 | 2026-12-18 | Fixed time: seed anchor `2026-12-12T09:00:00Z`; visual clock `2026-12-15T10:00:00+05:30`; `Asia/Kolkata`, `en-IN`. | Stable screenshots and date ranges. | Previews use the range 15 Aug-12 Dec 2026 to see data. |
| P-9 | 2026-12-18 | Mocked fixtures are recorded from the seeded backend; mutation responses are per-test overrides; a contract test compares shapes. | Hand-written fixtures drift silently. | A card that adds a view or changes requests re-records (`TESTING.md`). |
| P-10 | 2026-12-18 | `mockApi` without `role` behaves exactly as before. | Existing specs keep working. | Role mode is opt-in. |
| P-11 | 2026-12-18 | Visual baselines are written only in the Playwright Linux image; `maxDiffPixels: 0`, `threshold: 0.1`. | macOS renders fonts differently. | `scripts/visual-update.sh` refuses to write elsewhere. |
| P-12 | 2026-12-18 | `e2e-real` uses backend `master` by default; pin a sha once green (recommended). | A backend change should not break frontend PRs by surprise. | Workflow input `core_ref`. |
| P-13 | 2026-12-18 | Axe and layout results are ratchet baselines that may only shrink (growth check in `lint`). | Existing violations cannot all be fixed at once. | New views must be clean when added. |
| P-14 | 2026-12-18 | `e2e-real` runs the backend with `ENV=ci` (DEBUG off); preview and CI raise the login throttles. | Server-like behaviour; tests log in often. | Throttle values only in `ops/preview/preview.env`. |
| P-15 | 2026-12-18 | Release tag `frontend-<UTC date-time>-<sha7>`, created as a draft then published as latest; gated by `RELEASES_ENABLED`; notes never name the server. | Incomplete releases are never visible; nothing private in public notes. | The puller waits quietly on incomplete releases. |
| P-16 | 2026-12-18 | The puller carries the live release's lazy chunks into the new one (hard links). | Open tabs keep loading old chunks after a swap. | Slightly larger release directories. |
| P-17 | 2026-12-18 | Branch protection: PR required with 0 approvals, `enforce_admins: true`, the six checks required. | A PR without needing a second human; nobody bypasses CI. | Emergency merge needs the owner to lift `enforce_admins`. |
| P-18 | 2026-12-18 | Stage 3a changes the inventory's breakdown: 3a-1 re-scoped, 3a-2 split into 3a-2a/3a-2b, 3a-3 split into 3a-3/3a-3b. | Reasons in `stage-3a.md`. | 11 cards in 3a. |
| P-19 | 2026-12-18 | Stages 3b-3d split oversized tasks: 3b-3a/b, 3b-9a/b, 3b-10a/b, 3c-4a/b, 3d-2a/b, 3d-6a/b, 3d-7a/b; `DatasetSearchPopup` moves to 3d-2a; workspace Task and Meta analytics move into 3d-6a/b. | One card = one session; reasons in each stage file. | 42 screen tasks instead of the inventory's 33 (mapping in `PHASE3-STATUS.md`). |
| P-20 | 2026-12-18 | `e2e/routes.js` entries get an optional `tab` (accessible tab name clicked after load); added by 3b-2. | Tabs are redux state, not URLs; tab panels need baselines. | The visual, axe, layout specs and `discover.js` learn the field in 3b-2. |
| P-21 | 2026-12-18 | Tab views use roles 6 and 1 only; other roles are pinned by Jest and mocked e2e. | Keeps D10's role limit. | Role-specific screens (reviewer, super-checker) are not screenshot. |
| P-22 | 2026-12-18 | No de-duplication of near-duplicate files in phase 3 (`TaskTable`/`SuperCheckerTasks`; organisation and workspace analytics copies). | De-duplication is a refactor (P2) with real behaviour differences (330 and 48 differing lines). | Both copies restyled with the same shared pieces; listed in `KNOWN-ISSUES.md` for later. |
| P-23 | 2026-12-18 | A search popup and every table that opens it switch to `TableHeaderSearchButton` in one PR (`SearchPopup` 3b-3a, `AllTaskSearchPopup` 3b-4, `DatasetSearchPopup` 3d-2a). | The popups colour their button by DOM id; a partial switch throws. | Those cards touch only the header renderer of the other users and pin their search first. |
| P-24 | 2026-12-18 | Real-backend mutation specs create their own uniquely named entities or use the reserved seed entities in `TESTING.md`, and restore what they change. | One database per CI run; order is not guaranteed. | The reservation table in `TESTING.md` is the source of truth. |
| P-25 | 2026-12-18 | Dead files are deleted by the card that owns their folder, after a zero-importer grep shown in the PR. | Fewer files to restyle; no orphan imports. | Owners listed in `KNOWN-ISSUES.md` K-33. |
| P-26 | 2026-12-18 | A `react-date-range` user adopts `DateRangeField` and deletes its own global CSS import in the same commit. | The library CSS is global until every import is gone (risk 7). | The 3a-9 leak test stays meaningful. |
| P-27 | 2026-12-18 | Commit trailers name the model that made the commit (planning and review: Opus; execution: Sonnet). | Honest attribution. | The planning commits carry `Claude Opus 5.5`. |
