# Stage 3b task plans: overview, waves, conflict map

Written 2026-12-19 by a planning session (Opus, high effort) on `origin/master` `64c977a6`, before stage 3a and most of
stage 3.0 exist. It holds what every 3b task plan shares: the global constraints (section G), the estimates and the
proposed splits, the parallel waves, the conflict map of shared files, the seed facts the plans use, the rows and
decisions proposed for the handoff files, and what could not be verified. Each card's own plan is `tasks/<id>.md`
next to this file. Cards: `docs/superpowers/plans/phase3/stage-3b.md`. Where a plan and its card disagree, the plan
wins and says why (each plan's table "Where the code disagrees with the card").

Plans: `3b-1.md`, `3b-2.md`, `3b-3a.md`, `3b-3b.md`, `3b-4.md`, `3b-5.md`, `3b-6.md`, `3b-7.md`, `3b-8.md`,
`3b-9a.md`, `3b-9b.md`, `3b-10a.md`, `3b-10b.md`.

## G. Global constraints (every 3b plan)

**Preconditions.** A 3b plan starts only when stage 3a is merged (the contracts table at the top of `stage-3a.md`:
`renderWithProviders` with `role`/`preloadedState`, `mockHttp`, `userForRole`, `PageHeader`, `AppDialog`,
`ReauthDialog`, `useReauth`, `common/TabPanel` without its `<p>`, `baseTableOptions`, `TableFooterPager`,
`TableHeaderSearchButton`, `EmptyState`, `RoleChip`, `StageChip`, labelled `MenuItems`, `FormSection`, `FormActions`,
`DateRangeField`) and stage 3.0 is merged (`e2e/routes.js` with `tab`/`steps`, recorded role fixtures, `mockApi` role
mode, `signInAs`, `e2e-real/` with `loginViaUi`/`apiToken`/`manifest`, the axe and layout ratchets, the CI-only visual
baselines). Each plan's Task 0 checks the files exist and stops (`blocked`) if one is missing; it then re-reads the
line numbers it cites, because stage 3a will have moved them (3a-2a removes MUI 4, 3a-6 skins `ProjectCardList`,
3a-7 changes `MenuItems`, 3a-9 changes `RecentTasks`).

**Stack facts.** React **18.2** (the brief and some cards say 17; `src/index.js` uses `createRoot` under
`StrictMode`, so dev-mode mount effects run twice; Jest does not use StrictMode), MUI 5.14, mui-datatables 4.3,
react-router 6, Chart.js 3.9 with react-chartjs-2 4, react-date-range 1.4, date-fns 2.30. API base in Jest and mocked
e2e: `http://api.test`. Endpoint prefixes: `/projects/`, `/task/`, `/data/` (datasets), `/users/`, `/workspaces/`.

**Commits and branches (README).** One PR per row of the split tables, branch names as given, from `origin/master`.
Order inside a PR: `test(<id>): pin ...` (characterization, green on the unchanged code; only test files, test helpers,
`e2e/` and `docs/handoff/test-baseline.json`), then each `fix(<id>): ...` preceded by `test(<id>): failing test for
...` (or the failure shown in its body), then `style(<id>): ...` commits that never edit a pinned test, then view,
baseline and docs commits. A deliberate change to a pinned test carries `Characterization-change: <reason>` (D9, D11,
D19, a named visible change). Stage files by name, never `git add -A`. Execution commits end with
`Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

**Public repository.** No server address, host name, real e-mail, key path, home-directory path or secret in any file,
commit or PR body. Test addresses only on `preview.shoonya.invalid` (or another `.invalid` domain on purpose). The two
client-side PIN literals (D11) are never printed, quoted or used in a test: tests type a wrong value only. Before each
commit: `git diff --cached | grep -nE '@[a-z0-9-]+\.[a-z]' | grep -vE '\.invalid|noreply@anthropic'` prints nothing.

**Fonts.** Keep the current fonts: no change to `src/ui/theme/fonts.js`, no new `@fontsource` package. Removing a
`fontFamily: "Roboto..."` literal means inheriting the theme's body stack (which is Roboto with the Bengali and Chakma
faces), never naming another font. `Dataset.js` (`DatasetStyle`, 70 users) is not edited by any 3b card; a card stops
using its classes in its own files.

**Ratchets.** `npm run test:ci` (all Jest), `npm run lint:check` (no file gains a problem per rule; new files
lint-clean; after improvements `npm run lint:baseline`, committed), `npm run counts:update` after adding tests (and
`counts:update-skipped` after a Playwright run that skips), coverage stays above `docs/handoff/coverage-baseline.json`
(the new tests raise it), `npm run build:preview && npm run bundle:check` advisory locally (CI's Node 22 decides; no 3b
card adds a dependency, so no `Bundle-budget-raise:` is expected), axe and layout baselines only shrink, visual
baselines only for the views on the PR's `Visual-views:` line and written only by `scripts/visual-update.sh --update
'<ids>'` (CI, amd64), fixtures re-recorded (`scripts/preview.sh up --reset --ci-env && npm run fixtures:discover &&
npm run fixtures:record`) whenever a view is added or a request changes, after rebasing on the newest `master`.

**Literal scan (goal 1)** at PR time on the PR's files:
`grep -nE '#[0-9a-fA-F]{3,8}\b|rgba?\(|Roboto|Rowdies' <files>` prints nothing, or only exceptions the PR names.

**Owner decisions.** Pending decisions are applied with their defaults (README). Never stop to ask: the controller asks
one question per PR, in the go message, for the decision that PR applies (D9 at the first adopter, D11 and D19 at
3b-6a, D20 at 3b-9a1). If the owner declines a default, the plan names the commit to drop.

**Real-backend checks.** After 3.0-3b (PR #21) merges: `scripts/preview.sh up --reset` (seed with 13 projects; ids in
`ops/preview/.state/manifest.json`), `scripts/e2e-real.sh <spec>` for the card's spec, then the preview walk with the
accounts the plan names (`scripts/preview.sh accounts` prints them; never copy a password anywhere). Mutation specs use
their own uniquely named entities (`(e2e <run id>)`) or the reserved ones, and restore what they change (P-24).

**Estimates.** "Hands-on" is agent working time (writing tests, code, running local layers). "Wall clock" adds CI (about
20 minutes per push), one `visual-update` dispatch, fixture re-recording, up to three Sonnet review rounds and the
preview reset. A PR whose hands-on estimate is above about 60 minutes names a cut line in its plan.

## Estimates and splits

The 13 cards become **26 PRs** (each about 40-70 minutes hands-on). Totals: **about 24.75 hours hands-on, about 44.5
hours wall clock if run one after another, about 14 hours along the critical path** with the waves below.

| Card | PRs | Hands-on (min) | Wall clock (h) | Why split |
|---|---|---|---|---|
| 3b-1 | 3b-1a list and filter / 3b-1b bookmark star | 70 / 40 | 2.0 / 1.5 | 115 min; disjoint files |
| 3b-2 | 3b-2a pin, fix, dead code / 3b-2b restyle | 55 / 50 | 1.5 / 1.75 | 105 min; one file |
| 3b-3a | 3b-3a1 pin and fix (search) / 3b-3a2 skin and view | 65 / 60 | 1.75 / 1.75 | 135 min; one file |
| 3b-3b | 3b-3b1 pull and start / 3b-3b2 de-allocate and find-replace (D9) | 60 / 65 | 1.75 / 2.0 | 125 min; one file, two regions |
| 3b-4 | 3b-4a shared popup (three users) / 3b-4b All Tasks table | 50 / 55 | 1.5 / 1.75 | 110 min |
| 3b-5 | 3b-5a pin and D9 / 3b-5b restyle and dead panel | 60 / 50 | 1.75 / 1.75 | 110 min; one file |
| 3b-6 | 3b-6a remove (D19, D11, D9) / 3b-6b add and invite dialogs / 3b-6c table and views | 60 / 50 / 60 | 1.75 / 1.5 / 2.0 | 180 min; five call sites |
| 3b-7 | 3b-7a palette and analytics / 3b-7b reports | 60 / 55 | 1.75 / 1.75 | 120 min; disjoint files |
| 3b-8 | 3b-8a shell, basic, read-only / 3b-8b logs | 60 / 45 | 1.75 / 1.5 | 105 min; disjoint files |
| 3b-9a | 3b-9a1 pin and fix (D9, reasons) / 3b-9a2 children and restyle | 65 / 70 | 1.75 / 2.0 | 135 min |
| 3b-9b | 3b-9b1 delete tasks / 3b-9b2 de-allocate users (D9, D11) | 50 / 65 | 1.5 / 1.75 | 120 min; disjoint files |
| 3b-10a | 3b-10a1 pin and fix / 3b-10a2 restyle | 55 / 55 | 1.5 / 1.75 | 125 min; one file |
| 3b-10b | one PR | 55 | 1.5 | |

At or just above 60 minutes (3b-1a 70, 3b-3a1 65, 3b-3b2 65, 3b-9a1 65, 3b-9a2 70, 3b-9b2 65): each plan names where
to cut a third PR if its characterization step runs over 30 minutes (for example 3b-9b2 → 3b-9b3 restyle, 3b-9a2 →
child pins as their own PR, 3b-1a → filter popover restyle as its own PR).

## Dependency graph

```text
stage 3a + stage 3.0 (incl. 3.0-3b seed #21)
 ├─ 3b-1b ─┐ (merge 3b-1b before 3b-1a: shared `projects` baseline)
 ├─ 3b-1a ─┘
 ├─ 3b-2a ─ 3b-2b ─┬─ 3b-3a1 ─ 3b-3a2 ─┬─ 3b-3b1 ─ 3b-3b2 ─┐
 │                 │                    └─ 3b-4a ─┬─ 3b-4b  ├─ 3b-5a ─ 3b-5b
 │                 │                              └─────────┘
 │                 └─ 3b-8a ─ 3b-9a1 ─ 3b-9a2 ─┬─ 3b-9b1
 ├─ 3b-6a ─┬─ 3b-6c (gates 3c-1)               └─ 3b-9b2 (also after 3b-6a)
 ├─ 3b-6b ─┘
 ├─ 3b-7a, 3b-7b (3b-7a before 3d-6/3d-7)
 ├─ 3b-8b
 └─ 3b-10a1 ─ 3b-10a2 ─ 3b-10b (3b-10a2 before 3d-2a)
```

## Parallel waves (separate worktrees)

Each wave's PRs can be developed at the same time in separate worktrees
(`git worktree add <scratch dir>/<branch> -b <branch> origin/master`, one preview stack at a time: the preview uses
fixed ports, so real-backend runs and fixture recordings are taken in turns). Merges are one at a time; the PR merged
second rebases, regenerates the generated files (counts, lint baseline, fixtures, ratchets, baselines) and re-runs CI.

| Wave | PRs (parallel) | Starts when |
|---|---|---|
| 1 | 3b-1b, 3b-1a, 3b-2a, 3b-6a, 3b-6b, 3b-7a, 3b-7b, 3b-8b, 3b-10a1 | stage 3a and 3.0 merged |
| 2 | 3b-2b, 3b-6c, 3b-10a2 | their wave-1 parents merged |
| 3 | 3b-3a1, 3b-8a, 3b-10b | 3b-2b (3b-10a2 for 3b-10b) |
| 4 | 3b-3a2, 3b-9a1 | 3b-3a1, 3b-8a |
| 5 | 3b-3b1, 3b-4a, 3b-9a2 | 3b-3a2, 3b-9a1 |
| 6 | 3b-3b2, 3b-4b, 3b-9b1, 3b-9b2 | 3b-3b1, 3b-4a, 3b-9a2 (and 3b-6a for 3b-9b2) |
| 7 | 3b-5a | 3b-3b2 and 3b-4a |
| 8 | 3b-5b | 3b-5a |

Recommended concurrency: at most four PRs open at once (each fixture re-record and each `visual-update` run serialises
on the one preview stack and on CI), choosing wave-1 PRs on the critical path first (3b-2a, then 3b-6a/3b-6b because
3c-1 waits for 3b-6c, then 3b-10a1 because 3d-2a waits for 3b-10a2).

## Conflict map (files touched by more than one PR)

| File | PRs | Rule |
|---|---|---|
| `component/Project/TaskTable.jsx` | 3b-3a1, 3b-3a2, 3b-3b1, 3b-3b2 | strictly in sequence |
| `component/Project/SuperCheckerTasks.jsx` | 3b-4a (header renderer only), 3b-5a, 3b-5b | 3b-4a first |
| `component/Tabs/RecentTasks.jsx` | 3b-4a (header renderer only) | after 3a-9 |
| `container/Project/ProjectDetails.jsx` | 3b-2a, 3b-2b; 3b-1b adds one prop at `BookmarkButton` | 3b-1b's one-line change rebases trivially |
| `component/Project/ProjectCardList.jsx`, `component/common/ProjectCard.jsx` | 3b-1a, 3b-1b (the `projectTitle` prop) | 3b-1b first |
| `UserManagement/ProfilePage.jsx` | 3b-1b (one prop) | after 3a-8 |
| `component/Project/MembersTable.jsx` | 3b-6a, 3b-6c | 3b-6b uses its own test file `MembersTable.add.test.jsx` |
| `component/Tabs/AdvancedOperation.jsx` | 3b-9a1, 3b-9a2 | 3b-9b edits only its two children |
| `component/common/MenuItems.jsx` | 3b-10a1 (P-60 pass-through) | additive; any PR that touches it later keeps the props |
| `src/ui/theme/tokens.js`, `tokens.test.js` | 3b-7a (`chart`); 3b-1b only if it adds a star pair (its plan prefers the theme palette while 3b-7a is open) | one writer at a time |
| `e2e/routes.js` | 3b-1a, 3b-3a2, 3b-3b2, 3b-4b, 3b-5b, 3b-6c, 3b-7a, 3b-7b, 3b-8a, 3b-8b, 3b-9a2 | append entries in the order of the stage table; resolve by keeping both entries |
| `e2e/fixtures/real/*` | every PR that adds a view | never merge by hand: rebase, re-record, review `git diff e2e/fixtures` |
| `e2e/a11y-baseline.json`, `e2e/layout-baseline.json` | every PR with a view | rebase, re-run `RATCHET_WRITE=1` for the PR's views only |
| `e2e/__screenshots__/**/project-details--*` | 3b-1b, 3b-2b, 3b-3a1 (maybe), 3b-3a2, 3b-3b1, 3b-3b2 | the later PR re-runs `visual-update` after rebasing |
| `e2e/__screenshots__/**/projects--*` | 3b-1a, 3b-1b | as above |
| `e2e/__screenshots__/**/project-settings-advanced--*` | 3b-9a2, 3b-9b1, 3b-9b2 | as above |
| `e2e/__screenshots__/**/project-settings--*` | 3b-8a | |
| `e2e-real/create-project.spec.js` | 3b-10a1, 3b-10b | append |
| `e2e-real/advanced.spec.js` | 3b-9a1, 3b-9b2 | append |
| `e2e-real/projects.spec.js` | 3b-1b (3.0-5 creates it) | append |
| `e2e/advanced.spec.js` | 3b-9a2, 3b-9b1, 3b-9b2 | append |
| `e2e/task-actions.spec.js` | 3b-3b1, 3b-3b2 | in sequence |
| `docs/handoff/test-baseline.json`, `scripts/lint/eslint-baseline.json`, `coverage-baseline.json` | every PR | regenerate after rebase (`counts:update`, `lint:baseline`, `coverage:update` only when raising) |
| `docs/handoff/PHASE3-STATUS.md`, `DECISIONS.md`, `KNOWN-ISSUES.md`, session notes | every PR | each PR edits its own rows; rebase conflicts are textual |

## Seed facts the plans use (from PR #21, `scripts/seed/work_rows.py`)

| Key | Name | Type, stage | Facts used |
|---|---|---|---|
| `qa-published` | Kokborok QA review (seed) | QuestionAnswerEditing, 1 | 60 tasks; annotators `annotator`, `reviewer`, `frozen` (removed after pulling 5, now frozen); `annotator` pulled 40: labeled 20, draft 5, skipped 3, 12 unlabeled; task status annotated 18, exported 5; bookmarked by `annotator` and `owner` |
| `translation-review` | English to Kokborok translation (seed) | TranslationEditing, 2 | 101 tasks; reviewer `reviewer`; every review status; bookmarked by `owner` |
| `audit-supercheck` | Text audit with super-check (seed) | TextAuditing, 3 | 30 tasks; superchecker annotations: validated 12, validated_with_changes 5, rejected 2, unvalidated 6, draft 2, skipped 1 |
| `summaries-draft` | Kokborok summaries, draft (seed) | SummarizationEditing, 1 | not published, no members (publish fails: the 3b-9a check) |
| `bn-mono-translation` | Bengali to Khas Bangla (seed) | MonolingualTranslation, 1 | `annotator` pulled 10 (8 labeled, 2 unlabeled), 20 left; reserved for 3b-3b |
| `no-unassigned` | Fully assigned project (seed) | TranslationEditing, 1 | pull disabled |
| `ocr` | OCR segment categorisation (seed) | OCRSegmentCategorization | generic `task/` link (not `OCRTableEditing`) |
| `collection` | Kokborok sentence collection (seed) | MonolingualCollection | created by `manager` |
| `archived`, `contextual`, `similarity`, `dialect-editing`, `neighbour` | | | as in `PREVIEW.md` |

No audio project is seeded (K-64): audio row links are covered by Jest only. Work dates span 4 Aug-12 Dec 2026;
Logs are empty (K-68). Roles: 1 `annotator`, 2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner` (superuser; sees
the neighbour's project, K-58), 6 `admin` (project list 400, K-57).

## Proposed handoff rows (not applied here; the first execution session of each card records them)

**`PHASE3-STATUS.md`:** replace the 13 stage-3b rows with the 26 PR rows of the split table (same columns; "Inv." stays
the card's), each `todo`, branch names as in the plans; notes: 3b-6a "D11, D19 asked at its go", 3b-9a1 "D20 asked at
its go", 3b-3b2/3b-5a/3b-6a/3b-9a1/3b-9b "D9". Planning row: `plan-3b` (this PR).

**`DECISIONS.md`:**

| ID | Proposal |
|---|---|
| P-60 | `MenuItems` gains optional `required` (to `FormControl`) and `inputProps` (to `Select`), additive to the 3a-7 contract (3b-10a1). |
| P-61 | `component/Project/SuperChecker.jsx` (never rendered) is deleted by 3b-5b after the zero-importer grep (P-25). |
| P-62 | Stage 3b ships as 26 PRs (split table above); a PR above about 60 minutes of agent work names a cut line. |
| P-63 | The chart palette is `tokens.chart = { background, series[] }` (a key of its own, because `tokens.test.js` mirrors every `tokens.color` key in `index.css`) and `chartPalette(n)` cycles `series` and never returns `undefined`. |
| P-64 | Characterization pins today's double requests (reports, member removal, basic settings, auto-copy, find and replace) and per-keystroke searches; no style commit may change them; a later `fix:` needs the owner's go. |
| D20 (owner, new) | Role 5 cannot archive, export into a dataset, change the stage or delete project tasks in the Advanced tab (only role 6). Default: keep, show the reason. Asked at 3b-9a1. |

**`KNOWN-ISSUES.md`** (numbers continue after PR #21's K-70; the recording session takes the next free numbers):

| Proposed | Issue | Card |
|---|---|---|
| K-71 | A failed project create is silent (no error message: `CreateProjectAPI` has none and `Layout`'s `apiStatus` snackbar is commented out). | 3b-10a pins |
| K-72 | `createProject.data` survives a remount: reopening a create form after a create redirects to the old project. | 3b-10a, 3b-10b pin |
| K-73 | Variable parameters in the create form store the event object for text fields and drop numeric input. | later card |
| K-74 | No live link opens `/create-collection-project/<id>` (the workspace page's link is commented out). | 3b-10b notes |
| K-75 | The project filter popover does not show the saved filter; Apply after a reload overwrites it with empties. | 3b-1a pins |
| K-76 | The card view's "All" rows option drops the last project (`slice(0, -1)`). | later `fix:` |
| K-77 | A failed project-list request leaves the spinner on forever (no error message). | later `fix:` |
| K-78 | The review table's "You have too many unreviewed tasks" reason never clears. | later `fix:` |
| K-79 | `SuperCheckerTasks` and `RecentTasks` send one request per keystroke of a column search. | later `fix:` |
| K-80 | With several frozen users the super-check pull reason can be cleared by the `forEach`. | later `fix:` |
| K-81 | `MembersTable`'s Add button uses a role read once on mount; a late `me` shows it to annotators. | later `fix:` |
| K-82 | `AddUsersDialog` requests dataset details on project pages (`/data/instances/undefined`) and the dataset branch fetches organisation 1's users. | later `fix:` |
| K-83 | `ProjectLogs`' date picker had no CSS of its own (it relied on the reports files); fixed by 3b-8b's `DateRangeField`. | 3b-7, 3b-8b |
| K-84 | After a stage change the Advanced tab's stage select holds an array and the module-level options are mutated. | 3b-9a pins |

**`TESTING.md` reservations:** `summaries-draft`: 3b-6c adds and removes **`reviewer`** (a `kok-text` member; `nolang`
is in no workspace, so the project add dialog never offers it); `bn-mono-translation`: 3b-3b2's de-allocation is by
status, so it also de-allocates the annotator's two seeded unlabeled tasks (the project's unassigned count rises by
2; `up --reset` restores the seed exactly).

## Corrections to the cards (summary; details in each plan)

React 18 not 17; line numbers moved in every large file; the project-details tab rule depends on membership arrays
for roles 1-3 (the seeded `reviewer` sees four tabs on `qa-published`); the bookmark button already has a name; the
filter buttons have none; `AllTasksFilter` is not rendered by `SuperCheckerTasks`; `SuperChecker.jsx` is never
rendered; find-and-replace is unreachable; the members Add button shows for roles 2-6; the invite role split lives in
`DetailsViewPage` (3c-1); the pie has one slice per person; role 5 is disabled on four Advanced controls; the download
button posts to `download/`, not `export_project_tasks`; delete tasks is a POST; logs filter dates client-side;
`get_data_items` pages by query string; the collection form hides Create instead of disabling it; seed names changed
in PR #21 ("Bengali to Khas Bangla (seed)", no audio project, 12/2 validated/rejected, 1 Aug-12 Dec range).

## What could not be verified

- Nothing was run: this worktree has no `node_modules`, the 3a pieces and the 3.0-4/5/6 harness do not exist yet, and
  the preview stack with the projects seed needs PR #21 merged. Every fact comes from reading the code at `64c977a6`
  and PR #21's seed tables; each plan's Task 0 re-checks.
- Whether `admin` (role 6, not a superuser) can open a project's page and settings on the real backend (K-57 covers
  only the list): 3b-9a1 Task 0 checks it; the real archive test depends on it.
- Whether the backend accepts a Collection project with `variable_parameters: {}` (the form's body): 3b-10b's real
  spec finds out.
- What `frozen` sees on `qa-published` (the code hides the pull toolbar from non-members; the seed removed `frozen`):
  3b-3b2's preview records it.
- What `labeled_task_count` means against the seeded counts (K-20): 3b-2a checks.
- MUI behaviours (out-of-range `Tabs` value, Tooltip naming) were read in the installed MUI 5.14.5 sources, not run.
