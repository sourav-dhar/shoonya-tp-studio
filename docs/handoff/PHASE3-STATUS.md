# Phase 3 status

NEXT: plan approval. An independent Opus (extra-high) review of branch `docs/phase3-plan`, then the owner's go; then the controller pushes the branch and opens its PR; then task 3.0-1 (`docs/superpowers/plans/phase3/stage-3.0-pipeline.md`, "Task 3.0-1").

Updated 2026-12-18 by the planning session. One row per task; update a row whenever its state changes and move
`NEXT:` when a task merges (`scripts/handoff-check.sh` prints the `NEXT:` line, so keep it on one line starting with
`NEXT:`). States: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`. "Inv." is the
inventory's task id (section 5) each card covers; the 33 inventory tasks became 42 cards (splits explained at the top
of each stage file and in `DECISIONS.md` P-18, P-19).

## Planning

| Task | Title | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|
| plan | Design, inventory, stage plans, handoff set | in-review | `docs/phase3-plan` | not opened | | | committed locally, not pushed; see `sessions/2026-12-18-planning.md` |

## Stage 3.0: pipeline (`stage-3.0-pipeline.md`)

| Task | Title | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|
| 3.0-1 | CI hardening, lint baseline, bundle budget, count ratchet, handoff check | plan approval | todo | `phase3/3.0-1-ci-hardening` | | | | |
| 3.0-2 | Preview stack | 3.0-1 | todo | `phase3/3.0-2-preview-stack` | | | | |
| 3.0-3 | Guarded, idempotent seed | 3.0-2 | todo | `phase3/3.0-3-seed` | | | | |
| 3.0-4 | Role-aware fixtures from the real backend | 3.0-3 | todo | `phase3/3.0-4-fixtures` | | | | |
| 3.0-5 | `e2e-real` job and contract test | 3.0-4 | todo | `phase3/3.0-5-e2e-real` | | | | |
| 3.0-6 | Visual baselines, axe, 360 px, large text | 3.0-4 | todo | `phase3/3.0-6-visual` | | | | D10 asked before merge |
| 3.0-7 | Signed release workflow | 3.0-1 | todo | `phase3/3.0-7-release` | | | | owner creates the signing key (parked item P7) |
| 3.0-8 | Server pulls, verifies, switches (backend repo) | 3.0-7, backend PR #3 | todo | `phase3/3.0-8-frontend-puller` (backend) | | | | install needs the owner's go |
| 3.0-9 | Branch protection, final handoff docs | 3.0-1 to 3.0-8 | todo | `phase3/3.0-9-close-stage` | | | | D8 asked here |

## Stage 3a: shell, profile, shared pieces (`stage-3a.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3a-1 | Jest characterization kit, shell pinned | 3a-1 | 3.0 | todo | `phase3/3a-1-test-kit` | | | | |
| 3a-2a | Remove MUI 4 | 3a-2 | 3a-1 | todo | `phase3/3a-2a-remove-mui4` | | | | |
| 3a-2b | Theme foundation | 3a-2 | 3a-2a | todo | `phase3/3a-2b-theme-foundation` | | | | `--update-all` allowed |
| 3a-3 | Navigation table, route guard, 404, error boundary | 3a-3 | 3a-2b | todo | `phase3/3a-3-nav-guard-errors` | | | | D3, D4, D7 |
| 3a-3b | Desktop shell restyle | 3a-3 | 3a-3 | todo | `phase3/3a-3b-desktop-shell` | | | | |
| 3a-4 | Mobile shell and notifications panel | 3a-4 | 3a-3b | todo | `phase3/3a-4-mobile-notifications` | | | | |
| 3a-5 | Feedback primitives, re-auth dialog | 3a-5 | 3a-2b | todo | `phase3/3a-5-feedback` | | | | D9 |
| 3a-6 | Table skin, role and stage chips | 3a-6 | 3a-2b, 3a-5 | todo | `phase3/3a-6-table-skin` | | | | `--update-all` allowed |
| 3a-7 | Field primitives | 3a-7 | 3a-2b | todo | `phase3/3a-7-fields` | | | | |
| 3a-8 | Profile and account | 3a-8 | 3a-5, 3a-7 | todo | `phase3/3a-8-profile-account` | | | | D5 |
| 3a-9 | Progress page, scheduled mails, date range | 3a-9 | 3a-6 | todo | `phase3/3a-9-progress-dates` | | | | |

## Stage 3b: projects (`stage-3b.md`)

| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 3b-1 | Project list, filters, bookmarks | 3b-1 | 3a | todo | `phase3/3b-1-project-list` | | | | |
| 3b-2 | Project page shell, tab rule, `tab` views | 3b-2 | 3a | todo | `phase3/3b-2-project-shell` | | | | adds the `tab` field |
| 3b-3a | Task table surface | 3b-3 | 3b-2 | todo | `phase3/3b-3a-task-table` | | | | |
| 3b-3b | Task table toolbar | 3b-3 | 3b-3a | todo | `phase3/3b-3b-task-actions` | | | | D9 |
| 3b-4 | All Tasks and the shared search popup | 3b-4 | 3b-3a | todo | `phase3/3b-4-all-tasks` | | | | |
| 3b-5 | Super-check tasks | 3b-5 | 3b-3b, 3b-4 | todo | `phase3/3b-5-supercheck` | | | | D9 |
| 3b-6 | Members, add and invite users | 3b-6 | 3a | todo | `phase3/3b-6-members` | | | | D9, D11; gates 3c-1 |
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
| 3c-4a | Workspace reports | 3c-4 | 3c-1 | todo | `phase3/3c-4a-workspace-reports` | | | | |
| 3c-4b | Organisation reports | 3c-4 | 3c-1 | todo | `phase3/3c-4b-organisation-reports` | | | | Payment report unverified |
| 3c-5 | Admin dashboard | 3c-5 | 3a | todo | `phase3/3c-5-admin-dashboard` | | | | |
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

## Open owner decisions

Asked one at a time, at the task named, with the default and its consequence (`README.md`, "Asking the owner").
Full text and outcomes: `DECISIONS.md`.

| ID | Default | Asked at | State |
|---|---|---|---|
| D1 | Remove the dead "Create Dataset & Project" entry and route (404), file out of the bundle | 3d-5 | open |
| D2 | Hide automate model options with no working service | 3d-4 | open |
| D3 | Client-side route guard mirroring the backend, "Not available for your role" page | 3a-3 | open |
| D4 | One navigation table for desktop and mobile (roles 1-3, 4, 5-6 as tabled) | 3a-3 | open |
| D5 | `/edit-profile` redirects to your profile; duplicate deleted after a release | 3a-8 | open |
| D6 | Analytics use the signed-in user's organisation | 3d-6a | open |
| D7 | Keep the Help link, labelled "Shoonya (AI4Bharat) FAQ" | 3a-3 | open |
| D8 | Branch protection on both forks (PR plus required checks) | 3.0-9 | open |
| D9 | One accessible re-auth dialog instead of `window.alert`, same calls | 3a-5 | open |
| D10 | Commit PNG baselines, roles 6 and 1, 1440 and 390 px (about 160 files by the end) | 3.0-6 | open |
| D11 | Replace the two hard-coded super-checker PINs with the password check | 3b-6 | open (new) |
| D12 | Move the glossary components to phase 4 | 3d-8 | open (new) |
