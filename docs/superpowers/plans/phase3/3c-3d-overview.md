# Stages 3c and 3d: task plans, splits, waves and conflict map

Written 2026-12-19 by a planning session (Opus, high effort), ahead of the cards' turn. On `master` at `64c977a6`, no
stage 3a or 3b card has started and stage 3.0 is half done (the 3.0-3b seed, PR #21, merged while the plans were written; the plans were
rebased onto it and onto the merged 3.0, 3a and 3b plans, see "Gate rows after splits"). Every plan is therefore written
against the binding contracts of `stage-3a.md` ("Contracts") and starts with a **Task 0 prerequisites gate**: it checks
that the contract files exist and that the dependency rows are `merged` in `PHASE3-STATUS.md`, and it prints a grep
that re-checks the line numbers. If anything is missing, the session sets its row to `blocked` and stops. The
executing session still follows the procedure in `docs/handoff/README.md`; its plan is already written, so step 4
becomes "re-check the plan against the code and commit it". Nothing in this set changes `PHASE3-STATUS.md`,
`DECISIONS.md` or `KNOWN-ISSUES.md`: each plan lists the rows its own session adds (splits as `P-<next>`, new `K-`
rows, the proposed D-numbers below).

## Estimates and splits

Estimates are executing-agent minutes (Sonnet, high effort): implementation, tests and local runs. They exclude the
CI wait (about 20 minutes per PR) and review rounds. The sizing rule for this set was 25-60 minutes per PR, with any
card over about 60 minutes split. 17 of the 18 cards split, because re-reading the code found failure states, real
bugs and pins the cards did not list (each plan's "What in the card no longer matches the code" section). The 18
cards become **37 PRs**. A split card keeps one plan file named after the card, with Part A, B (and C) inside it.

| Card | Plan | Parts (branch suffix, minutes) | Card total |
|---|---|---|---|
| 3c-1 | `tasks/3c-1.md` | 3c-1a details shell 70; 3c-1b add workspace and invites 45 | 115 min (1.9 h) |
| 3c-2 | `tasks/3c-2.md` | 3c-2a projects and managers 60; 3c-2b members 60 | 120 min (2.0 h) |
| 3c-3 | `tasks/3c-3.md` | 3c-3a settings forms 60; 3c-3b archive and download 55 | 115 min (1.9 h) |
| 3c-4a | `tasks/3c-4a.md` | 3c-4a-1 behaviour 58; 3c-4a-2 Atlas 63 | 121 min (2.0 h) |
| 3c-4b | `tasks/3c-4b.md` | 3c-4b-1 behaviour 63; 3c-4b-2 preferred workspaces 35; 3c-4b-3 Atlas 64 | 162 min (2.7 h) |
| 3c-5 | `tasks/3c-5.md` | 3c-5a lookups and D18 60; 3c-5b restyle 50 | 110 min (1.8 h) |
| 3c-6 | `tasks/3c-6.md` | 3c-6a user table 60; 3c-6b edit dialog 65 | 125 min (2.1 h) |
| 3d-1 | `tasks/3d-1.md` | not split | 60 min (1.0 h) |
| 3d-2a | `tasks/3d-2a.md` | 3d-2a-1 shell 56; 3d-2a-2 items table and search popup 62 | 118 min (2.0 h) |
| 3d-2b | `tasks/3d-2b.md` | 3d-2b-1 projects and reports 60; 3d-2b-2 logs 45 | 105 min (1.75 h) |
| 3d-3 | `tasks/3d-3.md` | 3d-3a settings 61; 3d-3b upload 56; 3d-3c delete and de-duplicate 46 | 163 min (2.7 h) |
| 3d-4 | `tasks/3d-4.md` | 3d-4a create instance 58; 3d-4b Automate 27 (Branch R, default) or 59 (Branch K) | 85 min (1.4 h); 117 with K |
| 3d-5 | `tasks/3d-5.md` | not split | 38 min (0.6 h) |
| 3d-6a | `tasks/3d-6a.md` | 3d-6a-1 behaviour and D6 63; 3d-6a-2 shell restyle 52; 3d-6a-3 Task charts 60 | 175 min (2.9 h) |
| 3d-6b | `tasks/3d-6b.md` | 3d-6b-1 Meta containers 62; 3d-6b-2 Meta charts 58 | 120 min (2.0 h) |
| 3d-7a | `tasks/3d-7a.md` | 3d-7a-1 org behaviour 56; 3d-7a-2 org restyle 52; 3d-7a-3 workspace copy 55 | 163 min (2.7 h) |
| 3d-7b | `tasks/3d-7b.md` | 3d-7b-1 behaviour 53; 3d-7b-2 restyle 54 | 107 min (1.8 h) |
| 3d-8 | `tasks/3d-8.md` | not split; Branch M (PR #4 merged) 44, Branch C (closed) 53 | 44 min (0.7 h); 53 with C |

**Totals:** stage 3c 868 min (about 14.5 h, 15 PRs); stage 3d 1,178 min (about 19.6 h, 22 PRs); together about
34 agent-hours over 37 PRs, before CI and review. Parts slightly over 60 minutes: 3c-1a (70, the largest; if its
session passes 75 minutes, it stops after the last `fix:` and hands the remaining restyle steps to 3c-1b), 3c-4a-2, 3c-4b-1, 3c-4b-3, 3c-6b, 3d-2a-2, 3d-3a (Task A6 Step 1 moves to
3d-3c if needed), 3d-6a-1 and 3d-6b-1 (61-65 each).

Branch names are those in each plan's split table (`phase3/<part id>-<slug>`). Each split is recorded by the first
part's session as a `P-<next>` row, and its status row is replaced by one row per part.

## Gate rows after splits

The stage 3a and 3b plans (merged with PRs #25 and #27) split their cards into part rows. Stage 3a parts are `<id>.<n>`
(`3a-1.1`, `3a-3.2`); stage 3b parts are `<id>` plus a letter or digit (`3b-6a`, `3b-10a1`). This set adds `3c-1a` and
`3d-2a-1` style ids. A Task 0 row check that greps one card id would then find no row. Every plan's Task 0 therefore
points here. Paste this function into the shell and use `card_merged <id>` for each dependency (tested against a status
table with card rows, part rows and a missing row):

```bash
# card_merged <id> [status file]: true when the card's own row is merged or released, or, when the card was split and
# its row replaced, when every part row is: stage 3a parts are <id>.<n> (3a-3.1); stage 3b, 3c and 3d parts are <id>
# plus a letter or digit or -<n> (3b-6a, 3b-10a1, 3c-1a, 3d-2a-1, 3c-4a-1). Prints the rows that block.
card_merged() {
  local id="$1" f="${2:-docs/handoff/PHASE3-STATUS.md}" rows
  rows=$(grep -E "^\| ${id//./\\.} \|" "$f")
  if [ -z "$rows" ]; then
    case "$id" in
      3a-*) rows=$(grep -E "^\| ${id}\.[0-9]+ \|" "$f") ;;
      *)    rows=$(grep -E "^\| ${id}([a-z]|[0-9]|-[0-9]+) \|" "$f") ;;
    esac
  fi
  [ -n "$rows" ] || { echo "no row for $id"; return 1; }
  echo "$rows" | grep -vE "\| (merged|released) \|" | cut -c1-60 | grep . && return 1
  return 0
}
# example: for id in 3a-1 3a-3b 3b-6 3c-1a; do card_merged "$id" || miss=1; done
```

Later planner decisions from the 3a plans that these plans must follow (re-read `tasks/3a-overview.md` at each
session's Task 0):

- P-70 and P-71: `mockHttp` builds keys in the 3.0-4a `requestKey` format, and `renderWithProviders` takes a history
  array and returns `getLocation()`.
- P-72: `/my-organization/:orgId` stays roles 5 and 6.
- P-73 and P-74: dataset routes stay roles 4, 5 and 6, and the guard checks `role` only. A role-5 superuser therefore
  sees "Not available" on the two role-6-only dataset pages. 3d-5 changes the `create-dataset-and-project` row to
  `null` (404 for everyone), and 3d-4b does the same for Automate under Branch R.
- P-81: `TabPanel` ids are `${idPrefix}-panel-${index}`, with the `tabA11yProps` helper.
- P-84: `DateRangeField` text and format.
- P-77: the `NotificationsPanel` prop is additive.

The 3b plans proposed D20 (role 5 is disabled on four Advanced project controls), so this set's proposed decisions
start at D21.

## Dependency graph and parallel waves

Every part also needs all of stage 3a and stage 3.0 (3.0-2b, 3.0-4b, 3.0-5, 3.0-6a, 3.0-6b) merged. External
dependencies on stage 3b are given in brackets. A wave is the earliest point at which a part's dependencies are
merged. Inside a wave, parts may run in parallel only as the conflict map below allows.

| Wave | Parts (dependencies inside 3c/3d; [external]) |
|---|---|
| 1 | 3c-1a [3b-6]; 3c-5a; 3d-1; 3d-4a; 3d-6a-1; 3d-8 [frontend PR #4 merged or closed] |
| 2 | 3c-1b, 3c-2a, 3c-2b, 3c-3a, 3c-3b, 3c-4a-1, 3c-4b-1, 3c-4b-2 (all on 3c-1a); 3c-5b (3c-5a); 3d-2a-1 (3d-1 [3b-2, 3b-6]); 3d-5 (3d-1); 3d-6a-2 (3d-6a-1, 3c-1a); 3d-7a-1 (3d-6a-1) |
| 3 | 3c-4a-2 (3c-4a-1); 3c-4b-3 (3c-4b-1, 3c-4b-2); 3c-6a (3c-5b); 3d-2a-2 (3d-2a-1 [3b-10a, 3b-3a, 3b-4]); 3d-2b-1, 3d-2b-2 (3d-2a-1); 3d-4b (3d-1; after 3d-5, see conflicts); 3d-6a-3 (3d-6a-2 [3b-7]); 3d-6b-1 (3d-6a-2, 3c-1a); 3d-7b-1 (3d-7a-1) |
| 4 | 3c-6b (3c-6a); 3d-3a (3d-2a-1, 3d-2a-2); 3d-6b-2 (3d-6b-1, 3d-6a-3); 3d-7a-2 (3d-7a-1, 3d-6a-3 [3b-7]) |
| 5 | 3d-3b, 3d-3c (3d-3a); 3d-7a-3 (3d-7a-2, 3c-1a); 3d-7b-2 (3d-7b-1, 3d-7a-2, 3d-6a-3) |

Recommended concurrency: **at most four parts at once**, chosen from different rows of the conflict map's "serialise"
column. Every part that adds a view re-records the shared fixtures, so one fixture-recording part merges at a time.
Wave 2 holds 13 parts; run it as three batches:

1. 3c-2a, 3c-3a, 3d-6a-2, 3c-5b
2. 3c-2b, 3c-3b, 3c-4a-1, 3d-7a-1
3. 3c-1b, 3c-4b-1, 3c-4b-2, 3d-2a-1, then 3d-5

Critical path: 3d-6a-1 → 3d-6a-2 → 3d-6a-3 → 3d-7a-2 → 3d-7b-2 or 3d-7a-3 (five merges; about 5 h of agent time plus
5 × CI and review). The 3d-3 chain needs 3b-10a, 3b-3a and 3b-4 (through 3d-2a-2) before 3d-3a can start.

## Conflict map (files touched by more than one part)

| Shared file | Parts | Rule |
|---|---|---|
| `e2e/routes.js` | every part that adds a view (3c-1a, 3c-2a, 3c-2b, 3c-3a, 3c-3b, 3c-4a-2, 3c-4b-3, 3c-6a, 3d-2b-1, 3d-2b-2, 3d-3a, 3d-3b, 3d-6a-2, 3d-6b-1, 3d-7a-2, 3d-7b-2) | append-only entries; on rebase keep both entries; ids are permanent |
| `e2e/fixtures/real/*`, `requests.json` | the same parts (re-record) | **serialise**: never hand-merge recorded JSON; after rebasing onto a master that gained fixtures, run `scripts/preview.sh up --reset --ci-env && npm run fixtures:discover && npm run fixtures:record` again |
| `docs/handoff/test-baseline.json`, `docs/handoff/coverage-baseline.json`, `scripts/lint/eslint-baseline.json` | all 37 parts | regenerate after rebase (`npm run counts:update`, `npm run coverage:update` if raised, `npm run lint:baseline`); never hand-merge |
| `e2e/a11y-baseline.json`, `e2e/layout-baseline.json` | parts that lower or remove entries | regenerate with `RATCHET_WRITE=1` after rebase; the diff may only decrease |
| `e2e/__screenshots__/visual-{1440,390}/` | each part's own view ids | none shared except `datasets` (3d-1, 3d-5, 3d-4b) and `admin` (3c-5a hides a tab, 3c-5b restyles): later parts re-write those baselines after rebasing |
| `docs/handoff/PHASE3-STATUS.md`, `DECISIONS.md`, `KNOWN-ISSUES.md` | every session's last commit | rebase and keep both rows; P-/K-numbers are taken at merge time (next free) |
| `src/ui/pages/component/common/DetailsViewPage.jsx` | 3c-1a (shell), 3c-1b (invite handler only) | **serialise** 3c-1a → 3c-1b. The mount contract in `tasks/3c-1.md` keeps every panel's import and props, so no other 3c/3d part edits this file (3d-6a-2 adds the `workspace-analytics-menu` view through `e2e/routes.js` steps only) |
| `e2e-real/workspaces.spec.js` | 3c-1a creates; 3c-1b, 3c-2b, 3c-3b append | one `test.describe` per part with local helpers; merge in any order |
| `e2e-real/reports.spec.js` | 3c-4a-2, 3c-4b-3, 3d-2b-1 (and 3b-7) | whichever merges first creates it; the others append a `describe` |
| `e2e-real/admin.spec.js`, `e2e/admin.spec.js`, `container/Admin/messages.js` | 3c-5a creates; 3c-6a, 3c-6b extend | sequential already (3c-5 → 3c-6) |
| `e2e-real/datasets.spec.js` | 3d-1 creates; 3d-2a-1, 3d-4a append | append-only describes |
| `e2e/analytics.spec.js`, `e2e-real/analytics.spec.js` | 3d-6a-1 creates (with a `manifest` require at the top); 3d-6b-1, 3d-7a-1/2/3, 3d-7b-1/2 append | append-only describes |
| `src/ui/theme/seriesColours.js` (new) | 3d-6a-3 creates; 3d-6b-2, 3d-7a-2, 3d-7a-3, 3d-7b-2 import | dependency already in the graph |
| `src/utils/Colors_JSON/Colors_JSON.js` | 3d-7a-3 deletes | its only users are the two `ProgressAnalytics` copies (grep in the part) |
| `src/ui/styles/Dataset.js` (69 importers) | 3d-6b-2 drops five chart-only keys after a zero-user grep; 3d-1 deliberately does not edit it | 3d-6b-2 re-runs the grep after rebase |
| `src/ui/styles/LayoutStyles.js` | 3d-8 deletes one key | no other 3c/3d part |
| `src/ui/theme/tokens.js` | 3c-5b adds a `code` group (JSON viewer) | 3a-2b and 3b-7 edit it earlier; rebase only |
| `container/Dataset/DatasetList.jsx` and its test | 3d-1, 3d-5 (button gone), 3d-4b (Automate button gone, Branch R) | **serialise** 3d-1 → 3d-5 → 3d-4b; each later part edits the same pin with `Characterization-change:` |
| `src/web.route.js`, `src/ui/navigation/routeAccess.js` and its test, `e2e/route-guard.spec.js` | 3d-5 (explicit 404 route), 3d-4b (Automate route to 404, Branch R), 3d-8 (line 260 only) | **serialise** 3d-5 → 3d-4b; both keep the static route ahead of `datasets/:datasetId` (K-23); 3d-8 is independent |
| `scripts/bundle/budget.json` | 3d-5, 3d-4b and 3d-3b lower it | each lowers from its own CI `bundle-sizes` artifact after rebase |
| `container/Workspace/AnnotationProject.jsx` | 3d-2a-2 (preview header renderer and popup props only) | owned by 3b-10a/3b-10b: 3d-2a-2 starts after both merge |
| `container/Dataset/DatasetSettings.jsx` | 3d-3a, 3d-3b | sequential (3d-3a → 3d-3b) |
| `DeleteDataItems.jsx`, `DeduplicateDataItems.jsx` | 3d-3a (crash guard), 3d-3c (D9) | sequential (3d-3a → 3d-3c) |
| `e2e/dataset-settings.spec.js` | 3d-3a creates; 3d-3b, 3d-3c append | append-only |
| `docs/handoff/TESTING.md` (reserved entities) | 3c-2b changes the `empty` row (see below) | single editor |

## Decisions

Applied with their defaults (never asked during execution, per the controller's instruction): D9 (inline re-auth
error; 3c-2a, 3c-2b, 3c-3b, 3c-6b in spirit, 3d-3c), D16 (live `reports` queue is a backend PR; 3c-4a and 3c-4b do
not wait; the preview already consumes it), D18 (Queued Tasks Status hidden behind a constant; 3c-5a), D1 (3d-5), D2
(3d-4b: no model has a working service on this fork, so its fallback applies, "Automate follows D1", default yes:
Branch R), D6 (3d-6a-1), D12 (3d-8), D15 (screenshot and axe roles 5 and 1; role 5 only for workspace, organisation
and admin pages).

**New decisions these plans propose** (numbers reserved by this plan set; if another plan has taken a number by
then, the session takes the next free one and updates the plan). Each is applied with its default until the owner
answers, and is asked one at a time, at the part named.

| Proposed | Question | Default | Asked at |
|---|---|---|---|
| D21 | Role 4 managers are offered three owner-only workspace actions (Assign Managers, Remove on the Managers tab, Archive) that the backend refuses with 403. | Keep the buttons; show the server's refusal; the archive dialog says only an owner can archive. | 3c-1a (also cited by 3c-2a, 3c-3b) |
| D22 | Report date pickers cannot start before the workspace's or organisation's creation date, and the seed creates both in Dec 2026, so 15 Aug-12 Dec 2026 cannot be picked. | A seed change (3.0-3b2 or a small seed PR) dates the main organisation and its workspaces 30 Jul 2026; no frontend change. Until then, specs use the default range and assert rows, not counts. | 3c-4a-1 |
| D23 | "Preferred Workspaces" calls four endpoints that exist only on upstream branches, not at the pinned backend. | Keep it, pinned and restyled; the alternative is to hide it as a `fix:`. | 3c-4b-2 |
| D24 | The admin role select offers roles above the caller's rank; the backend refuses them with 403. | No change in phase 3; the server's message shows in the snackbar. | 3c-6b |
| D25 | The dataset page's "Remaining" card calls `pipeline_dataset_stats`, which is dead like the D1 page. | Keep it (it fails silently; pinned) and remove it with the D1 file deletion after a release. | 3d-2a-1 |
| D26 | The create-dataset form asks for the organisation id as free text. | No change. | 3d-4a |
| D27 | Which roles may open Automate (asked only if the owner answers "keep Automate", Branch K). | Roles 5 and 6 (the backend allows role 5 or a superuser; the UI today allows only role 6). | 3d-4b |
| D28 | Advance and Performance analytics fill their charts only when `statusText === "OK"`, which is empty over HTTP/2. | Fix: accept status 200/201. The owner can confirm on the live app: if Advance Analytics draws no chart after Submit, the bug is live. | 3d-7a-1 (3d-7b-1 reuses it) |
| D29 | On the standalone `/transliteration/` page, "Copy Text" and "Close" throw a `TypeError` (the route passes no props). | Fix: Copy works on the page and the page has no Close button; the modal is unchanged. | 3d-8 |
| D30 | With PR #4 closed, the page fetches the library's language list from the external host on mount. | Fix: seed the list from `languages.js`, so opening the page sends nothing outside (Branch C only). | 3d-8 |

The plans also propose planner decisions for the splits, for deleting the never-rendered chart files (3d-6a-3,
3d-6b-2) and for a possible `mockHttp` `statusText` extension (3d-7a-1), plus about 20 `KNOWN-ISSUES.md` rows. Each
plan lists them under "End of session".

## Findings that change the cards (most important)

- **K-25 is stale:** `DataitemsTable` offers `[10, 25, 50, 100, 200]` since `04b0dfdd` (backend `MAX_PAGE_SIZE` 200).
  The 1,000-rows test and spec become 200 rows (3d-2a-2).
- **Reserved entity `empty`:** "Remove" on the workspace Members tab freezes rather than removes, and no API removes a
  workspace member. The card's real test on `empty` could not restore it (`verify_seed.py` checks its members). 3c-2b
  uses a workspace created for the test plus `nolang` and updates the `TESTING.md` reservation row.
- **Double POSTs:** archive, download all projects (3c-3b), the dataset export (3d-2b-1) and the Basic dataset save
  (3d-3, a K-row) post twice. The two archive toggles cancel each other, so the card's archive real test would flake.
  Fixed where the card owns it.
- **Render loops:** the dataset page re-requests details and members after every answer (3d-2a-1; measured first).
  `CreateNewDatasetInstance` re-renders forever and hangs Jest: its pins are mocked Playwright tests, then the fix (3d-4a).
- **Crash:** the dataset Advanced tab throws without `localStorage.DataitemsList` (3d-3a, fixed first).
- **Wrong requests in the cards:** workspace reports have no `send_user_analytics/` e-mail (it is the Payment radio) and no
  schedule control (3c-4a); `quality_reports/` is never posted (3c-4b); AnnotationDetails uses a GET-by-accident
  through `DeleteAnnotationAPI` (3c-5a pins that every request is a GET: a "tidy" would delete live annotations);
  Task Analytics has no PNG export (that pin moves to 3d-7a).
- **Role reality:** role 6 `admin` is refused on workspace details (3c-1), dataset create (3d-4a moves its real test to
  `owner_plain`), organisation `project_analytics` and Payment (3c-4b); Automate's backend needs role 5 or a superuser,
  but the UI offers it only to role 6, so nobody can use it today (3d-4b).
- **D1 and 3a-3:** 3a-3's planned `routeAccess` row gives `create-dataset-and-project` roles `[6]`. 3d-5 changes it to
  `null`, kept static, so role 1 also sees "Page not found" (K-23). `bodhan_sample.csv` is already gone (`c5f94b2d`).
- **Transliteration:** suggestions go to our own API, which has no such route at the pin. The only external call is
  the language-list fetch on mount. Master's `languages.js` has no Kokborok (Branch C previews with Bangla).

## How each part is verified against the preview stack

Each plan has a "Preview" task with exact clicks and expected results. The common frame:

1. `scripts/preview.sh up --reset` (from 3.0-2b: `up --pr <n>` for the PR's own bundle). Projects and tasks come from 3.0-3b (PR #21, merged);
   `edge-cases` and the inbox data come from 3.0-3b2.
2. Ids come from `ops/preview/.state/manifest.json` (`org.main`, `workspaces.kok-text`, `datasets.kok-qa`, ...). Logins
   come from `scripts/preview.sh accounts`. Mail goes to Mailpit at `http://localhost:8025`.
3. Accounts:
   - `owner` (role 5, superuser) for organisation, admin, dataset items and analytics; it sees neighbour data (K-58).
   - `owner_plain` for "never sees the neighbour" and where `owner` is a superuser exception.
   - `manager` for workspace `kok-text`.
   - `admin` (role 6) where its refusals are pinned (K-57).
   - `annotator` for transliteration; `nolang` as the edit or add target.
4. Widths 1440, 390 and 360 px, and a 32 px root font for the dense views; keyboard path (Tab, Enter, Escape, focus
   return), also as a mocked spec.
5. Known preview limits the plans account for:
   - K-35 / K-65: logs need Celery results.
   - K-41: queue 500 for `owner` only; 403 for others.
   - D22: dates before the seeded creation date.
   - Payment and Detailed report mails: checked in Mailpit and the worker log.
   - Advance/Performance HTTP/2 (D28): not visible in the preview; the unit test is the proof.

## What could not be verified while planning

- **Nothing was run.** The 3a contract files (`renderWithProviders` new signature, `mockHttp`, `PageHeader`, `AppDialog`,
  `ReauthDialog`, `DateRangeField`, `chartPalette`, `DataTable/*`, `Chips`, `routeAccess`), `e2e/routes.js`,
  fixtures, `e2e-real/` and the ratchet baselines do not exist yet. Test code follows the contracts by name; each
  gate checks them, and the expected pass counts are estimates to confirm at the first run.
- **Backend:** claims were read from the pinned clone (`7b3bcb30`) and never run against a stack. This covers the
  archive toggle, Payment body and permissions, the Celery queue of the Detailed report mail, the D2 model
  configuration (public env templates only; the live environment file is private and was not read) and the
  `DELETE /data/instances/<id>/` status.
- **3.0-3b (PR #21) merged after the plans were read against the code.** The seeded titles the preview steps name
  were checked against the merged seed (all present). Still unconfirmed: task ids (read through the API at run time), dated ContextualTranslation/TranslationEditing work in 15 Aug-12 Dec 2026, and Celery log rows.
- **Live server:** its HTTP version (D28) and whether the live worker consumes `reports` (D16).
- **3b-6 and 3b-10a final shapes:** `AddUsersDialog`, `InviteUsersDialog`, `MembersTable` and the 3b-10a preview
  table setup, which 3c-1, 3c-2b and 3d-2a-2 build on.
- **Interaction details:**
  - whether `DetailsViewPage` passes axe with the Analytics menu open (3d-6a-2 escalates if not);
  - mui-datatables vertical-mode DOM queries;
  - MUI Select `role="combobox"`;
  - the jsdom render-count guard in 3d-4a.
- **Frontend PR #4** is still open: 3d-8 is blocked until it is merged or closed (its gate reads the state).
