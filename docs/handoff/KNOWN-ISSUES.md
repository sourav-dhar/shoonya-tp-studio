# Phase 3 known issues and traps (living list)

What is wrong or dangerous in the code today, and which card deals with it. Sources: the inventory's surprises
(`phase3-inventory.md` section 8), the design's trap list, and what the planning session found by grep on
2026-12-18 (marked "planning"). A session that finds a new trap adds a row; a card that resolves one sets the status
to `resolved in <card> (<PR>)`. Statuses: `open`, `pinned` (kept on purpose, covered by a test), `resolved`.

## Issues

| ID | Issue | Where | Handled by | Status |
|---|---|---|---|---|
| K-1 | No route is role-gated; only nav links hide. | `src/web.route.js` | 3a-3 (D3) | open |
| K-2 | Settings gear gate is always true (`A !== r \|\| B !== r \|\| C !== r`). | `DetailsViewPage.jsx:295-297`, `DatasetDetails.jsx:159` | harmless behind the 3a-3 guard; pinned in 3c-1, 3d-2a (code unchanged) | pinned |
| K-3 | Desktop and mobile navigation follow different rules (manager has Datasets only on mobile, owner has Admin only on desktop). | `Header.jsx:347-663` | 3a-3 (D4) | open |
| K-4 | "Create Dataset & Project" calls backend endpoints that do not exist (`validate_pipeline_csv`, `pipeline_dataset_language`, `pipeline_dataset_stats`). | `CreateDatasetAndProject.jsx` | 3d-5 (D1) | open |
| K-5 | Automate Datasets offers AI4Bharat IndicTrans, IndicTrans V2, Dhruva ASR and Google vision; whether any works on this fork is unknown. | `InterAutomateDataset.jsx:286-295`, `PopulateAiModel.jsx:262-272` | 3d-4 (D2) | open |
| K-6 | Hard-coded AI4Bharat references: Help link (D7, 3a-3), glossary host (D12), transliteration host (frontend PR #4, parked item P1), landing credit, `localisation.js:2`, `public/ai4bharat*.png`, `languages.js` author. | several | as listed; the landing credit is attribution and stays | open |
| K-7 | Task Analytics requests organisation id 1. `MetaAnalytics` already uses the user's organisation (planning: the inventory said both). | `redux/actions/api/Progress/TaskAnalytics.js:11-13` | 3d-6a (D6) | open |
| K-8 | `ProgressPage.jsx` exports a component named `ProfilePage`; `/edit-profile` duplicates the profile form; the List/Card components are named the wrong way round (the UI is right: "List" shows the table). | `ProgressPage.jsx:20`, `EditProfile.jsx`, `ProjectList.jsx`, `DatasetList.jsx` | 3a-9 (rename), 3a-8 (D5); names pinned in 3b-1, 3d-1 | open |
| K-9 | Shell bugs: scroll listener added per render (a leak), Escape listener removed and re-added per render (churn, not a leak: no fix, review M14), `Menu key` object, popovers that never open, modal `onClose` returns the function, `Modal` backdrop never closes. | `Layout.js:79-83`, `Header.jsx:194-199, 1229, 1238`, `Modal.jsx:6, 41` | 3a-3, 3a-3b, 3a-5 | open |
| K-10 | `theme.js` duplicate and dead keys: intended table heights, hidden filter chips and capitalised cells never apply. | `theme.js` (inventory 1.2) | 3a-2b | open |
| K-11 | Re-auth through the Login API with `window.alert("Invalid credentials...")` in **11** files (planning; the inventory listed 8): `TaskTable`, `SuperCheckerTasks`, `MembersTable`, `DeleteProjectTasks`, `DeallocationAnnotatorsAndReviewers`, `DeleteDataItems`, `DeduplicateDataItems`, `AdvancedOperation`, `Annotators`, `ManagersTable`, `WorkspaceSetting`. Also the demotion `alert()` in `Admin/EditProfile.jsx:216`. | grep `window.alert` | D9: 3b-3b, 3b-5, 3b-6, 3b-9a, 3b-9b, 3c-2, 3c-3, 3c-6, 3d-3 | open |
| K-12 | Super-checker removal and super-checker de-allocation are confirmed by hard-coded client-side PINs, visible in the public bundle (planning). | `MembersTable.jsx:660`, `DeallocationAnnotatorsAndReviewers.jsx:270` | 3b-6, 3b-9b (D11) | open |
| K-13 | Layout and header geometry computed once from `window.innerHeight/innerWidth` at module load. | `LayoutStyles.js:20-30`, `header.js:4-10` | 3a-3b | open |
| K-14 | `Snackbar` builds its own default theme per render; the `Spinner` overlay blocks the page without a focus trap. | `Snackbar.jsx:9-18`, `Spinner.jsx` | 3a-5 | open |
| K-15 | `TaskTable` defines `textLabels` twice; `ProjectDetails` Reports and Analytics tabs carry a dead `onClick`. | `TaskTable.jsx:1043, 1065`, `ProjectDetails.jsx` | 3b-3a, 3b-2 | open |
| K-16 | Near-duplicates: `TaskTable`/`SuperCheckerTasks` (about 1,000 lines), organisation versus workspace analytics (330 and 48 differing lines). | `component/Project`, `container/Progress` | not de-duplicated in phase 3 (P-22); later clean-up | pinned |
| K-17 | Bookmarks are a fork-only backend feature. | `/projects/user-projects/`, `/bookmark/` | 3b-1 (real-backend test) | pinned |
| K-18 | The task-table row link depends on the project type name (`Acoustic*`, `VerbatimTranscriptionCharacterTagging`, an OCR-table type absent from this fork's registry); `QuestionAnswerEditing`, `SummarizationEditing`, `TextAuditing` use the generic path (not re-verified). | `TaskTable.jsx` row builder | pinned in 3b-3a; generic path checked in its preview | open |
| K-19 | `<html lang="en">` is fixed; Bengali and Chakma content is not language-tagged; no landmarks or h1 inside the app; 26 unnamed icon buttons. | `public/index.html:2`, inventory 1.10 | landmarks and h1: 3a-3b; buttons: each card; `lang` tagging of content: not assigned (needs a content decision, phase 4-5) | open |
| K-20 | Info cards show `labeled_task_count` as "Unassigned Review Tasks" and `reviewed_task_count` as "Unassigned Super Check Tasks" (may be right; not verified against the backend). | `ProjectDetails.jsx:168-180` | 3b-2 pins and checks on the real backend | open |
| K-21 | The selected project tab is a redux index shared by all projects; an index beyond the visible tabs leaves an empty panel (planning, from reading the code; verify). | `ProjectDetails.jsx:185` | 3b-2 `fix:` | open |
| K-22 | Every role sees the Annotation Tasks tab at project stage 1 (`isAnnotators` includes `project_stage === 1`). | `ProjectDetails.jsx:191-195` | today's rule; pinned in 3b-2 | pinned |
| K-23 | Removing a static route lets `datasets/:datasetId` match its URL (react-router ranks static first only while it exists); a first-match loop over `ROUTE_ACCESS` has the same problem. | `web.route.js:224-256` | 3d-5 keeps an explicit 404 route; 3a-3's `rolesFor` must rank static before `:param` patterns | open |
| K-24 | `react-date-range` default CSS is imported globally by several files and styles `.rdr*` everywhere. | 11 users (inventory 1.7) | 3a-9 builds `DateRangeField`; each adopter removes its import (P-26) | open |
| K-25 | `DataitemsTable` offers 10 to 8,000 rows per page (planning; the inventory said up to 1,000). | `DataitemsTable.jsx:348` | 3d-2a keeps the options; tests use 1,000 | pinned |
| K-26 | `IndicTransliterate/index.css` is global (red hover, `!important`) and loaded eagerly; the annotation screens use it too. | `src/IndicTransliterate/index.css` | not edited in phase 3; 3d-8 scopes page overrides | open |
| K-27 | `/my-organization/<id>` shows the signed-in user's organisation whatever the id. | `DetailsViewPage.jsx` | pinned in 3c-1 | pinned |
| K-28 | The organisation "Payment" report's backend support is not verified. | `OrganizationReports.jsx:162, 394-406` | 3c-4b checks on the real backend | open |
| K-29 | Transliteration tests (`XlitInput.test.jsx`, `e2e/transliteration.spec.js`) exist only on the unmerged branch of frontend PR #4; `master` has none. | inventory correction 1 | 3d-8 | open |
| K-30 | Glossary components appear only inside the annotation screens. | `container/Glossary/*` | D12 (phase 4) | open |
| K-31 | `MUIDataTable-vertical` class effect copied into 28 files is probably a no-op (mui-datatables 4 uses `MUIDataTable-*`). | e.g. `TaskTable.jsx:206-210` | do not touch without a test (3a-6 rule) | pinned |
| K-32 | Pull-disabled reasons live only in a Tooltip on a disabled button (unreachable by keyboard). | `TaskTable.jsx:1271` | 3b-3b `fix:` | open |
| K-33 | Dead files (zero importers) and the card that deletes them (P-25): `Autocomplete`, `StandardTextField` (3a-7); `Project/AnnotateTask.jsx` (3b-2); `Tabs/AnnotatorsTable.jsx`, `Tabs/SettingsTable.jsx` (3c-2); `Progress/Workspace/ProgressList.jsx` (3d-6a). Not yet assigned: `common/Card.jsx`, `common/UserCard.jsx`, `common/DragAndDrop.jsx` (the only `material-ui-dropzone` user), `styles/GlobalStyles.js`: any card touching `component/common` may delete them with the grep. | inventory 2.8 | as listed | open |
| K-34 | `Header` imported but unused. | `ProjectDetails.jsx:14`, `CreateNewDatasetInstance.jsx`, `CollectionProject.jsx` | 3b-2, 3d-4, 3b-10b | open |
| K-35 | Project and dataset logs need Celery result rows; the seed may not produce them. | `ProjectLogs.jsx`, `DatasetLogs.jsx` | 3b-8, 3d-2b record what the preview shows | open |
| K-36 | Logout runs `localStorage.clear()`, which also drops saved list filters. | `Header.jsx` user menu | today's behaviour, pinned in 3a-1 | pinned |
| K-37 | Notifications are fetched by both `Header` and `MobileNavbar`. | `Header.jsx:117-171`, `MobileNavbar.jsx:40-94` | 3a-4 | open |
| K-38 | Visual baselines grow past D10's "about 90": 96 at 3.0-6b, about 185 after the tab and state views of 3a-3d (planning count). | `e2e/__screenshots__` | D10 (pending); 3.0-6b has a size fallback (25 MB) | open |
| K-39 | Three "P" namespaces: design principles `P1`-`P7`, planner decisions `P-n`, parked items outside the repo. | docs | naming note in `DECISIONS.md` | resolved (planning) |
| K-40 | Seven report-mail Celery tasks use `queue="reports"` (`organizations/tasks.py:586,1155,1481`, `workspaces/tasks.py:584,770,1914`, `functions/tasks.py:800`); the live compose runs only `default` and `functions` workers, so those mails never leave (review I2). | backend compose files | preview fixed in 3.0-2a (the worker consumes `-Q default,functions,reports`); live: D16 before 3c-4a | open |
| K-41 | Admin "Queued Tasks Status" always answers 500: `query_flower` does `int(os.getenv("FLOWER_PORT"))`, which raises `TypeError` with no Flower configured, and only `RequestException` is caught (review I3). | backend `tasks/utils.py:36-42`, `QueuedTasksDetails.jsx` | 3c-5 hides the tab (D18); backend fix later | open |
| K-42 | Precedence trap in the `MembersTable` Remove buttons: `:441` and `:454` are `A \|\| B \|\| C && D && (<button>)`, so roles 4 and 5 see no reviewer or super-checker Remove, and the annotator Remove (`:428`, member path) shows on every tab; the super-checker PIN path is reachable only by role 6 (review I7). | `MembersTable.jsx:428-460` | 3b-6 pins it per role and tab; fix only with D19 | open |
| K-43 | `common/Modal.jsx:41` sets `disableEscapeKeyDown`; Escape closes the transliteration modal only through Header's window listener (review I7). | `Modal.jsx`, `Header.jsx:189-199` | 3a-1 pins it; 3a-5 `fix:` makes Escape close every Modal | open |
| K-44 | `store.js` uses `persistCombineReducers` but no `persistStore` or `PersistGate` runs, so nothing is persisted or rehydrated; plans must not rely on redux-persist (review M9). | `src/redux/store/store.js` | 3a-1, 3a-3 notes corrected | pinned |
| K-45 | Public release assets and Actions logs would carry the live API hostname (it embeds the server address) and the project mailbox (review I13). | `release.yml` | 3.0-7 stores both as repository secrets (masked in logs); the bundle still contains them: D17 | open |
| K-46 | Postgres sequences are not transactional: a rolled-back seed run still consumes ids, so the next seed's ids differ from the recorded manifest (review B2). | seed, fixtures | record only after `preview.sh up --reset --ci-env`; the contract test compares manifests first | pinned |
| K-47 | Visual baselines rendered on the owner's Apple-silicon Mac (arm64), even in the Linux image, never match CI on amd64 (review B1). | `scripts/visual-update.sh` | baselines written only by the CI `visual-update` job (P-11) | resolved (planning) |
| K-48 | An invite sent during a preview with a non-`.invalid` address creates a user outside `@preview.shoonya.invalid`; the next `preview.sh up` refuses to seed (exit 6) (review I5). | preview | checklists use `.invalid` addresses; `scripts/preview.sh up --reset` recovers | pinned |
| K-49 | Upstream `.github/workflows/build-release-{demo,develop2,prod}.yaml` (AI4Bharat Azure deploys) remained, skipped by a repository condition (review M11). | `.github/workflows/` | deleted in 3.0-1a (#16, P-28) | resolved in 3.0-1a (#16) |
| K-50 | The dates of several screens come from `new Date()` (for example `PerformanceAnalytics.jsx:160-205`, `MyProgress.jsx:46`), so recorded request keys depend on the day (review I4). | analytics, progress | one `FIXED_NOW` in discover, role-mode `mockApi` and visual specs (3.0-4a) | resolved (planning) |
| K-51 | Port 4174 serves the CSP build (`playwright.config.js` webServer, `e2e/support/cspServer.js`, #6); the stage plan gives 4174 to `build-real/` (3.0-5). | `playwright.config.js` | 3.0-5 replaces the webServer list in `E2E_REAL=1` mode or uses port 4175 | open |
| K-52 | Jest coverage hung on the vendored Label Studio build (`src/ui/pages/container/Label-Studio/lsf-build/static/js/main.js`, 5.8 MB): all suites passed, then Jest never exited. | `package.json` | `jest.collectCoverageFrom` excludes `lsf-build/**`; coverage now finishes in about 10 s | resolved in 3.0-1b (#17) |
| K-53 | The lint ratchet does not force improvements into the baseline: slack left in `eslint-baseline.json` lets a later PR refill it silently (a file fixed in one PR may regress in another that never ran `lint:baseline`). Each escape trailer (`Lint-baseline-growth`, `Test-count-decrease`, `Test-skip`, `Coverage-drop`) covers the whole PR, by design. | `scripts/lint/check-lint-baseline.js` | consider failing on improvements (3.0-1b or later) | open; 3.0-1b (P-44) decided that improvements are reported (a coverage rise of 0.2 points or more is a notice), not enforced; revisit in 3.0-9 |
| K-54 | Nothing protects the gates themselves: a PR may edit `ci.yml`, `scripts/ci`, `scripts/lint`, the baselines, `playwright.config.js` or `package.json` (`config.pwProjects` is the list of Playwright projects CI runs and counts) and pass its own (changed) checks. | `.github/`, `scripts/` (including `scripts/bundle/**`, `scripts/handoff-check.sh`, `scripts/tests/**`), `docs/handoff/coverage-baseline.json`, `package.json` (`jest`, `build:preview`, `config.pwProjects`) | 3.0-9: CODEOWNERS for those paths (and `package.json`), "Require review from Code Owners", and approval for workflow runs from outside contributors, with the D8 branch protection | open |
| K-55 | CI hygiene: (a) the deleted Azure workflows still show as active in the Actions tab until 3.0-1a merges; (b) the master-push concurrency group `ci-refs/heads/master` lets a newer push replace a pending run of an earlier one (consider `cancel-in-progress: false` for pushes); (c) `BASE_REF` is `HEAD^1`, which is the base only while the run checks out the pull-request merge commit (a step fails the job otherwise); a future merge queue needs a `merge_group:` trigger and its own base; (d) the actions in `ci.yml` (`checkout`, `setup-node`, `cache`, artifacts at `@v4`) run on a Node 20 runtime that GitHub is retiring. | `.github/workflows/ci.yml` | bump the actions in a small PR; (b) in 3.0-9 | open |
| K-56 | The backend image downloads the nltk `punkt` data at build time (`backend/Dockerfile`, `nltk.download('punkt')` from `raw.githubusercontent.com`): without network the build stalls (an attempt on 2026-12-19 hung 75 min, then failed with `Errno 101`). A cold build otherwise takes about 7 min (pip 2-6 min). | backend `Dockerfile`; preview first build, `e2e-real` (3.0-5) | 3.0-2a documents it (`PREVIEW.md` troubleshooting); a backend card vendors the data or adds a retry with a time limit | open |

## Design trap list (binding; each has an owner)

| Trap | Handled by |
|---|---|
| Dead and duplicate keys in `theme.js` (fixing them changes table heights and casing): pin with screenshots first | 3a-2b (4 views pinned before) |
| The global `MuiPaper` rule restyles every dialog and menu | 3a-2b |
| `tableTheme` `FormControl padding: 24px` | 3a-2b, 3a-6 |
| `Snackbar` builds its own theme | 3a-5 |
| JSS (`makeStyles`) versus emotion order (`!important` in `header.js`) | 3a-3b, 3a-4 (`header.js` deleted), 3b-5 (`@mui/styles` in `SuperCheckerTasks`) |
| Imperative `getElementById(...).style.color` on table header icons | 3b-3a, 3b-4, 3d-2a (P-23) |
| `Layout` geometry from `window.innerHeight` at load | 3a-3b |
| `TaskTable` and `SuperCheckerTasks` hand off to the annotation screens through `localStorage` | 3b-3a, 3b-3b, 3b-5 pin every key |
| Role and stage chips carry meaning | 3a-6 (`RoleChip`, `StageChip`, text always present) |
| Charts take colours as data | 3b-7 (`chartPalette`), 3d-6a/b, 3d-7a/b |
| `react-date-range` global CSS | 3a-9, P-26 |
| Hidden file inputs driven by labels | 3a-8 (photo), 3b-6 (CSV), 3d-3 (upload) |
| Re-auth dialogs inside table cells | 3a-5 (`ReauthDialog`), adopters in K-11 |
| RTL typing injection and the `rtltypingchange` event used by the OCR screens | pinned in 3a-1; untouched by 3a-3b, 3a-4, 3d-8 |
