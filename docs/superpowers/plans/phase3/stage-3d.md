# Stage 3d: datasets, analytics, transliteration page

Stage 3d restyles the dataset screens, the analytics pages (organisation and the workspace Analytics menu, which
reuse the same charts) and the transliteration page, and settles three owner decisions (D1, D2, D6). It consumes the
3a contracts (`stage-3a.md`, "Contracts"), the members table (3b-6) and the chart palette (3b-7). Each card is one
working session and writes its own plan (`docs/superpowers/plans/phase3/tasks/<id>.md`) with
`superpowers:writing-plans` first. The "Rules every 3b card follows" table in `stage-3b.md` applies unchanged. Line
counts are `wc -l` on `master` at `1d7f6acc`; paths are relative to `src/ui/pages/` unless they start with `src/`,
`e2e/`, `e2e-real/` or `public/`.
Session lengths include about 1.5 hours of fixed overhead (task plan, a CI visual run, preview `--reset`, up to
three review rounds, about 20 minutes of CI). If a task's own plan estimates more than 6 hours, the session splits
the card before coding and records the split in `PHASE3-STATUS.md` and `DECISIONS.md`. Screenshot and axe roles follow
D15 (pending; default roles 5 and 1, and 6 and 1 for the two views only role 6 may open).

**Changes to the inventory's breakdown (section 5), with reasons:**
- `DatasetSearchPopup` moves from 3d-1 to 3d-2a: the dataset list does not use it; its users are `DataitemsTable`
  and `AnnotationProject`'s preview table (grep). 3d-2a switches both (popup rule in `stage-3b.md`), after 3b-10a has
  pinned `AnnotationProject`.
- 3d-2 is split into 3d-2a (page shell, items table, search popup) and 3d-2b (Projects, Logs, Reports tabs, with
  `DatasetReports` moved here from 3d-3), so 3d-3 is only settings, upload and the destructive flows.
- 3d-6 (8 recharts charts plus 4 containers, about 3,600 lines) is split into 3d-6a (Task analytics, D6) and 3d-6b
  (Meta analytics). The workspace copies `Progress/Workspace/TaskAnalytics.jsx` and `MetaAnalytics.jsx` move into
  them because they render the same chart components (grep), so a chart restyle changes both pages at once.
- 3d-7 is split into 3d-7a (Advance: the two `ProgressAnalytics` copies, PNG and PDF export) and 3d-7b (the two
  `PerformanceAnalytics` copies). No de-duplication of the org and workspace copies (`DECISIONS.md` P-22).
- 3d-8 keeps only the `/transliteration/` page. The glossary components render only inside the annotation screens
  (Label Studio `LSF`, `ReviewLSF`, `SuperCheckerLSF`, phase 4-5, a spec non-goal): they move to phase 4 (proposed
  decision D12).

**Order:** 3d-1, then 3d-2a, then 3d-2b, 3d-3, 3d-4 in any order; 3d-5 any time after 3a-3 (it needs the 404 page);
3d-6a, then 3d-6b; 3d-7a and 3d-7b after 3d-6a (and after 3c-1, which owns the workspace Analytics tab's page); 3d-8
after frontend PR #4 is decided.

New views added by this stage (ids are permanent):

| id | path | tab or steps | roles | card |
|---|---|---|---|---|
| `dataset-projects` | `/datasets/{datasets.kok-qa}` | tab: Projects | 5 | 3d-2b |
| `dataset-logs` | `/datasets/{datasets.kok-qa}` | tab: Logs | 5 | 3d-2b |
| `dataset-reports` | `/datasets/{datasets.kok-qa}` | tab: Reports | 5 | 3d-2b |
| `dataset-settings-advanced` | `/datasets/{datasets.kok-qa}/datasetsetting` | tab: Advanced | 5 | 3d-3 |
| `dataset-upload-dialog` | `/datasets/{datasets.kok-qa}/datasetsetting` | steps: open the upload dialog (the tab and button 3d-3 names) | 5 | 3d-3 |
| `workspace-analytics-menu` | `/workspaces/{workspaces.kok-text}` | steps: tab Analytics, so its menu (Task, Meta, Advance, Performance) is open | 5 | 3d-6a |
| `analytics-meta` | `/analytics` | tab: Meta Analytics | 5, 1 | 3d-6b |
| `analytics-advance` | `/analytics` | tab: Advance Analytics | 5, 1 | 3d-7a |
| `analytics-performance` | `/analytics` | tab: Performance Analytics | 5, 1 | 3d-7b |

---

## 3d-1: Dataset list

| | |
|---|---|
| Goal | The dataset list (table and cards) and its filters in Atlas; filter persistence and the admin-only buttons unchanged. |
| Depends on | 3a-6 |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3d-1-dataset-list` |
| Decisions | none (D4 already gives managers the Datasets link) |

**Files in scope.** `container/Dataset/DatasetList.jsx` (176: buttons "Create New Dataset Instance", "Automate
Datasets", "Create Dataset & Project", the last two `disabled` unless role 6), `DatasetCardList.jsx` (387),
`DatasetCard.jsx` (176), `component/common/DatasetCard.jsx` (58), `DatasetFilterList.jsx` (190).

**Out of scope.** `DatasetSearchPopup` (3d-2a); removing "Create Dataset & Project" (3d-5, D1).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DatasetList.test.jsx` | `a filter is saved and drives the request` | `localStorage.datasetSelectedFilters` as today; `GET /data/instances/?dataset_visibility&dataset_type` query |
| | `List shows the table, Card shows the cards` | as in 3b-1 |
| | `automate and create-dataset-and-project are enabled only for role 6` (`test.each` 4, 5, 6) | |
| | `columns` | Dataset Id, Title, Type, Action |

**Restyle work.** As 3b-1: `PageHeader` ("Datasets", actions), filter popover as `FormSection`, cards from tokens
(remove `Roboto`), `EmptyState`.

**`fix:` items.** `fix(3d-1): the card view has an empty state` (as 3b-1).

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `datasets` (role 5; role 1 sees "Not available" since 3a-3); 360 px and
32 px root. Visual: `datasets`. Real backend: `e2e-real/datasets.spec.js` `manager opens Datasets from the navigation
and sees the seeded datasets of the main organisation only` (read-only).

**Risks and traps.** `localStorage.datasetSelectedFilters` shape is stored by real users: keep it.

**Preview checklist.** As `manager`: Datasets link (new since D4), list, filter by type, reload; Card view. As
`admin`: Automate enabled. As `owner`: Automate disabled with its reason visible.

**Rollback.** Revert the PR.

---

## 3d-2a: Dataset page shell, items table and the dataset search popup

| | |
|---|---|
| Goal | The dataset page header, tab bar and the server-paged items table in Atlas; `DatasetSearchPopup` freed from DOM-by-id colouring for both users. |
| Depends on | 3b-6, 3b-10a, 3a-6 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3d-2a-dataset-details` |
| Decisions | none |

**Files in scope.** `container/Dataset/DatasetDetails.jsx` (271: settings gate 159, `#FD7F23` indicator 239, tabs
240-245, local `TabPanel`), `DatasetDescription.jsx` (50), `component/common/DataitemsTable.jsx` (440: server-paged,
`rowsPerPageOptions` 10 to 8,000 at 348, dynamic columns), `container/Dataset/DatasetSearchPopup.jsx` (108); the
preview header renderer only in `container/Workspace/AnnotationProject.jsx`.

**Out of scope.** Projects, Logs, Reports tabs (3d-2b); Members tab (3b-6 done).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DatasetDetails.test.jsx` | `tabs` | Datasets, Members, Projects, Logs, Reports (the Settings tab is commented out today: confirm) |
| | `settings button for roles 4, 5, 6` | today's gate is always true (`:159`); behind the 3a-3 guard |
| `DataitemsTable.test.jsx` | `columns per dataset type` (`test.each` SentenceText, TranslationPair, QuestionAnswer) | from the fixture rows |
| | `paging and rows per page are server-side` | `POST /data/dataitems/get_data_items/` body for page 2 and 1,000 rows |
| | `a column search sends the term` | |
| `AnnotationProject.search.test.jsx` | `a preview column search sends the term` | before its header changes |

**Restyle work.** `PageHeader` (dataset name, type as subtitle, settings action); tab bar like 3b-2 with the
indicator from tokens; `common/TabPanel`; items table on the skin with `TableFooterPager` (keep every rows-per-page
option) and `TableHeaderSearchButton` in both users.

**`fix:` items.**
- `fix(3d-2a): DatasetSearchPopup does not touch the DOM by id` (as 3b-3a).
- `fix(3d-2a): column search buttons have names` in both users.

**Owner decisions.** None.

**Acceptance.** Tests green; `grep -rn '_btn").style' src/ui/pages` prints nothing (this was the last popup); axe clean on `dataset-details` (role 5); 360 px: the items table scrolls in its box; 32 px root. Visual:
`dataset-details`, `create-annotation-project`. Real backend: `e2e-real/datasets.spec.js` adds `owner pages English
to Kokborok pairs (seed) at 1,000 rows per page` (read-only).

**Risks and traps.** Risk 5; very large page sizes (up to 8,000 rows) are slow in the browser: test with 1,000.

**Preview checklist.** As `owner`: `en-kok-pairs` items, 1,000 per page, page 2; search a column; `kok-qa` and
`mixed-audit` (the 2,000-character row wraps, no sideways page scroll).

**Rollback.** Revert the PR.

---

## 3d-2b: Dataset projects, logs and reports tabs

| | |
|---|---|
| Goal | The three remaining dataset tabs in Atlas with `DateRangeField`; requests unchanged. |
| Depends on | 3d-2a, 3a-9 |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3d-2b-dataset-tabs` |
| Decisions | none |

**Files in scope.** `component/Tabs/DatasetProjectsTable.jsx` (377), `container/Dataset/DatasetLogs.jsx` (328,
`react-date-range`), `component/common/DatasetReports.jsx` (443).

**Out of scope.** Dataset settings (3d-3).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DatasetProjectsTable.test.jsx` | `rows from D instances/<id>/projects/` | columns as today |
| `DatasetLogs.test.jsx` | `task name and range drive get_async_task_results` | query as today |
| `DatasetReports.test.jsx` | `loading posts D instances/<id>/project_analytics/` | exact body |

**Restyle work.** Skin, `DateRangeField` (CSS import goes), `FormSection` for report controls, `EmptyState`.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `dataset-projects`, `dataset-logs`, `dataset-reports` (new, role 5); 360 px.
Visual: the three new views. Real backend: `e2e-real/reports.spec.js` adds `owner loads the dataset report of
Kokborok QA (seed)` (read-only).

**Risks and traps.** Risk 7. Logs depend on Celery results: the seed must provide them (inventory 6.1); if the tab
is empty in the preview, record it in `KNOWN-ISSUES.md` rather than faking data.

**Preview checklist.** As `owner` on `kok-qa`: Projects lists `qa-published`; Logs with Aug-Dec 2026; Reports load.

**Rollback.** Revert the PR.

---

## 3d-3: Dataset settings, upload, download, delete and de-duplicate

| | |
|---|---|
| Goal | Dataset settings in Atlas with a keyboard-usable upload, the two destructive flows on `ReauthDialog`, every request unchanged. |
| Depends on | 3d-2a, 3a-5 |
| Complexity, session | 5; 6.5 to 7.5 hours |
| Branch | `phase3/3d-3-dataset-settings` |
| Decisions | D9 |

**Files in scope.** `container/Dataset/DatasetSettingTabs.jsx` (72, tabs Basic, Advanced, local `TabPanel`),
`component/Tabs/BasicDatasetSettings.jsx` (258), `container/Dataset/DatasetSettings.jsx` (334: `FileUploader` 237 in
`common/Modal`), `DownloadDataSetButton.jsx` (149), `DeleteDataItems.jsx` (411, re-auth 160),
`DeduplicateDataItems.jsx` (325, re-auth 184).

**Out of scope.** Backend upload parsing.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `BasicDatasetSettings.test.jsx` | `saving puts D instances/<id>/` | exact body |
| `DatasetSettings.test.jsx` | `upload posts FormData { dataset, filetype, deduplicate }` | multipart fields; `deduplicate` follows the "Delete Duplicate Records" switch |
| | `accepted types come from accepted_filetypes/` | (3a-2a's `the close icon closes the upload modal` stays; if moving to `AppDialog` changes how it finds the button, edit it with `Characterization-change: 3d-3 moves the upload into AppDialog`) |
| `DownloadDataSetButton.test.jsx` | `each format requests download/?export_type=` | CSV, JSON, TSV; a blob link is clicked |
| `DeleteDataItems.test.jsx`, `DeduplicateDataItems.test.jsx` | `re-authenticates then posts today's request` / `wrong password alerts (today)` | `dataitems/<ids>/delete_data_items/`; `remove_duplicates_from_dataset_instance/?deduplicate_fields_list=` |

**Restyle work.** `PageHeader`; `FormSection`s; the upload dialog on `AppDialog` with the drop zone styled from
tokens and a real "Choose file" button; destructive sections styled as danger; `common/TabPanel`.

**`fix:` items.**
- `fix(3d-3): wrong password is an inline error` (D9), in both destructive flows.
- `fix(3d-3): the upload works by keyboard`: Playwright focuses "Choose file", presses Enter, `filechooser` fires.

**Owner decisions.** D9 (default).

**Acceptance.** Tests green; axe clean on `dataset-settings`, `dataset-settings-advanced` (new) and
`dataset-upload-dialog` (new, the dialog open), role 5; 360 px. Visual: those three. Real backend: `e2e-real/dataset-upload.spec.js` `owner uploads
a three-row CSV to a dataset created for the test and sees three items` (dataset upload is a spec critical flow).

**Risks and traps.** Risk 8 (drag and drop and hidden inputs), risk 9; `mixed-audit` holds a duplicate pair for the
de-duplicate check.

**Preview checklist.** As `owner` on a dataset you create: upload a small CSV by keyboard; download JSON; on
`mixed-audit` open de-duplicate with a wrong password (cancel after).

**Rollback.** Revert the PR.

---

## 3d-4: Create dataset instance and automate datasets (D2)

| | |
|---|---|
| Goal | The create-instance form and the automate screens in Atlas; model options that cannot work on this fork hidden (D2). |
| Depends on | 3a-7 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3d-4-create-and-automate` |
| Decisions | D2 |

**Files in scope.** `container/Dataset/CreateNewDatasetInstance.jsx` (325: errors 168-202, unused `Header` import),
`AutomateDatasets.jsx` (36, tabs Inter-Automate, Intra-Automate), `InterAutomateDataset.jsx` (454, IndicTrans and
IndicTrans V2 at 286-295), `IntraAutomateDataset.jsx` (69), `DraftDataPopulation.jsx` (284), `PopulateAiModel.jsx`
(371, "Google vision" and "AI4Bharat-Dhruva ASR" at 262-272).

**Out of scope.** Backend `functions/` changes.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `CreateNewDatasetInstance.test.jsx` | `field errors show today's helper text` / `creating posts D instances/` | `{ instance_name, parent_instance_id, instance_description, dataset_type, organisation_id, users }` |
| `InterAutomateDataset.test.jsx`, `PopulateAiModel.test.jsx`, `DraftDataPopulation.test.jsx` | `model options today` / `submitting posts today's /functions/... body` | option names as listed above |

**Restyle work.** `PageHeader`; `FormSection`s; labelled `MenuItems`; tabs as 3b-2.

**`fix:` items.**
- `fix(3d-4): model options without a working service are hidden` (D2): the options shown equal the list the session
  establishes (below); the test lists them explicitly.

**Owner decisions.** D2 default: hide options with no working service, keep the screen if one works. Establish
"working" by reading the backend `functions/` code and the fork's settings for each model's host and key; send no
request to AI4Bharat hosts. If none works, ask the owner whether Automate follows D1 (removed like 3d-5).

**Acceptance.** Tests green; axe clean on `create-dataset-instance` (roles 5 and 1) and `datasets-automate` (roles 6 and 1: only role 6 may
open it); 360 px. Visual:
those two. Real backend: `e2e-real/datasets.spec.js` adds `admin creates a dataset instance (unique name)`.

**Risks and traps.** Privacy: no test or preview step may send text to AI4Bharat services (frontend PR #3 rule).

**Preview checklist.** As `admin`: create an instance; Automate: only the kept models appear.

**Rollback.** Revert the PR; hidden options return.

---

## 3d-5: Create dataset and project page (D1)

| | |
|---|---|
| Goal | Apply D1 to a page that cannot work on this backend: no entry point, a 404 at its URL, its code out of the bundle. |
| Depends on | 3a-3 (`NotFoundPage`), 3d-1 |
| Complexity, session | 2 if removed (default), 4 if restyled; 3.5 to 4.5 hours |
| Branch | `phase3/3d-5-create-dataset-and-project` |
| Decisions | D1 |

**Files in scope.** `src/web.route.js` (route `datasets/create-dataset-and-project`, 248-256), `container/Dataset/
DatasetList.jsx` (the button), `CreateDatasetAndProject.jsx` (1,046: calls `validate_pipeline_csv`,
`pipeline_dataset_language`, `pipeline_dataset_stats`, none in the backend), `public/sample-files/bodhan_sample.csv`.

**Out of scope.** Building the pipeline backend.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `e2e/route-guard.spec.js` (mocked) | `role 6 on /datasets/create-dataset-and-project sees the page (today)` | the page's heading renders |

**Restyle work.** None (default).

**`fix:` items (D1).**
- `fix(3d-5): the dead pipeline page is gone`: the URL shows "Page not found" (`Characterization-change: D1 removes
  the page`); the datasets page has no "Create Dataset & Project" button; `grep -rl validate_pipeline_csv build/static`
  prints nothing after a build.

**Owner decisions.** D1 default: remove the entry and route, keep the file out of the bundle, delete the file and the
sample CSV in a later PR after a release. **Trap:** deleting the route alone lets `datasets/:datasetId` match this URL
(react-router ranks the static route first only while it exists), so the card keeps an explicit route that renders
`NotFoundPage`, and `ROUTE_ACCESS` keeps it ahead of `/datasets/:datasetId`.

**Acceptance.** Tests green; visual: `create-dataset-and-project` becomes the 404 page (roles 6 and 1: a role-6-only view), `datasets`
(button gone); bundle size goes down (`npm run bundle:check`, budget lowered in the PR).

**Risks and traps.** The view id `create-dataset-and-project` stays (ids are permanent).

**Preview checklist.** As `admin`: no "Create Dataset & Project" button; typing the URL shows "Page not found".

**Rollback.** Revert the PR; the page returns unchanged.

---

## 3d-6a: Task analytics, the analytics shell and the organisation id (D6)

| | |
|---|---|
| Goal | The analytics page shell and Task analytics (organisation and workspace) on the chart palette; the hard-coded organisation id 1 replaced by the user's (D6). |
| Depends on | 3b-7 (palette), 3a-9, 3c-1 |
| Complexity, session | 5; 6.5 to 7.5 hours |
| Branch | `phase3/3d-6a-task-analytics` |
| Decisions | D6 |

**Files in scope.** `container/Progress/ProgressList.jsx` (70, tabs, local `TabPanel`), `TaskAnalytics/TaskAnalytics.jsx`
(342), `Workspace/TaskAnalytics.jsx` (357), charts `TaskAnalytics/{TaskCountAnalyticsChart (390),
AudioTaskAnalyticsChart (398), ContextualSentenceVerificationChart (158), SingleSpeakerAudioTranscriptionEditing
(229)}.jsx`, `component/common/ResponsiveChartContainer.jsx` (19), `src/redux/actions/api/Progress/TaskAnalytics.js`
(44, `public/1/` at 11-13); delete `Progress/Workspace/ProgressList.jsx` (59, zero importers).

**Out of scope.** Meta (3d-6b), Advance (3d-7a), Performance (3d-7b). `MetaAnalytics.js` already uses the user's
organisation (checked).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProgressList.test.jsx` | `four tabs in order` | Task, Meta, Advance, Performance Analytics |
| `TaskAnalytics.test.jsx` | `requests public/1/cumulative_tasks_count (today)` / `the project type adds project_type_filter` | |
| | `each chart gets the fixture data` | `jest.mock("recharts")` captures `data` and bar keys |
| | `PNG and PDF export call html2canvas and jsPDF` | mocked modules called with `#chart-container` |
| `Workspace/TaskAnalytics.test.jsx` | `requests the workspace endpoint` | as today |
| `e2e/analytics.spec.js` (mocked) | `role 6 Task Analytics renders one svg per chart` | |

**Restyle work.** `PageHeader` ("Analytics"); tabs like 3b-2; controls as `FormSection`; `chartPalette` replaces hex
and `#2C2799` fills; chart text from the token font, not `Roboto`; `ResponsiveChartContainer` keeps a sized parent.

**`fix:` items.**
- `fix(3d-6a): analytics use your organisation` (D6): the request path is `public/<user's organisation id>/...`
  (`Characterization-change: D6`).

**Owner decisions.** D6 default: use the signed-in user's organisation.

**Acceptance.** Tests green; axe clean on `analytics` (roles 5, 1) and `workspace-analytics-menu` (new, role 5); 360 px;
32 px root; chart colours 3:1 against the background. Visual: `analytics`, `workspace-analytics-menu`. Real backend: `e2e-real/analytics.spec.js` `owner's Task Analytics requests the main
organisation, not organisation 1` (the neighbour organisation is id 1 in the seed).

**Risks and traps.** Risk 7 (charts take colours as data; html2canvas may not read CSS variables: pass resolved
colours, check one export by eye). `public/...` endpoints need `public_analytics` workspaces (`kok-text` has it).

**Preview checklist.** As `owner`: Analytics, Task tab shows main-organisation counts; export PNG and PDF and open
them. As `manager`: workspace `kok-text`, Analytics menu, Task: same palette.

**Rollback.** Revert the PR; the organisation id 1 returns with it.

---

## 3d-6b: Meta analytics

| | |
|---|---|
| Goal | Meta analytics (organisation and workspace) on the chart palette; requests unchanged. |
| Depends on | 3d-6a |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3d-6b-meta-analytics` |
| Decisions | none |

**Files in scope.** `container/Progress/MetaAnalytics/MetaAnalytics.jsx` (310), `Workspace/MetaAnalytics.jsx` (315),
charts `MetaAnalytics/{AudioDurationMetaAnalyticsChart (276), SentanceCountMetaAnalyticsChart (221),
WordCountMetaAnalyticsChart (325), SingleSpeakerAudioTranscriptionEditing (221)}.jsx`.

**Out of scope.** Anything 3d-6a owns.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `MetaAnalytics.test.jsx` | `requests public/<org id>/cumulative_tasks_count/?metainfo=true` / `project type filter` / `charts get the data` / `export` | as 3d-6a |
| `Workspace/MetaAnalytics.test.jsx` | `requests the workspace endpoint` | |

**Restyle work.** As 3d-6a.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `analytics-meta` (new, roles 5, 1); 360 px. Visual: `analytics-meta`. Real
backend: `e2e-real/analytics.spec.js` adds `owner's Meta Analytics loads` (read-only).

**Risks and traps.** As 3d-6a.

**Preview checklist.** As `owner`: Meta tab, each project type; workspace Analytics menu, Meta.

**Rollback.** Revert the PR.

---

## 3d-7a: Advance analytics (cumulative and periodical, export)

| | |
|---|---|
| Goal | Both `ProgressAnalytics` copies on the palette with `DateRangeField`; requests and exports unchanged. |
| Depends on | 3d-6a |
| Complexity, session | 5; 6.5 to 7.5 hours |
| Branch | `phase3/3d-7a-advance-analytics` |
| Decisions | none |

**Files in scope.** `container/Progress/ProgressAnalytics.jsx` (1,166: `ChartJS.register` 32-40, export 792-806),
`Workspace/ProgressAnalytics.jsx` (1,161).

**Out of scope.** Merging the two copies (P-22).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProgressAnalytics.test.jsx` (each copy) | `cumulative posts cumulative_tasks_count/` / `periodical posts periodical_tasks_count/ with the base period` | exact bodies; organisation versus workspace endpoint |
| | `the bar chart gets the data` | `jest.mock("react-chartjs-2")` captures props |
| | `export calls html2canvas and jsPDF` | |

**Restyle work.** `DateRangeField` (CSS import goes); `FormSection`; Chart.js colours from `chartPalette`, fonts from
tokens.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `analytics-advance` (new, roles 5, 1); 360 px. Visual: `analytics-advance`.
Real backend: `e2e-real/analytics.spec.js` adds `owner loads periodical counts by month for Aug-Dec 2026`.

**Risks and traps.** Risk 7; two copies differ in 330 lines: test both, do not assume they match.

**Preview checklist.** As `owner`: Advance tab, monthly, Aug-Dec 2026; export PDF; workspace menu, Advance.

**Rollback.** Revert the PR.

---

## 3d-7b: Performance analytics

| | |
|---|---|
| Goal | Both `PerformanceAnalytics` copies on the palette with `DateRangeField`; requests unchanged. |
| Depends on | 3d-7a |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3d-7b-performance-analytics` |
| Decisions | none |

**Files in scope.** `container/Progress/PerformanaceAnalytics/PerformanceAnalytics.jsx` (559),
`Workspace/PerformanceAnalytics.jsx` (558).

**Out of scope.** Merging the copies.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `PerformanceAnalytics.test.jsx` (each copy) | `posts performance_analytics_data/` / `chart gets the data` | exact body; captured props |

**Restyle work.** As 3d-7a.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `analytics-performance` (new, roles 5, 1); 360 px. Visual:
`analytics-performance`. Real backend: `e2e-real/analytics.spec.js` adds `owner's Performance Analytics loads`.

**Risks and traps.** As 3d-7a (the copies differ in 48 lines).

**Preview checklist.** As `owner`: Performance tab with Aug-Dec 2026; workspace menu, Performance.

**Rollback.** Revert the PR.

---

## 3d-8: Transliteration page (D12)

| | |
|---|---|
| Goal | The `/transliteration/` page in Atlas, with its tests kept or written, and the glossary decision recorded. |
| Depends on | 3a-5; frontend PR #4 merged or closed |
| Complexity, session | 2; 3.5 to 4.5 hours |
| Branch | `phase3/3d-8-transliteration` |
| Decisions | D12 (proposed) |

**Files in scope.** `container/Transliteration/Transliteration.jsx` (265: reads `getProjectDetails.tgt_language` and
`localStorage.TaskData`; imports `IndicTransliterate/index.css`), `languages.js` (253). If PR #4 is merged:
`component/common/XlitInput.jsx`, its test and `e2e/transliteration.spec.js` (keep both unchanged).

**Out of scope.** `src/IndicTransliterate/index.css` (also used by annotation screens; phase 4-5); the Header modal
(3a-3, 3a-3b); glossary (D12); the suggestion service itself (parked item P1 in `PARKED-ITEMS.md`).

**Characterization tests first.** If PR #4 is merged: its tests are the pin. Otherwise:

| File | Test | Asserts |
|---|---|---|
| `Transliteration.test.jsx` | `the language comes from the project, else TaskData` | the selected language |
| | `typing keeps the text when no suggestion arrives` | network mocked to fail |

**Restyle work.** `PageHeader` ("Transliteration"); field and language select from tokens; page-scoped overrides for
the red hover of the global CSS (the global file is not edited).

**`fix:` items.** None expected.

**Owner decisions.** D12 default: glossary (`container/Glossary/*`, 1,341 lines) moves to phase 4 with the annotation
screens it lives in; the privacy block on glossary writes stays pinned by `src/utils/privacyGuard.test.js`.

**Acceptance.** Tests green; axe clean on `transliteration` (roles 5, 1); 360 px. Visual: `transliteration`. Real
backend: none (no backend flow; suggestions use an external host).

**Risks and traps.** Risk 15 (global CSS from `IndicTransliterate`); the RTL event `rtltypingchange` stays untouched.

**Preview checklist.** As `annotator`: `/#/transliteration/`, pick Kokborok, type: text stays; RTL setting still
works in the header.

**Rollback.** Revert the PR.
