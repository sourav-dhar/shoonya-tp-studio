# Stage 3b: projects

Stage 3b restyles everything under `/projects`: the list, the project page and its tabs, the task tables that hand off
to the annotation screens, members, reports, settings and the two creation forms. It consumes the stage 3a contracts
(table at the top of `stage-3a.md`) and never re-invents them (P3). Each card is one working session; its session
writes its own plan (`docs/superpowers/plans/phase3/tasks/<id>.md`) with `superpowers:writing-plans` before touching
code. Stage 3a must be merged first. Line counts are `wc -l` on `master` at `1d7f6acc`; paths are relative to
`src/ui/pages/` unless they start with `src/`, `e2e/`, `e2e-real/` or `scripts/`. Seed keys (`qa-published`,
`annotator`, ...) are the ones in `docs/handoff/PREVIEW.md`.
Session lengths include about 1.5 hours of fixed overhead (task plan, a CI visual run, preview `--reset`, up to
three review rounds, about 20 minutes of CI). If a task's own plan estimates more than 6 hours, the session splits
the card before coding and records the split in `PHASE3-STATUS.md` and `DECISIONS.md`. Screenshot and axe roles follow
D15 (pending; default roles 5 and 1, and 6 and 1 for the two views only role 6 may open).

**Changes to the inventory's breakdown (section 5), with reasons:**
- 3b-3 (`TaskTable`, 1,430 lines, the highest-risk table) is split into 3b-3a (the table: columns, rows, filters,
  header search, paging) and 3b-3b (the toolbar actions: pull, start labelling, de-allocate with re-auth, find and
  replace), so each PR stays reviewable and one session long. `stage-3a.md` already names 3b-3b as the re-auth adopter.
- 3b-9 is split into 3b-9a (`AdvancedOperation` and its export, download and super-check settings) and 3b-9b (the two
  destructive flows rendered inside it: delete tasks, de-allocate users), for the same reason.
- 3b-10 is split into 3b-10a (`AnnotationProject`, 1,589 lines, the owner's core job) and 3b-10b (`CollectionProject`).
- The chart palette contract (`tokens.chart`, `chartPalette`) is created in 3b-7, the first chart task.

**Order:** 3b-1 and 3b-2 (any order), then 3b-3a, 3b-3b, then 3b-4, 3b-5, 3b-6, 3b-7, 3b-8 in any order (3b-6 before
stage 3c starts), then 3b-9a, 3b-9b, then 3b-10a, 3b-10b.

## Rules every 3b card follows

| Rule | What it means here |
|---|---|
| Characterize first (P1) | The card's characterization tests are the branch's first code commit and pass on unchanged code. Expected-to-fail tests appear only under `fix:`. |
| Re-auth (D9) | A card that owns a `window.alert("Invalid credentials...")` flow replaces it with `ReauthDialog` and `useReauth` (3a-5) in a `fix(<id>)` commit; the request after a correct password is unchanged and pinned. The pin test of today's `window.alert` is changed with `Characterization-change: D9 replaces window.alert with an inline error`. |
| Header search popups | A popup that colours its header button with `document.getElementById(<col> + "_btn")` and **every table that opens it** switch to `TableHeaderSearchButton` (3a-6) in one PR: `SearchPopup` in 3b-3a (user: `TaskTable`); `AllTaskSearchPopup` in 3b-4 (users: `AllTaskTable`, `SuperCheckerTasks`, `RecentTasks`); `DatasetSearchPopup` in 3d-2a (users: `DataitemsTable`, `AnnotationProject`). Until then a restyled header keeps its `id={col.name + "_btn"}` button. `active` derives from the existing `search_<column>` filter key (read the code to confirm the key). |
| Date range | `react-date-range` users adopt `DateRangeField` (3a-9) and delete their own `react-date-range/dist/*.css` imports in the same commit. |
| Tabs | Local `TabPanel` copies are replaced by `common/TabPanel` (3a-5) in the card that owns the screen. |
| Tab and state views | A view can open a tab (`tab`) or reach an interaction state such as an open menu, popover, dialog or snackbar (`steps`); both are fields of `e2e/routes.js` from 3.0-4a (P-20). New views use roles 5 and 1 (D15 default), only role 5 where role 1 cannot open the page, and 6 and 1 where only role 6 may; other roles are pinned by Jest and mocked e2e. A new view must be axe clean and fit 360 px when the PR is opened (the ratchet-growth check fails on a new key with violations). Adding a view means re-recording fixtures (`TESTING.md`, "Fixtures"). |
| Real backend | Mutation specs create their own uniquely named entities through the API or use the seed entities reserved in `TESTING.md`; they restore what they change. |
| Near-duplicates | `TaskTable` and `SuperCheckerTasks` are restyled separately with the same shared pieces; no de-duplication in phase 3 (`DECISIONS.md` P-22). |
| Literals gone (goal 1) | At PR time the literal scan below prints nothing for the card's files; any exception (for example a colour that is data) is named in the PR body with its reason. |
| Keyboard path is a test | The card's "keyboard" acceptance line is a mocked e2e test (Tab, Enter, Escape, focus return) in the card's spec file, not only a preview step. |
| Failure states | Each card pins what its main load does on a 500 and on an empty list today (`mockHttp` or `overrides`), and keeps it working: an error message or `EmptyState`, never a blank panel or a crash. |

Literal scan (run from the repository root with the card's files as arguments):

```bash
grep -nE '#[0-9a-fA-F]{3,8}\b|rgba?\(|Roboto|Rowdies' <file> [<file> ...]
```

**Review focus for every screen card** (what tests most easily miss; the task plan's Review Focus starts from this
list): a request that fails or answers empty; a field that is `null` in real data (organisation, language, workspace);
Bengali, mixed-script and 2,000-character values at 360 px; a role that reaches a screen by URL rather than by the
navigation; the hand-off keys and links into the annotation screens after a restyle.

New views added by this stage (ids are permanent):

| id | path | tab or steps | roles | card |
|---|---|---|---|---|
| `projects-filter` | `/projects` | steps: open the filter popover (button "Filter", named in 3b-1) | 5, 1 | 3b-1 |
| `project-review-tasks` | `/projects/{projects.translation-review}` | tab: Review Tasks | 5 | 3b-3a |
| `project-deallocate-dialog` | `/projects/{projects.qa-published}` | steps: click "De-allocate Tasks" (enabled for the annotator, who has assigned tasks) | 1 | 3b-3b |
| `project-all-tasks` | `/projects/{projects.qa-published}` | tab: All Tasks | 5 | 3b-4 |
| `project-supercheck-tasks` | `/projects/{projects.audit-supercheck}` | tab: Super Check Tasks | 5 | 3b-5 |
| `project-members` | `/projects/{projects.qa-published}` | tab: Annotators | 5, 1 | 3b-6 |
| `project-members-add` | `/projects/{projects.qa-published}` | tab: Annotators, then open the add dialog (button named in 3b-6) | 5 | 3b-6 |
| `project-reports` | `/projects/{projects.qa-published}` | tab: Reports | 5, 1 | 3b-7 |
| `project-analytics` | `/projects/{projects.qa-published}` | tab: Project Analytics | 5, 1 | 3b-7 |
| `project-settings-readonly` | `/projects/{projects.qa-published}/projectsetting` | tab: Read-only | 5 | 3b-8 |
| `project-settings-logs` | `/projects/{projects.qa-published}/projectsetting` | tab: Logs | 5 | 3b-8 |
| `project-settings-advanced` | `/projects/{projects.qa-published}/projectsetting` | tab: Advanced | 5 | 3b-9a |

---

## 3b-1: Project list, filters and bookmarks

| | |
|---|---|
| Goal | The project list (table and card views), its filter popover and the bookmark star in Atlas, with the filter persistence and bookmark requests unchanged. |
| Depends on | 3a-6 (table skin, chips, `EmptyState`) |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3b-1-project-list` |
| Decisions | none |

**Files in scope.** `container/Project/ProjectList.jsx` (199), `ProjectCardList.jsx` (450, skin already from 3a-6),
`ProjectCard.jsx` (189), `component/common/ProjectCard.jsx` (127), `component/common/ProjectFilterList.jsx` (252),
`container/Project/BookmarkButton.jsx` (80; also rendered by `ProfilePage`, `ProjectDetails`, `common/ProjectCard`).

**Out of scope.** `Search.jsx` (3a-6 owns it, including its autofocus); the table columns (pinned by 3a-6).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `container/Project/ProjectList.test.jsx` | `a filter is saved and drives the list request` | after Apply: `localStorage.projectSelectedFilters` equals today's JSON; the `GET /projects/projects_list/optimized/` query carries `project_type`, `project_user_type`, `archived_projects` as today |
| | `a saved filter is applied on load` | preset storage, first request uses it |
| | `List shows the table, Card shows the card grid` | the radio pair (`ProjectList.jsx:145-169`): "List" renders the table (`ProjectCardList`), "Card" the grid (component names are swapped, the UI is not: `KNOWN-ISSUES.md`) |
| | `search narrows rows by title` / `bookmarked projects come first` | rows after typing; first row is the bookmarked fixture project |
| `container/Project/BookmarkButton.test.jsx` | `toggling bookmarks then unbookmarks` | the two requests exactly as the component sends them (method and path read from the code) |
| `e2e/projects.spec.js` (mocked) | `role 6 filters by type and the filter survives a reload` | |
| | `an empty list shows the empty state in both views` | override the list with `[]` |

**Restyle work.** `PageHeader` ("Projects", actions: view toggle, filter); filter popover as a 3a-7 `FormSection` with
`FormActions`; both card components from tokens (remove `Roboto` and hex literals); `EmptyState` in the card view;
bookmark star colour from tokens (remove `#f57c00`).

**`fix:` items.**
- `fix(3b-1): the bookmark button says what it does`: `getByRole("button", { name: "Bookmark <title>" })` with
  `aria-pressed` (today the state lives only in a Tooltip and the icon shape).
- `fix(3b-1): the card view has an empty state` (today it renders nothing): text "No projects match these filters".

**Owner decisions.** None.

**Acceptance.** New view `projects-filter` axe clean and baselined. Tests above green; axe: `projects|role1`, `projects|role5` entries removed from
`e2e/a11y-baseline.json`; 360 px and 32 px root clean on `projects`; keyboard: filter button → popover → Apply →
focus returns, bookmark toggles with Enter. Visual: `projects`, `profile-self`, `project-details` (bookmark star),
roles 5 and 1, both widths; nothing else. Real backend: `e2e-real/projects.spec.js` adds `annotator bookmarks and
unbookmarks Bengali to Kokborok (seed)` (state restored).

**Risks and traps.** `localStorage.projectSelectedFilters` shape must not change (stored by real users). Bookmarks
are a fork-only backend feature (inventory surprise 14).

**Preview checklist.** As `owner`: 10 non-archived projects; filter by type, reload, filter kept; Card view; star a
project, reload, it moves to the top. As `annotator`: "Kokborok QA review (seed)" is first (bookmarked).

**Rollback.** Revert the PR; stored filters keep their shape.

---

## 3b-2: Project page shell and tab visibility

| | |
|---|---|
| Goal | The project page header, info cards and tab bar in Atlas, the role-to-tab rule pinned, and a stale tab index fixed. (Tab views use the `tab` field that 3.0-4a provides.) |
| Depends on | 3a-5 (`TabPanel`), 3a-3b (`PageHeader`) |
| Complexity, session | 3; 5.5 to 6.5 hours |
| Branch | `phase3/3b-2-project-shell` |
| Decisions | none |

**Files in scope.** `container/Project/ProjectDetails.jsx` (499: info cards 160-180, tab rule 191-216, tabs
253-392, local `TabPanel` 47, settings button 468, unused `Header` import 14), `ProjectDescription.jsx` (50);
delete `container/Project/AnnotateTask.jsx` (286, zero importers: grep in the PR). 

**Out of scope.** The panels inside the tabs (their cards); the info-card label question (below).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProjectDetails.test.jsx` | `tabs per role and stage` (`test.each`) | tab names in order, as rendered today. Expected from reading `:191-216`: annotator on `qa-published` (stage 1): Annotation Tasks, Annotators, Reports, Project Analytics; reviewer on `qa-published`: those plus Review Tasks and Reviewers; reviewer on `translation-review` (stage 2): Review Tasks, Reviewers, Reports, Project Analytics; superchecker on `audit-supercheck`: Super Check Tasks, Super Checkers, Reports, Project Analytics; roles 4, 5, 6 on `qa-published`: Annotation Tasks, Annotators, Reports, Project Analytics, All Tasks; role 6 on `audit-supercheck`: all nine. If the code renders otherwise, the code wins and this card is corrected in the PR. |
| | `the selected tab survives leaving and returning` | redux `projectTab.value` kept (today) |
| | `info cards show today's fields` | "Unassigned Review Tasks" shows `labeled_task_count`, "Unassigned Super Check Tasks" shows `reviewed_task_count` |
| | `settings button only for roles 4, 5, 6` | |
| `e2e-real/project-details.spec.js` | `reviewer sees Review Tasks on the translation project; annotator does not` | real backend |

**Restyle work.** `PageHeader` (project title as h1, type and stage as subtitle with `StageChip`, settings action
named "Project settings"); info cards from tokens; tab bar per DESIGN Operate rules (scrollable at 390 px);
`common/TabPanel` replaces the local copy; remove the dead `onClick` on Reports and Project Analytics tabs.

**`fix:` items.**
- `fix(3b-2): a stale tab index shows the first tab`: preloaded `projectTab.value = 8` for an annotator on
  `qa-published` (four tabs) selects the first tab and renders its panel (expected to fail today: empty panel; verify).

**Owner decisions.** None. The info-card mapping is pinned, not changed: check on the real backend whether
`labeled_task_count` really means "unassigned review tasks"; if not, open a `KNOWN-ISSUES.md` entry and ask.

**Acceptance.** Tests green; axe clean on `project-details` (roles 5 and 1); 360 px: tab bar scrolls, page does not;
32 px root on `project-details`; keyboard: arrow keys move between tabs. Visual: `project-details` (both roles,
widths); `routes.test.js` green with the `tab` field.

**Risks and traps.** Risk 6 (tab index meaning changes with role). `isAnnotators` is true for every role at stage 1
(`:191-195`): it is today's rule, keep it.

**Preview checklist.** As `annotator`, `reviewer`, `superchecker`, `owner`: open the projects named above and compare
the tab list with the table. Choose Reports, open another project: a tab is always shown.

**Rollback.** Revert the PR; the `tab` field is unused by older views.

---

## 3b-3a: Task table (columns, rows, filters, header search, paging)

| | |
|---|---|
| Goal | `TaskTable`'s table surface on the 3a-6 skin with every link into the annotation screens and every `localStorage` hand-off unchanged. |
| Depends on | 3b-2, 3a-6 |
| Complexity, session | 5; 6.5 to 7.5 hours |
| Branch | `phase3/3b-3a-task-table` |
| Decisions | none |

**Files in scope.** `component/Project/TaskTable.jsx` (1,430: header search 407-412 and 540-542, rows 444-518,
columns 523-545, `textLabels` 1043 and 1065, options to 1079, `Roboto` 936), `FilterList.jsx` (233),
`SearchPopup.jsx` (91), adoption of `ColumnList` (107, shared).

**Out of scope.** The toolbar (3b-3b); `SuperCheckerTasks`, `AllTaskTable`; the `MUIDataTable-vertical` effect
(206-210, 3a-6 rule); de-duplication.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `component/Project/TaskTable.test.jsx` | `columns come from the task data keys` | fixture with three `data` keys: header names in order, then status and action |
| | `the status filter changes the request` | choosing `draft`: the `GET /task/?project_id=...` query as today |
| | `paging is server-side` | page 2 and 25 rows per page: the query params the code sends today |
| | `the row link per project type` (`test.each`) | `href` for an Acoustic type, `VerbatimTranscriptionCharacterTagging`, the OCR-table type and a default type (`task/` or `review/`), as today |
| | `the row action label per status` | Annotate / Edit / View / Review as today |
| | `opening a row removes labelAll` | `localStorage.labelAll` removed (`:474`, `:507`) |
| | `a column search sends the term` | `SearchPopup`: the request carries `search_<column>` as today |
| | `the annotation and review tables differ only as today` | `type="annotation"` vs `"review"` columns and filter names |
| `e2e/task-table.spec.js` (mocked) | `role 1 filters to skipped and pages` / `role 6 at 390 px: the table scrolls inside its box` | |

**Restyle work.** `baseTableOptions` and `TableFooterPager` replace the page-jump footer (this also removes the
duplicate `textLabels`; the visible label change is named in the PR); `TableHeaderSearchButton` replaces the
header `IconButton`s and `SearchPopup`'s `getElementById` colouring; `FilterList` as a `FormSection` popover;
`EmptyState` replaces "No records "; the 6 hex literals and `Roboto` go.

**`fix:` items.**
- `fix(3b-3a): column search buttons have names` (`:407-412`): `getByRole("button", { name: "Search <column>" })`.
- `fix(3b-3a): the search marker does not touch the DOM by id`: removing the header button's `id` no longer throws
  in `SearchPopup` (expected to fail today: `Cannot read properties of null`).

**Owner decisions.** None.

**Acceptance.** Tests green; `grep -n "getElementById" component/Project/SearchPopup.jsx` prints nothing; axe clean
on `project-details` and `project-review-tasks` (new view, role 5); 360 px and 32 px root on `project-details`;
keyboard: filter, header search, pager, row link. Visual: `project-details` (roles 5, 1), `project-review-tasks`
(new). Real backend: `e2e-real/task-table.spec.js` `annotator filters Kokborok QA review (seed) to draft and sees
only draft rows` (read-only).

**Risks and traps.** Risk 2 (row array shape and links feed phase 4-5); risk 5 (null deref by id); rows are arrays
of JSX: do not reshape the row builder, only its cell components. `localStorage` keys `searchFilters`, `labelAll`,
`Stage`, `labellingMode` must keep name and value format.

**Preview checklist.** As `annotator` on `qa-published`: filter draft, then skipped (the seed has draft and skipped
annotations there), search a column, page, open a row (the annotation screen opens as before). As `owner` on `acoustic` and `ocr`: row links open the audio and
OCR screens as before.

**Rollback.** Revert the PR.

---

## 3b-3b: Task table toolbar (pull, start labelling, de-allocate, find and replace)

| | |
|---|---|
| Goal | The task toolbar in Atlas, its disabled reasons readable by everyone, re-auth through `ReauthDialog`, every request and hand-off unchanged. |
| Depends on | 3b-3a, 3a-5 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3b-3b-task-actions` |
| Decisions | D9 (default: accessible dialog, same calls) |

**Files in scope.** `component/Project/TaskTable.jsx` (toolbar 1133-1330, pull rule 560-632, start labelling
319-330 and 390-434, de-allocate 164-300, re-auth 1094-1109), `common/FindAndReplaceDialog.jsx` (50, 3 hex).

**Out of scope.** The table surface (3b-3a); the annotation screens the toolbar opens.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `TaskTable.actions.test.jsx` | `pull size is half, one and one and a half batches` | `tasks_pull_count_per_batch: 10` gives options 5, 10, 15 |
| | `pull posts assign_new_tasks` / `review pull posts assign_new_review_tasks` | exact bodies |
| | `pull is disabled with its reason` (`test.each`) | "No more unassigned tasks in this project", "You're no more a part of this project" (frozen), "You have too many unlabeled tasks", "You have too many labeled tasks", and disabled when archived |
| | `Start Labelling Now writes the hand-off keys` | `searchFilters`, `labelAll`, `Stage` (= `type`), `labellingMode` values as today, then the navigation as today |
| | `de-allocate posts unassign_tasks with the status filter after the password` | re-auth body `{ email: localStorage.email_id, password }`, then the unassign request |
| | `a wrong password alerts (today)` | `window.alert` called with "Invalid credentials, please try again" |
| | `de-allocation is disabled for OCR projects` | tooltip text |
| | `find and replace posts the words` | exact body to `find_and_replace_words_in_annotation/` |

**Restyle work.** Toolbar layout per DESIGN (wraps at 360 px); `MenuItems label="Pull size"`; `AppDialog` for
de-allocate and find-and-replace; tokens for the 3 hex literals.

**`fix:` items.**
- `fix(3b-3b): wrong password is an inline error` (D9): `ReauthDialog`, dialog stays open, no `window.alert`.
- `fix(3b-3b): the pull-disabled reason is readable without a mouse`: the reason is visible text tied to the button
  by `aria-describedby` (today only a Tooltip on a disabled button, unreachable by keyboard).

**Owner decisions.** D9 (default above).

**Acceptance.** Tests green; axe clean on the new view `project-deallocate-dialog` (role 1);
keyboard: pull size, pull, start labelling, de-allocate (password, Enter), find and replace. Visual:
`project-details`, `project-review-tasks`. Real backend: `e2e-real/pull-tasks.spec.js` `annotator pulls a batch on
Bengali to Kokborok (seed), then de-allocates it after a wrong and a right password` (reserved project
`bn-mono-translation`; state restored).

**Risks and traps.** Risk 9 (re-auth dialogs inside the table); the backend login throttle is raised only in the
preview env (`preview.env`); the hand-off keys feed phase 4-5.

**Preview checklist.** As `annotator` on `bn-mono-translation`: pull 1x, rows appear; Start Labelling Now opens the
first task. As `frozen` on `qa-published`: the reason "You're no more a part of this project" is visible.
De-allocate with a wrong password: inline error.

**Rollback.** Revert the PR; `window.alert` returns with it.

---

## 3b-4: All Tasks tab and the shared search popup

| | |
|---|---|
| Goal | The All Tasks table on the skin, and `AllTaskSearchPopup` freed from DOM-by-id colouring for its three users at once. |
| Depends on | 3b-3a |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3b-4-all-tasks` |
| Decisions | none |

**Files in scope.** `component/Project/AllTaskTable.jsx` (436, server-paged at 369), `AllTasksFilter.jsx` (145,
also used by `SuperCheckerTasks`), `AllTaskSearchPopup.jsx` (115); the header search renderer only in
`SuperCheckerTasks.jsx` and `component/Tabs/RecentTasks.jsx`.

**Out of scope.** The rest of `SuperCheckerTasks` (3b-5) and `RecentTasks` (done in 3a-9).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `AllTaskTable.test.jsx` | `columns and default request` / `the filter changes the request` / `paging is server-side` | as today |
| | `a column search sends the term` | |
| `SuperCheckerTasks.search.test.jsx`, `RecentTasks.search.test.jsx` | `a column search sends the term` | the same, for the other two users, before their headers change |
| `e2e/all-tasks.spec.js` (mocked) | `role 6 opens All Tasks, filters and searches` | |

**Restyle work.** Skin pieces as in 3b-3a; `AllTasksFilter` as a `FormSection` popover; `TableHeaderSearchButton` in
all three users.

**`fix:` items.**
- `fix(3b-4): AllTaskSearchPopup does not touch the DOM by id` (as in 3b-3a).
- `fix(3b-4): column search buttons have names` in the three users.

**Owner decisions.** None.

**Acceptance.** Tests green; `grep -rn "getElementById" component/Project/AllTaskSearchPopup.jsx` prints nothing;
axe clean on `project-all-tasks` (new, role 5); 360 px fits. Visual: `project-all-tasks` (new), `progress-self`
(the recent-tasks header). Real backend: `e2e-real/all-tasks.spec.js` `manager opens All Tasks on Kokborok QA review
(seed) and filters to labeled` (read-only).

**Risks and traps.** Risk 5. Three users of one popup: the search tests of all three are the safety net.

**Preview checklist.** As `owner`: All Tasks tab on `qa-published`; filter; search; page. As `annotator`: My
Progress recent tasks search still works.

**Rollback.** Revert the PR.

---

## 3b-5: Super-check tasks

| | |
|---|---|
| Goal | The super-check queue and its panel on the skin, re-auth through `ReauthDialog`, requests and hand-off keys unchanged. |
| Depends on | 3b-3b, 3b-4 |
| Complexity, session | 4; 5.5 to 7.5 hours |
| Branch | `phase3/3b-5-supercheck` |
| Decisions | D9 |

**Files in scope.** `component/Project/SuperCheckerTasks.jsx` (980; imports `@mui/styles` directly; re-auth 698;
5 hex; `Roboto` 538), `SuperChecker.jsx` (219, the panel rendered by `ProjectDetails`: confirm what it shows),
`SuperCheckerFilter.jsx` (111).

**Out of scope.** `TaskTable` (done); the super-check annotation screen.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `SuperCheckerTasks.test.jsx` | `columns, filter and paging requests` | as today |
| | `pull posts assign_new_supercheck_tasks` / `disabled reasons` | exact body; reasons as the code builds them |
| | `start labelling writes the hand-off keys` | including `SuperCheckerStage` |
| | `de-allocate posts unassign_supercheck_tasks after the password` / `wrong password alerts (today)` | |
| `SuperChecker.test.jsx` | `renders today's content for role 3 and role 6` | |

**Restyle work.** As 3b-3a and 3b-3b; drop the direct `@mui/styles` use for `sx` and tokens (JSS ordering trap).

**`fix:` items.**
- `fix(3b-5): wrong password is an inline error` (D9).

**Owner decisions.** D9 (default).

**Acceptance.** Tests green; `grep -n "@mui/styles" component/Project/SuperCheckerTasks.jsx` prints nothing; axe
clean on `project-supercheck-tasks` (new, role 5); keyboard path as 3b-3b. Visual: `project-supercheck-tasks`.
Real backend: `e2e-real/supercheck.spec.js` `superchecker opens the super-check queue of Text audit with super-check
(seed) and filters to validated` (read-only).

**Risks and traps.** Risk 2 and 4 (JSS versus emotion); a second copy of 3b-3: compare behaviour, not code.

**Preview checklist.** As `superchecker` on `audit-supercheck`: queue, filter validated and rejected (the seed has
10 and 5), pull.
As `owner`: the Super Checkers panel.

**Rollback.** Revert the PR.

---

## 3b-6: Members, add users, invite users (D11)

| | |
|---|---|
| Goal | One members table and its dialogs in Atlas for the project, dataset and organisation pages; re-auth and the super-checker PIN replaced by `ReauthDialog`; CSV invite reachable by keyboard. |
| Depends on | 3a-6, 3a-5 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3b-6-members` |
| Decisions | D9, D11 |

**Files in scope.** `component/Project/MembersTable.jsx` (797: role gate 428-454, re-auth 640-666),
`common/AddUsersDialog.jsx` (388), `common/InviteUsersDialog.jsx` (214, CSV 150-156), `component/Tabs/Invites.jsx`
(81). Users: `ProjectDetails`, `DatasetDetails` (`type="dataset"`), `Tabs/Members.jsx`, `Tabs/Invites.jsx`,
`DetailsViewPage`.

**Out of scope.** The workspace member tabs `Annotators.jsx` and `ManagersTable.jsx` (3c-2).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `MembersTable.test.jsx` | `Remove buttons per role and tab (today)` (`test.each` roles 1-6 × annotators, reviewers, super-checkers tabs) | roles 1-3: none. Roles 4, 5: the annotator-path Remove (`:428`, `setMemberOrReviewer("member")`) renders on **every** tab, and the reviewer (`:441`) and super-checker (`:454`) Remove buttons render nothing (unparenthesised `A \|\| B \|\| C && D && (<button>)` is `true` for them). Role 6: each tab shows its own Remove (member, reviewer, PIN path) |
| | `add buttons only for roles 4, 5, 6` (`test.each` 1-6) | |
| | `columns` | Name, Email, Role (chip), Actions, Invited By; the `type="dataset"` variant as today |
| | `adding annotators posts add_project_annotators` | `{ ids }` exactly |
| | `removing a member re-authenticates then posts remove_annotator` / `wrong password alerts (today)` | |
| | `removing a super-checker asks for a PIN (today)` | a PIN field, no login request; wrong PIN alerts "Incorrect pin entered" |
| `InviteUsersDialog.test.jsx` | `a CSV file becomes email chips` | `FileReader` on a two-line CSV gives two chips |
| | `inviting posts the request for the role` | role 4 and role 5/6 bodies as the code sends them (manager suggestion versus organisation invite: read the code) |
| `AddUsersDialog.test.jsx` | `each addUserTypes posts its endpoint` | annotator, manager, project annotator, reviewer, super-checker |

**Restyle work.** 3a-6 skin with `RoleChip`; dialogs on `AppDialog`; the CSV picker as a real button bound to the
hidden input.

**`fix:` items.**
- `fix(3b-6): wrong password is an inline error` (D9).
- `fix(3b-6): each tab's Remove follows that tab for roles 4, 5, 6` (D19, only with the owner's answer): the precedence
  trap at `:441` and `:454` gets parentheses and the annotator button its tab condition; failing test first. Until
  D19 is answered the matrix above is pinned as is.
- `fix(3b-6): super-checker removal asks for the password, not a PIN` (D11): no PIN field; the login request is made.
- `fix(3b-6): the CSV picker works by keyboard`: Playwright focuses "Upload CSV", presses Enter, `filechooser` fires.

**Owner decisions.** D19 default: fix the Remove buttons so each tab removes from its own list for roles 4, 5, 6
(today an owner "removing a reviewer" takes the annotator path). D11 default (today only role 6 can reach the PIN path): replace both client-side PINs (they are visible in the public bundle) with the
password check. If the owner declines, keep the PIN check exactly as today inside an `AppDialog` (field labelled "PIN",
inline error instead of the alert) and keep its test.

**Acceptance.** Tests green; axe clean on `project-members` (new, roles 5 and 1) and `project-members-add` (new, the add
dialog open); 360 px fits. Visual: `project-members`, `project-members-add`. Real backend: `e2e-real/members.spec.js` `owner adds nolang to
Kokborok summaries, draft (seed) and removes them with the password` (reserved `nolang`, `summaries-draft`).

**Risks and traps.** Risk 8 (hidden input) and 9; the `&&`/`\|\|` precedence trap in the Remove conditions
(`KNOWN-ISSUES.md` K-42): a restyle that "tidies" them changes who can remove whom; one component, three pages: run
the dataset and organisation members tabs in the preview too.

**Preview checklist.** As `owner`: Annotators tab on `qa-published`; add `nolang`; remove with a wrong then right
password; invite with a two-line CSV of `@preview.shoonya.invalid` addresses only (an outside address creates a user, and the next
`scripts/preview.sh up` then refuses to seed: exit 6, fix with `--reset`); the mail is in Mailpit. As `annotator`: no add or remove buttons.

**Rollback.** Revert the PR; the PIN returns with it.

---

## 3b-7: Project reports and analytics, chart palette

| | |
|---|---|
| Goal | Reports table and project analytics in Atlas with `DateRangeField`, and the chart palette every later chart uses. |
| Depends on | 3a-9 (`DateRangeField`), 3a-6 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3b-7-reports-analytics` |
| Decisions | none |

**Files in scope.** `component/Project/ReportsTable.jsx` (459, 1 hex), `ProjectAnalytics.jsx` (635, Chart.js `Pie`,
`ChartJS.register` 41, 35 hex); `src/ui/theme/tokens.js` (`chart`), `tokens.test.js`; new
`src/ui/theme/chartPalette.js` and its test.

**Out of scope.** Recharts and the analytics pages (3d-6, 3d-7).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ReportsTable.test.jsx` | `loading a report posts get_analytics` | exact body for the default range and each role radio |
| | `the date range changes the body` / `columns follow ColumnList` | |
| `ProjectAnalytics.test.jsx` | `the pie gets one slice per status` | `jest.mock("react-chartjs-2")` captures `Pie` props: labels and data from a fixture |
| `src/ui/theme/chartPalette.test.js` (new piece) | `n colours from tokens` / `adjacent colours differ` / `each colour has 3:1 against the chart background` | |

**Restyle work.** `DateRangeField` in both (their `react-date-range` CSS imports go); `chartPalette` feeds the pie;
`FormSection` for the report controls; table on the skin; tokens replace the 36 hex literals.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `project-reports` and `project-analytics` (new, roles 5 and 1); 360 px fits;
keyboard: date range (Escape closes), radios, load. Visual: the two new views. Real backend:
`e2e-real/reports.spec.js` `annotator loads the report for 15 Aug to 12 Dec 2026 on Kokborok QA review (seed)`
(read-only; report load is a spec critical flow).

**Risks and traps.** Risk 7 (charts take colours as data; `react-date-range` CSS); seeded dates need the Aug-Dec 2026
range (visual clock frozen at 15 Dec 2026).

**Preview checklist.** As `annotator`: Reports tab, pick 15 Aug-12 Dec 2026, load: rows; Project Analytics: a pie in
the new palette.

**Rollback.** Revert the PR; no later chart uses the palette yet.

---

## 3b-8: Project settings (basic, read-only, logs)

| | |
|---|---|
| Goal | The project settings page shell and its Basic, Read-only and Logs tabs in Atlas; save request unchanged. |
| Depends on | 3b-2, 3a-7, 3a-9 |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3b-8-project-settings` |
| Decisions | none (D3 already gates the route to roles 4, 5, 6) |

**Files in scope.** `container/Project/ProjectSetting.jsx` (101, tabs 76-79, local `TabPanel`),
`component/Tabs/BasicSettings.jsx` (474), `ReadonlyConfigurations.jsx` (242), `container/Project/ProjectLogs.jsx`
(347, `DateRangePicker`).

**Out of scope.** The Advanced tab (3b-9a, 3b-9b).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `BasicSettings.test.jsx` | `saving puts the edited fields` | exact `PUT /projects/<id>/` body after editing title, language and domain |
| `ReadonlyConfigurations.test.jsx` | `shows the configuration values` | values from the fixture |
| `ProjectLogs.test.jsx` | `the task name and range drive the request` | `get_async_task_results/?task_name=` query as today |
| `ProjectSetting.test.jsx` | `tabs Basic, Advanced, Read-only, Logs` | |

**Restyle work.** `PageHeader` ("Project settings", back to the project); `FormSection`/`FormActions` and labelled
`MenuItems`; `DateRangeField` in logs; logs table on the skin; `common/TabPanel`.

**`fix:` items.** None expected.

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `project-settings`, `project-settings-readonly`, `project-settings-logs`
(role 5); 360 px fits. Visual: those three. Real backend: `e2e-real/project-settings.spec.js` `manager renames a
project created for the test and sees the new title after reload`.

**Risks and traps.** Risk 12 (selects in forms). Role 1 sees "Not available" on these routes since 3a-3.

**Preview checklist.** As `manager`: settings of `qa-published`, change the description, save, reload; Read-only
values; Logs with the Aug-Dec 2026 range.

**Rollback.** Revert the PR.

---

## 3b-9a: Advanced project operations (publish, archive, export, download, stage)

| | |
|---|---|
| Goal | The Advanced tab in Atlas, the archive re-auth on `ReauthDialog`, the manager's disabled controls explained, every request unchanged. |
| Depends on | 3b-8, 3a-5 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3b-9a-advanced-operations` |
| Decisions | D9 |

**Files in scope.** `component/Tabs/AdvancedOperation.jsx` (862: re-auth 478-490, manager-disabled 545, 657, 668,
694, 752, 809), `common/ExportProjectDialog.jsx` (107), `container/Project/DownloadProjectButton.jsx` (230, temp
link 115), `SuperCheckSettings.jsx` (217).

**Out of scope.** `DeleteProjectTasks` and `DeallocationAnnotatorsAndReviewers` (3b-9b) although they render here.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `AdvancedOperation.test.jsx` | `controls disabled for role 4 and enabled for 5, 6` (`test.each`) | the six controls as today |
| | `publish posts project_publish` / `pull posts pull_new_items` / `export posts project_export` / `stage change posts change_project_stage` | exact bodies |
| | `archive re-authenticates then archives` / `wrong password alerts (today)` | |
| `DownloadProjectButton.test.jsx` | `download requests export_project_tasks in the chosen format` | CSV, JSON, TSV; a temporary link is clicked |
| `SuperCheckSettings.test.jsx` | `saving posts today's body` | |

**Restyle work.** Sections as `FormSection`s with plain-language titles; destructive actions styled as danger;
disabled manager controls show the reason as visible text.

**`fix:` items.**
- `fix(3b-9a): wrong password is an inline error` (D9).

**Owner decisions.** D9 (default).

**Acceptance.** Tests green; axe clean on `project-settings-advanced` (new, role 5); keyboard through every action
and dialog. Visual: `project-settings-advanced`. Real backend: `e2e-real/advanced.spec.js` `owner publishes, then
archives with the password, a project created for the test`.

**Risks and traps.** Risk 9; a 403 from publish when annotators are fewer than `required_annotators_per_task` must
still show the server's message.

**Preview checklist.** As `owner` on `summaries-draft`: publish fails with the server's message (no annotators);
download CSV; as `manager`: disabled controls say why.

**Rollback.** Revert the PR.

---

## 3b-9b: Delete project tasks and de-allocate users (D11)

| | |
|---|---|
| Goal | The two destructive flows inside the Advanced tab on `ReauthDialog`, the super-checker PIN replaced, requests unchanged. |
| Depends on | 3b-9a, 3b-6 (D11 outcome) |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3b-9b-delete-deallocate` |
| Decisions | D9, D11 |

**Files in scope.** `container/Project/DeleteProjectTasks.jsx` (410, re-auth 159),
`DeallocationAnnotatorsAndReviewers.jsx` (688, internal tabs, re-auth 255-276 with a super-checker PIN at 270).

**Out of scope.** The rest of the Advanced tab.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `DeleteProjectTasks.test.jsx` | `deleting re-authenticates then posts today's request` / `wrong password alerts (today)` | endpoint and body read from the code |
| `DeallocationAnnotatorsAndReviewers.test.jsx` | `de-allocate by user and by tasks post today's requests` | both modes |
| | `annotation and review levels re-authenticate` / `super-checker level asks for a PIN (today)` | |

**Restyle work.** `AppDialog`/`ReauthDialog`; internal tabs on `common/TabPanel`; tokens.

**`fix:` items.**
- `fix(3b-9b): wrong password is an inline error` (D9).
- `fix(3b-9b): super-checker de-allocation asks for the password, not a PIN` (D11, as decided in 3b-6).

**Owner decisions.** D11 (already answered at 3b-6).

**Acceptance.** Tests green; `grep -rn "pin ===" src/ui` prints nothing (if D11 is accepted); axe clean on
`project-settings-advanced` with each dialog open (mocked spec). Visual: `project-settings-advanced`. Real backend:
`e2e-real/advanced.spec.js` adds `owner de-allocates the annotator's tasks on a project created for the test`.

**Risks and traps.** Risk 9; these delete real work on the live server: the dialog copy must say what is deleted.

**Preview checklist.** As `owner` on a project you pulled tasks into: de-allocate by user with a wrong then right
password; delete tasks dialog explains the effect (cancel it).

**Rollback.** Revert the PR.

---

## 3b-10a: Create annotation project form

| | |
|---|---|
| Goal | The largest form in the app in Atlas, its required fields real and announced, the create request and redirect unchanged. |
| Depends on | 3a-7, 3a-6 |
| Complexity, session | 5; 6.5 to 7.5 hours |
| Branch | `phase3/3b-10a-create-annotation-project` |
| Decisions | none |

**Files in scope.** `container/Workspace/AnnotationProject.jsx` (1,589: redirect and reload 376-380, body 671-696,
disabled rule 1550-1560, 36 `sx` blocks, server-paged preview table).

**Out of scope.** `DatasetSearchPopup` (3d-2a switches it and this file's header renderer); keep the preview
header's `_btn` ids.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `AnnotationProject.test.jsx` | `create stays disabled until each required field is set` (`test.each` over the fields in `:1550-1560`) | |
| | `the POST body for a TranslationEditing project` / `for an Acoustic project` | exact `POST /projects/` bodies |
| | `after create it replaces the route and reloads` | `navigate(..., { replace: true })` target and `window.location.reload` called |
| | `the preview pages server-side` | `POST /data/dataitems/get_data_items/` body with page and size |
| | `types and languages come from the API` | `GET /projects/types/`, `language_choices/` |

**Restyle work.** `PageHeader` ("New annotation project", back to the workspace); `FormSection`s (basics, data,
sampling, assignment, advanced); labelled `MenuItems`; the `Switch` with a visible label; preview table on the skin.

**`fix:` items.**
- `fix(3b-10a): required fields are announced`: each required input has `required` and `aria-required`, and the
  visible "Required" text is tied to it (today a `Typography label=` prop only).

**Owner decisions.** None. The reload after create is pinned, not removed.

**Acceptance.** Tests green; axe clean on `create-annotation-project` (role 5); 360 px and 32 px root; keyboard
through the whole form. Visual: `create-annotation-project`. Real backend: `e2e-real/create-project.spec.js`
`manager creates a TranslationEditing project from English to Kokborok pairs (seed) and lands on it` (unique title;
project create is a spec critical flow).

**Risks and traps.** Risk 13; sampling parameters and variable parameters are free-form: keep their raw values.

**Preview checklist.** As `manager` on `/#/create-annotation-project/<kok-text id>`: fill the form, preview rows
page, create, land on the new project with tasks (Celery worker running).

**Rollback.** Revert the PR.

---

## 3b-10b: Create collection project form

| | |
|---|---|
| Goal | The collection project form in Atlas with the same patterns as 3b-10a; request unchanged. |
| Depends on | 3b-10a |
| Complexity, session | 2; 3.5 to 4.5 hours |
| Branch | `phase3/3b-10b-create-collection-project` |
| Decisions | none |

**Files in scope.** `container/Workspace/CollectionProject.jsx` (311; unused `Header` import).

**Out of scope.** Anything else.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `CollectionProject.test.jsx` | `create is disabled until the required fields are set` | |
| | `the POST body` | `POST /projects/` with `workspace_id: +id` and today's fields |
| | `after create it navigates as today` | |

**Restyle work.** Same `PageHeader`, `FormSection`, `FormActions` as 3b-10a.

**`fix:` items.** `fix(3b-10b): required fields are announced` (as 3b-10a).

**Owner decisions.** None.

**Acceptance.** Tests green; axe clean on `create-collection-project`; 360 px. Visual: `create-collection-project`.
Real backend: `e2e-real/create-project.spec.js` adds `manager creates a collection project` (unique title).

**Risks and traps.** Small; the `+id` coercion must stay.

**Preview checklist.** As `manager`: create a collection project in `kok-text`; it appears in the list.

**Rollback.** Revert the PR.
