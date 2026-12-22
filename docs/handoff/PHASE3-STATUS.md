# Phase 3 status

NEXT: review 3a-1.2 (shell pins, branch `phase3/3a-1.2-shell-pins`, #37) and the owner's go to merge; then 3a-3.1 and 3a-3.2 (both need only 3a-1.2) and 3a-2a (needs only 3a-1.1) can start in parallel; the rest of stage 3.0 runs in parallel (3.0-3b2 is merged as #34) (waves: `tasks/3a-overview.md`). 3.0-4a (#30) is merged; 3.0-4b1 (discover, record, the recorded fixtures) is in review as PR #42, then 3.0-4b2 (`mockApi` role mode, `roles-smoke`, D15 before merge).

Updated 2026-12-19 by the 3a-1.1, 3.0-3b2 and 3a-1.2 execution sessions. One row per task; update a row whenever its state changes and move
`NEXT:` when a task merges (`scripts/handoff-check.sh` prints the `NEXT:` line, so keep it on one line starting with
`NEXT:`). States: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`. "Inv." is the
inventory's task id (section 5) each card covers; the 33 inventory tasks became 42 cards (splits explained at the top
of each stage file and in `DECISIONS.md` P-18, P-19), and the 9 stage-3.0 tasks ship as 18 PRs (P-29, P-32, P-47, P-52, P-54, P-91). Estimates
include about 1.5 hours of fixed overhead per session; a task plan over 6 hours splits its card first.

## Planning

| Task | Title | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|
| plan | Design, inventory, stage plans, handoff set | merged | `docs-phase3-plan` | #5 | `04cc5e08` | | review GO WITH CHANGES applied; see `sessions/2026-12-18-planning.md` |

## Stage 3.0: pipeline (`stage-3.0-pipeline.md`)

| Task | Title | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|
| 3.0-1a | Required CI jobs, lint baseline per rule, test-count and flaky ratchets, Azure workflows deleted | plan (#5), D8 decided | merged | `phase3/3.0-1-ci-hardening` | #16 | `dd4206c2` | | plan: `tasks/3.0-1.md` Part A; split by P-32; review follow-ups K-53 to K-55 |
| 3.0-1b | Bundle budget, coverage floor, characterization check, handoff check | 3.0-1a | merged | `phase3/3.0-1b-ci-budgets` | #17 | `e1892de0` | | plan: `tasks/3.0-1b.md` (committed on the branch; replaces `tasks/3.0-1.md` Part B); P-41 to P-45 |
| 3.0-2a | Preview stack on the pinned backend clone: compose, clone and pin, throwaway login, dev server, CI dry-run test | 3.0-1b | merged | `phase3/3.0-2-preview-stack` | #18 | `e132a920` | | plan: `tasks/3.0-2.md` Tasks 1-4; D14 decided A; creates `ops/ci/core-ref`; split by P-47; P-46, P-48 |
| 3.0-2b | Preview: `--bundle`, `--pr`, `--ci-env` (`ops/ci/compose.ci.yml`) | 3.0-2a | in-review | `phase3/3.0-2b-preview-bundles` | #29 | | | plan: `tasks/3.0-2b.md` (supersedes `tasks/3.0-2.md` Task 5, P-64); P-60 to P-64, K-73 (resolved here); 16 new `preview.test.sh` cases (28-43), `TOTAL` 27 to 43; the review of #29 added the run-by-commit rule, the kept-bundle check and `HOST=127.0.0.1` (a PR that merges first adds cases: renumber after its last and set `TOTAL` to its total + 16); one PR, four cards; no owner decision |
| 3.0-3a | Seed: accounts and generated passwords, guards, organisations, users, workspaces, `preview.sh` wiring | 3.0-2a | merged | `phase3/3.0-3a-seed-entities` | #19 | `02b40d1b` | | plan: `tasks/3.0-3a.md` Tasks 1-5 (committed on the branch); P-49 to P-53; seed replaces the bootstrap login in `up` (`--no-seed` keeps it); passwords generated per database into the git-ignored state file |
| 3.0-3a2 | Seed: datasets and rows (through the real upload task) | 3.0-3a | merged | `phase3/3.0-3a2-seed-datasets` | #20 | `64c977a6` | | plan: `tasks/3.0-3a.md` Task 6; split by P-52; P-59; K-67; 12 datasets, 1,433 rows, `test:seed-real` PASS 17/17 |
| 3.0-3b | Seed: projects, members, tasks, annotations, reviews, super-checks (both loops), export, archive, bookmarks, verify | 3.0-3a2 | merged | `phase3/3.0-3b-seed-work-exec` | #21 | `9d64f665` | | plan: `tasks/3.0-3b.md` Tasks 1-5 (the plan branch `phase3/3.0-3b-seed-work` is kept for its history; execution runs on `-exec`); P-54 to P-58; K-64 to K-66 and K-68 (renumbered from the plan's K-62 to K-65); owner defaults applied (no audio project, the owner's 50 notifications from the backend's handler, split, `edge-cases` dataset in 3.0-3b2); K-69, K-70; 13 projects, 311 tasks, 325 annotations, `test:seed-real` PASS 20/20, seed 5.5 to 7.1 s |
| 3.0-3b2 | Seed: notifications (every type, read and unread, 0/1/50), scheduled mails, `enable_mail`, edge-case texts (RTL, very long) | 3.0-3b | merged | `phase3/3.0-3b2-seed-notifications` | #34 | `3443113b` | | plan: `tasks/3.0-3b.md` Tasks 6-8 and its execution notes; split by P-54; P-65 to P-67; K-74, K-75; 13 datasets, 1,441 rows, 14 projects, 319 tasks, 333 annotations, 83 notifications, 3 scheduled mails; `test:seed-real` PASS 21/21, `verify_seed.py` 882 checks |
| 3.0-4a | Fixture modules: requestKey, shape, sanitise and scan, classify, clock, roles, session, routes with steps | 3.0-3b | merged | `phase3/3.0-4a-fixture-modules` | #30 | `529d6f08` | | plan: `tasks/3.0-4a.md`; P-91 to P-94, P-95, P-96; pure modules, no `src/`, no CI change |
| 3.0-4b1 | Discover, record (pinned, `ENV=ci`), the recorded fixtures | 3.0-4a, 3.0-2b, 3.0-3b2 | merged | `phase3/3.0-4b1-record` | #42 | `539190d4` | | plan: `tasks/3.0-4b.md` Tasks 1-3; P-136 to P-142 (the plan's P-98 to P-100, P-114 to P-116, renumbered), K-120 to K-123; discover and record with 53 Node tests, 39 request keys over 24 views x 6 roles, 25 to 28 responses per role, 724 KB, byte-identical after a second recording and after a fresh reset; the `unit` job runs `npm run fixtures:scan`; the recorder also follows Django's slash redirect by hand (P-140); 3.0-4b2 needs these files |
| 3.0-4b2 | `mockApi` role mode, `roles-smoke` spec, test counts | 3.0-4b1 | in-review | `phase3/3.0-4b2-role-mocks` | #46 | | | plan: `tasks/3.0-4b.md` Tasks 4-5; D15 before merge |
| 3.0-5a | `seed-real` CI job, cached backend images, masked and redacted throwaway passwords | 3.0-3b | merged | `phase3/3.0-5a-seed-real-ci` | #32 | `22eba13b` | | plan: `tasks/3.0-5.md` Tasks A1-A3 (split by P-73); P-69 to P-73; K-94 to K-97; `npm run test:seed-real` runs in CI (job `seed-real`, not required until 3.0-9, P-71); every password is masked at generation (`ACCOUNTS_MASK_FD`) and the uploaded files are redacted (P-70) |
| 3.0-5b | `e2e-real` job, the fixture contract, `e2e-real/` specs | 3.0-4b2, 3.0-2b, 3.0-5a | todo | `phase3/3.0-5b-e2e-real` | | | | plan: `tasks/3.0-5.md` Tasks B1-B2; CI starts the stack with `scripts/preview.sh up --ci-env --no-frontend` and masks as the 3.0-5a action and `accounts-file.js` do; `compose.ci.yml` content (`pull_policy: never`, `testserver`) comes from 3.0-2b (P-61): Step 4 only checks it; add `e2e-real` to `ops/release/required-checks.json` (P-106; `scripts/ci/release-workflow.test.js` checks each name is a job of `ci.yml`) |
| 3.0-6a1 | Ratchet engine: `ratchet.js`, `ratchet-apply.js`, `check-ratchet-growth.js` in `lint`, empty baselines | 3.0-1b | in-review | `phase3/3.0-6a1-ratchet-engine` | #31 | | | plan: `tasks/3.0-6a.md` Task D1; split by P-90; P-86 to P-90; K-85; `Ratchet-growth:` trailer |
| 3.0-6a2 | Axe, 360 px and large-text specs on every view, CI measurement, starting baselines | 3.0-4b2, 3.0-6a1 | todo | `phase3/3.0-6a2-a11y-layout` | | | | plan: `tasks/3.0-6a.md` Task D2; D15 or its default; after 3.0-5b to avoid `ci.yml` conflicts |
| 3.0-6b | Visual baselines written in CI, gallery, scope check | 3.0-6a2 | todo | `phase3/3.0-6b-visual` | | | | D10 before merge; add `visual` to `ops/release/required-checks.json` (P-106) |
| 3.0-7a | Release scripts: package, sign, verify, check-build; offline smoke test under the enforced CSP; `test:release` in CI | 3.0-1b | merged | `phase3/3.0-7a-release-scripts` | #35 | `b12017e0` | | plan: `tasks/3.0-7.md` Tasks 1-2; split by P-105; P-107, P-113; no owner action; 38 script cases, `test-baseline.json` unchanged |
| 3.0-7b | Release workflow: CI gate, `release.yml`, owner setup script, public key, `RELEASE.md`, K-55(b) | 3.0-7a | in-review | `phase3/3.0-7b-release-workflow` | #41 | | | plan: `tasks/3.0-7.md` Tasks 3-5; P-129 to P-135, K-116 to K-119; three jobs `release-gate`, `release-build`, `release-sign`; `ci-green.sh`, `publish.sh`, `setup-release-env.sh` with fake-`gh` tests (`npm run test:release`), `scripts/ci/release-workflow.test.js` (structure); **prerequisites** (RELEASE.md): protect master in 3.0-9a before any other collaborator or token; a required environment reviewer when agents get their own account (OQ-A); **owner action after merge**: run `bash scripts/release/setup-release-env.sh` (about 3 minutes, `RELEASE.md`), the controller commits the public line in `ops/release/allowed_signers`, then the dry run (`RELEASE.md`); D13, D17 and OQ-A defaults are implemented (P-135) and are asked before merge; 3.0-5b adds `e2e-real` and 3.0-6b adds `visual` to `ops/release/required-checks.json` (P-106) |
| 3.0-8a | Puller script, tests, script CI (backend repo) | 3.0-7 | todo | `phase3/3.0-8a-frontend-puller` (backend) | | | | |
| 3.0-8b | Units, Caddy, runbook, install and drills (backend repo) | 3.0-8a, backend PR #3 | todo | `phase3/3.0-8b-puller-install` (backend) | | | | install needs the owner's go |
| 3.0-9 | Branch protection, final handoff docs | 3.0-1a to 3.0-8b | todo | `phase3/3.0-9-close-stage` | | | | applies D8; condition for making `seed-real` required (P-71, K-95): its status must only count runs of the `push` or `pull_request` event on the PR head with the committed pin, never a `workflow_dispatch` with another `core_ref`; also list the backend repo's new `backend-tests` check (pipeline card P1-0) as required in `ops/github/branch-protection-core.json`; K-133: consider enforcing `connect-src` (and `img-src`) in the backend Caddyfile once the bundle's endpoints are known; master must be protected before any other collaborator or token can push (RELEASE.md, prerequisites) |
| 3.0-10a | Decisions and issues as files: entries library, handoff CLI (`handoff:index`, `check`, `new`, `convert`), frozen `DECISIONS.md` and `KNOWN-ISSUES.md`, generated tables | plan `tasks/handoff-no-conflicts.md` (#44) | in-review | `phase3/3.0-10a-handoff-entries` | #45 | | | plan: `tasks/handoff-no-conflicts.md` Part 1; entries `decisions/P-3.0-10a-1..5`, `issues/K-3.0-10a-1..3` (files, not rows); in-flight PRs #4, #12, #13 touch none of the shared files |
| 3.0-10b | Status as files, derived merged state, computed `NEXT:` | 3.0-10a | todo | `phase3/3.0-10b-status-files` | | | | plan: `tasks/handoff-no-conflicts.md` Part 2 |
| 3.0-10c | Test counts from the base's own run, lint baseline without totals | 3.0-10b | todo | `phase3/3.0-10c-base-counts` | | | | plan: `tasks/handoff-no-conflicts.md` Part 3 |
| 3.0-10d | Cleanup of the transitional paths; `TESTING.md` by topic (optional) | 3.0-10c | todo | `phase3/3.0-10d-handoff-cleanup` | | | | plan: `tasks/handoff-no-conflicts.md` Part 4 |

## Stage 3a: shell, profile, shared pieces (`stage-3a.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3a-1.1 | Jest kit: `makeStore`, `renderWithProviders`, `userForRole` (captured `me` bodies), `mockHttp`, `setViewportWidth` | 3a-1 | 3.0-3b merged | merged | `phase3/3a-1.1-test-kit` | #33 | `ba653b80` | | plan: `tasks/3a-1.md` Part 3a-1.1; P-101 to P-104; no visible change; Jest 530 to 578; the `me` bodies were captured from a fresh seed (identical after a second fresh seed); two Landing/LoginSheet tests now use the render's own store |
| 3a-1.2 | Shell pinned: Header, MobileNavbar, Layout, unknown route (tests only) | 3a-1 | 3a-1.1 on master | in-review | `phase3/3a-1.2-shell-pins` | #37 | | | plan: `tasks/3a-1.md` Part 3a-1.2; Jest 583 to 628 (45 pins, 0 skipped); no `src` file changed; K-104 to K-107; the `requestKey` agreement test (P-103) is in `src/test-utils/requestKeyAgreement.test.js` (28 requests, 4 expected differences); the characterization check runs pins against the base's code (`makeStore` is on `master` since #33) |
| 3a-2a | Remove MUI 4 | 3a-2 | 3a-1.1 | merged | `phase3/3a-2a-remove-mui4` | #38 | `762ecc51` | | plan: `tasks/3a-2a.md`; P-143, K-124; the legacy provider took MUI 4 sheets that styled MUI 5 (mobile drawer, Change Password); Jest +15 net; main bundle -14 KB gzip; MUI 4 remains only in `TranscriptionRightPanel.jsx` and the dead `DragAndDrop.jsx` (guarded by `noMui4.test.js`) |
| 3a-2b.1 | Theme cleanup: dead and duplicate keys, colour literals to `tokens.legacy`, typography pin | 3a-2 | 3a-2a | in-review | `phase3/3a-2b-1-theme-cleanup` | #43 | | | plan: `tasks/3a-2b.md` Part 1; P-151 to P-157, K-129 to K-132; no visible change: pinned resolved theme and rendered CSS (`theme.pin.test.js`), typography snapshot (P13), 60 mocked-e2e screenshots before and after; Jest 1101 to 1121 (+20); `scripts/preview/shots.js` not created (K-131); K-10 resolved |
| 3a-2b.2 | Operate values, `html.atlas-sheet` exception, DESIGN "Operate surfaces" | 3a-2 | 3a-2b.1 | todo | `phase3/3a-2b.2-operate-values` | | | | plan: `tasks/3a-2b.md`; `--update-all` allowed |
| 3a-3.1 | Navigation table (D4), Help label (D7), brand link, modal close, menu keys | 3a-3 | 3a-1.2 | in-review | `phase3/3a-3-1-nav-table` | #39 | | | plan: `tasks/3a-3.md`; D4, D7 applied (default); P-117 to P-122; K-108 to K-111; Jest 679 to 721; `Visual-views: none` |
| 3a-3.2 | Route guard, 404, not-available page, error boundary | 3a-3 | 3a-1.2 | in-review | `phase3/3a-3-2-route-guard` | #40 | | | plan: `tasks/3a-3.md` (Part 3a-3.2); D3 default applied; P-123 to P-128; K-112 to K-115, K-1 resolved; Jest 661 to 1059, desktop 111 to 123, mobile 61 to 73, csp 31 to 33; review round applied (P-126 admits roles 5 and 6); view `not-found` registered (baselines owed until 3.0-6b); the branch name has a hyphen, not a dot |
| 3a-3b.1 | Layout frame: `PageHeader`, landmarks, skip link, sticky geometry, scroll-listener fix | 3a-3 | 3a-3.1, 3a-3.2, 3a-2b.2 | todo | `phase3/3a-3b.1-layout-frame` | | | | plan: `tasks/3a-3b.md` |
| 3a-3b.2 | Desktop app bar and menus restyled, unique menu ids | 3a-3 | 3a-3b.1 | todo | `phase3/3a-3b.2-desktop-bar` | | | | plan: `tasks/3a-3b.md` |
| 3a-4.1 | Notifications: `useNotifications`, panel, button, one request | 3a-4 | 3a-3b.2 | todo | `phase3/3a-4.1-notifications` | | | | plan: `tasks/3a-4.md` |
| 3a-4.2 | Mobile bar and drawer restyle, `header.js` deleted | 3a-4 | 3a-4.1 | todo | `phase3/3a-4.2-mobile-shell` | | | | plan: `tasks/3a-4.md` |
| 3a-5.1 | Feedback primitives: Snackbar, Spinner, `PageLoader`, Modal fixes, `TabPanel` | 3a-5 | 3a-2b.2 | todo | `phase3/3a-5.1-feedback` | | | | plan: `tasks/3a-5.md` |
| 3a-5.2 | `AppDialog`, `useReauth`, `ReauthDialog` (new files only) | 3a-5 | 3a-2b.2 | todo | `phase3/3a-5.2-reauth-dialog` | | | | plan: `tasks/3a-5.md`; D9 |
| 3a-6.1 | Chips: `tokens.chip`, `RoleChip`, `StageChip` | 3a-6 | 3a-2b.2 | todo | `phase3/3a-6.1-chips` | | | | plan: `tasks/3a-6.md` |
| 3a-6.2 | Table skin, proof tables, jump-select label | 3a-6 | 3a-6.1, 3a-7 | todo | `phase3/3a-6.2-table-skin` | | | | plan: `tasks/3a-6.md`; `--update-all` allowed; 65 minutes, may split again |
| 3a-7 | Field primitives | 3a-7 | 3a-2b.2 | todo | `phase3/3a-7-fields` | | | | plan: `tasks/3a-7.md` |
| 3a-8.1 | Profile page and details | 3a-8 | 3a-3b.1, 3a-6.2, 3a-7 | todo | `phase3/3a-8.1-profile-page` | | | | plan: `tasks/3a-8.md` |
| 3a-8.2 | Account forms: EditProfile kept (D5 revised), e-mail dialog, ChangePassword | 3a-8 | 3a-2a, 3a-3b.1, 3a-5.2, 3a-7 | todo | `phase3/3a-8.2-account-forms` | | | | plan: `tasks/3a-8.md`; D5 (default revised) |
| 3a-9.1 | `DateRangeField`, used in MyProgress, scoped-CSS leak test | 3a-9 | 3a-2b.2 | todo | `phase3/3a-9.1-date-range` | | | | plan: `tasks/3a-9.md` |
| 3a-9.2 | Progress page, recent tasks, scheduled mails | 3a-9 | 3a-9.1, 3a-3b.1, 3a-6.2, 3a-7 | todo | `phase3/3a-9.2-progress-mails` | | | | plan: `tasks/3a-9.md` |

Parallel waves and the conflict map: `tasks/3a-overview.md`. The 11 cards ship as 21 PRs (P-102); a part longer than about 60 agent minutes splits at its task boundary.

## Stage 3b: projects (`stage-3b.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3b-1 | Project list, filters, bookmarks | 3b-1 | 3a | todo | `phase3/3b-1-project-list` | | | | |
| 3b-2 | Project page shell and tab rule | 3b-2 | 3a | todo | `phase3/3b-2-project-shell` | | | | uses the `tab` field of 3.0-4a |
| 3b-3a | Task table surface | 3b-3 | 3b-2 | todo | `phase3/3b-3a-task-table` | | | | |
| 3b-3b | Task table toolbar | 3b-3 | 3b-3a | todo | `phase3/3b-3b-task-actions` | | | | D9 |
| 3b-4 | All Tasks and the shared search popup | 3b-4 | 3b-3a | todo | `phase3/3b-4-all-tasks` | | | | |
| 3b-5 | Super-check tasks | 3b-5 | 3b-3b, 3b-4 | todo | `phase3/3b-5-supercheck` | | | | D9 |
| 3b-6 | Members, add and invite users | 3b-6 | 3a | todo | `phase3/3b-6-members` | | | | D9, D11, D19; gates 3c-1 |
| 3b-7 | Reports, project analytics, chart palette | 3b-7 | 3a | todo | `phase3/3b-7-reports-analytics` | | | | defines `chartPalette` |
| 3b-8 | Project settings: basic, read-only, logs | 3b-8 | 3b-2 | todo | `phase3/3b-8-project-settings` | | | | |
| 3b-9a | Advanced operations | 3b-9 | 3b-8 | todo | `phase3/3b-9a-advanced-operations` | | | | D9 |
| 3b-9b | Delete tasks, de-allocate users | 3b-9 | 3b-9a, 3b-6 | todo | `phase3/3b-9b-delete-deallocate` | | | | D9, D11 |
| 3b-10a | Create annotation project | 3b-10 | 3a | todo | `phase3/3b-10a-create-annotation-project` | | | | |
| 3b-10b | Create collection project | 3b-10 | 3b-10a | todo | `phase3/3b-10b-create-collection-project` | | | | |

## Stage 3c: workspaces, organisation, admin (`stage-3c.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3c-1 | Details page shell, workspace list | 3c-1 | 3b-6 | todo | `phase3/3c-1-details-shell` | | | | |
| 3c-2 | Workspace projects, members, managers | 3c-2 | 3c-1 | todo | `phase3/3c-2-workspace-tabs` | | | | D9 |
| 3c-3 | Workspace and organisation settings | 3c-3 | 3c-1 | todo | `phase3/3c-3-settings` | | | | D9 |
| 3c-4a | Workspace reports | 3c-4 | 3c-1 | todo | `phase3/3c-4a-workspace-reports` | | | | D16 (live report mails) |
| 3c-4b | Organisation reports | 3c-4 | 3c-1 | todo | `phase3/3c-4b-organisation-reports` | | | | Payment report unverified |
| 3c-5 | Admin dashboard | 3c-5 | 3a | todo | `phase3/3c-5-admin-dashboard` | | | | D18 |
| 3c-6 | Admin users and edit dialog | 3c-6 | 3c-5 | todo | `phase3/3c-6-admin-users` | | | | D9 |

## Stage 3d: datasets, analytics, transliteration (`stage-3d.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3d-1 | Dataset list | 3d-1 | 3a | todo | `phase3/3d-1-dataset-list` | | | | |
| 3d-2a | Dataset page shell, items table, search popup | 3d-2 | 3b-6, 3b-10a | todo | `phase3/3d-2a-dataset-details` | | | | |
| 3d-2b | Dataset projects, logs, reports tabs | 3d-2, 3d-3 | 3d-2a | todo | `phase3/3d-2b-dataset-tabs` | | | | |
| 3d-3 | Dataset settings, upload, delete, de-duplicate | 3d-3 | 3d-2a | todo | `phase3/3d-3-dataset-settings` | | | | D9 |
| 3d-4 | Create instance, automate datasets | 3d-4 | 3a | todo | `phase3/3d-4-create-and-automate` | | | | D2 |
| 3d-5 | Create dataset and project page | 3d-5 | 3a-3, 3d-1 | todo | `phase3/3d-5-create-dataset-and-project` | | | | D1 |
| 3d-6a | Task analytics, organisation id | 3d-6 | 3b-7, 3c-1 | todo | `phase3/3d-6a-task-analytics` | | | | D6 |
| 3d-6b | Meta analytics | 3d-6 | 3d-6a | todo | `phase3/3d-6b-meta-analytics` | | | | |
| 3d-7a | Advance analytics | 3d-7 | 3d-6a | todo | `phase3/3d-7a-advance-analytics` | | | | |
| 3d-7b | Performance analytics | 3d-7 | 3d-7a | todo | `phase3/3d-7b-performance-analytics` | | | | |
| 3d-8 | Transliteration page | 3d-8 | 3a-5, frontend PR #4 decided | todo | `phase3/3d-8-transliteration` | | | | D12 |

## Owner decisions (D8 and D14 decided, the rest pending)

**Owner decisions on the 3.0-3a plan, 2026-12-19 (defaults accepted):** `owner` stays a superuser (P-53, K-58); the split into 3.0-3a and 3.0-3a2 stands (P-52); K-57 (role-6 list errors) stays pinned as today's behaviour and is asked again at 3b-1; passwords are generated into the git-ignored `ops/preview/.state/accounts.local.json` and CI generates its own per-run passwords (P-49).

**Owner instruction, 2026-12-19:** the restyle cards of stage 3a may start once 3.0-3a and 3.0-3b are merged (with the
split of P-52 that includes 3.0-3a2, which 3.0-3b needs anyway); the rest of stage 3.0 (3.0-2b, 3.0-4a onwards) runs
in parallel with them.

Asked one at a time, at the task named, with the default and its consequence (`README.md`, "Asking the owner for a
go"). The default applies in the plans until the owner answers. Full text and outcomes: `DECISIONS.md`.

| ID | Default | Asked at | State |
|---|---|---|---|
| D8 | Branch protection on both forks (PR plus required checks) | start of 3.0, before 3.0-1 (applied in 3.0-9) | **decided 2026-12-18: yes**; applied in 3.0-9 once the six checks exist, nothing applied before |
| D14 (review Q2) | Pin one backend sha in `ops/ci/core-ref` for preview, recorder and `e2e-real`; bump by a small PR (initial pin `7b3bcb30`) | before 3.0-2a merges (question text in `tasks/3.0-2.md`) | **decided 2026-12-19: A** (a pinned sha, starting at `7b3bcb30`; `ops/ci/core-ref` created by 3.0-2a) |
| D15 (review Q3) | Screenshots and axe on roles 5 and 1 (6 and 1 for role-6-only views); role 6 covered by Jest and mocked e2e | before 3.0-4b merges | pending (new) |
| D10 | Commit PNG baselines, two roles, 1440 and 390 px (96 at first, about 185 by the end of 3d) | before 3.0-6b merges | pending |
| D13 (review Q1) | Release once per stage (plus urgent fixes) by dispatch from `master` | before 3.0-7 merges | pending (new); the default is implemented by 3.0-7b (P-135) |
| D17 (review Q5) | Accept the API hostname and mailbox in public assets; keep them as repository secrets so logs mask them | before 3.0-7 merges | pending (new); the default is implemented by 3.0-7b (P-135) |
| D3 | Client-side route guard mirroring the backend, "Not available for your role" page | 3a-3 | pending |
| D4 | One navigation table for desktop and mobile (roles 1-3, 4, 5-6 as tabled) | 3a-3 | default applied in 3a-3.1 (#39) |
| D7 | Keep the Help link, labelled "Shoonya (AI4Bharat) FAQ" | 3a-3 | default applied in 3a-3.1 (#39) |
| D9 | One accessible re-auth dialog instead of `window.alert`, same calls | 3a-5 | pending |
| D5 | `/edit-profile` redirects to your profile; duplicate deleted after a release | 3a-8 | pending |
| D11 | Replace the two hard-coded super-checker PINs with the password check | 3b-6 | pending (new) |
| D19 | Fix the Remove buttons so each tab removes from its own list for roles 4, 5, 6 | 3b-6 | pending (new) |
| D16 (review Q4) | Add the `reports` queue to the live default worker in a small backend PR | before 3c-4a | pending (new) |
| D18 (review Q6) | Hide the always-failing Queued Tasks Status tab | 3c-5 | pending (new) |
| D2 | Hide automate model options with no working service | 3d-4 | pending |
| D1 | Remove the dead "Create Dataset & Project" entry and route (404), file out of the bundle | 3d-5 | pending |
| D6 | Analytics use the signed-in user's organisation | 3d-6a | pending |
| D12 | Move the glossary components to phase 4 | 3d-8 | pending (new) |
