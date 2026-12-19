# Stage 3a task plans: overview, parallel waves and conflict map

Written 2026-12-19 by the plan-3a planning session (Opus high) against `origin/master` `64c977a6` (3.0-3a2 merged;
3.0-3b open as PR #21). One plan per card in this folder: `3a-1.md`, `3a-2a.md`, `3a-2b.md`, `3a-3.md`, `3a-3b.md`,
`3a-4.md`, `3a-5.md`, `3a-6.md`, `3a-7.md`, `3a-8.md`, `3a-9.md`. Each plan re-checked the card against the code and
lists where they disagree ("Card versus code"). This file holds what no single plan can: the split, the order, which
parts may run at the same time in separate worktrees, which files they share, and the status rows and decisions the
first execution session copies into `PHASE3-STATUS.md`, `DECISIONS.md` and `KNOWN-ISSUES.md` (this planning PR does
not edit those files).

## Rules every part follows

- Typography is frozen (owner, parked item P13): no font family, size, weight, line height or letter-spacing change.
  The cards' "remove `Rowdies`/`Roboto`/`sans-serif` literals" items are dropped; colour literals still go.
- Characterization first (P1), `style:` separate from `fix:` (P2), `Characterization-change:` on a deliberate pin
  change, test counts and lint baseline regenerated, the public-repo leak grep before every commit (each plan's
  "Global Constraints").
- Time is agent working time (one Sonnet-high executor plus one review round), without CI wall time (about 20 min per
  PR) and the owner's go. The owner's rule for this planning round: a part longer than about 60 minutes is split.
- Every part works whichever stage-3.0 pipeline tasks have merged: each plan has a "Pipeline-state gates" table
  (views in `e2e/routes.js` from 3.0-4a, role fixtures from 3.0-4b, axe and layout ratchets from 3.0-6a, visual
  baselines from 3.0-6b, `e2e-real` from 3.0-5). Until a gate exists the part records what it owes ("Views owed",
  "Real specs owed", "axe owed") in its session note and PR body, and attaches preview screenshots at 1440 and 390 px.

## Parts, estimates and splits

The 11 cards become 21 pull requests. Total about 1,015 agent minutes (about 17 hours), versus the stage file's
55 to 70 hours of session time (those included fixed overhead per session).

| Part | Branch | Scope | Minutes | Hard dependencies |
|---|---|---|---|---|
| 3a-1.1 | `phase3/3a-1.1-test-kit` | `makeStore`, `renderWithProviders` (role, path, user, preloadedState), `users.js` from captured `me` bodies, `mockHttp`, `viewport.js` | 50 | 3.0-3b merged (owner instruction) |
| 3a-1.2 | `phase3/3a-1.2-shell-pins` | Header, MobileNavbar (Header at 390 px), Layout, unknown-route pins; no app code | 50 | 3a-1.1 (the CI characterization check runs pins against the base's code, so `makeStore` must be on `master`) |
| 3a-2a | `phase3/3a-2a-remove-mui4` | MUI 4 imports out of 10 files, `LegacyThemeProvider` and `legacyTheme.js` deleted | 40 | 3a-1.1 |
| 3a-2b.1 | `phase3/3a-2b.1-theme-cleanup` | dead and duplicate theme keys deleted (P-60), colour literals to `tokens.legacy` with equal values, `theme.test.js`, typography pin snapshot; no visible change | 45 | 3a-2a |
| 3a-2b.2 | `phase3/3a-2b.2-operate-values` | `tokens.operate`, `tokens.shadow`, Operate values, `html.atlas-sheet` exception for landing and auth (P-62), DESIGN "Operate surfaces"; `--update-all` | 55 | 3a-2b.1 |
| 3a-3.1 | `phase3/3a-3.1-nav-table` | `navigation.js` (D4), Header renders it (desktop and mobile through the `tabs` prop), Help label (D7), fixes: brand link, modal close, menu keys | 45 | 3a-1.2 |
| 3a-3.2 | `phase3/3a-3.2-route-guard` | `routeAccess.js`, `RoleRoute`, `NotFoundPage`, `NotAvailablePage`, `AppErrorBoundary` (D3), `path="*"` routes | 55 | 3a-1.2 |
| 3a-3b.1 | `phase3/3a-3b.1-layout-frame` | `PageHeader`, landmarks and skip link, sticky header geometry (K-13), scroll-listener fix | 50 | 3a-3.1, 3a-3.2, 3a-2b.2 (soft: 3a-5.1 first, shared `Layout.js`) |
| 3a-3b.2 | `phase3/3a-3b.2-desktop-bar` | desktop app bar and menus restyled, unique menu ids fix | 50 | 3a-3b.1 |
| 3a-4.1 | `phase3/3a-4.1-notifications` | `useNotifications`, `NotificationsPanel`, `NotificationsButton`; one request (K-37); mark-read no longer navigates | 55 | 3a-3b.2 |
| 3a-4.2 | `phase3/3a-4.2-mobile-shell` | mobile bar and drawer restyle, menu button name, `header.js` deleted | 45 | 3a-4.1 |
| 3a-5.1 | `phase3/3a-5.1-feedback` | Snackbar on the app theme (`tokens.alert`), Spinner, `PageLoader` in Layout, Modal Escape and viewport fixes, `TabPanel`, Button and Tooltip pins | 55 | 3a-2b.2 |
| 3a-5.2 | `phase3/3a-5.2-reauth-dialog` | `AppDialog`, `useReauth`, `ReauthDialog` (D9), new files only | 40 | 3a-2b.2 |
| 3a-6.1 | `phase3/3a-6.1-chips` | `tokens.chip` (P-64), `RoleChip`, `StageChip`, `UserMappedBy*` return chips | 40 | 3a-2b.2 |
| 3a-6.2 | `phase3/3a-6.2-table-skin` | `DataTable/*` parts, table skin in theme, proof tables `ProjectCardList` and `WorkspaceTable`, jump-select label fix; `--update-all` | 65 | 3a-6.1, 3a-7 |
| 3a-7 | `phase3/3a-7-fields` | `MenuItems label` and unique ids fix, `FormSection`, `FormActions`, field rules, two dead files deleted | 45 | 3a-2b.2 |
| 3a-8.1 | `phase3/3a-8.1-profile-page` | ProfilePage and ProfileDetails: pins, `PageHeader`, role chip, bookmarks skin, photo button fixes | 60 | 3a-3b.1, 3a-6.2, 3a-7 |
| 3a-8.2 | `phase3/3a-8.2-account-forms` | EditProfile (kept, D5 revised), UpdateEmailDialog on `AppDialog`, ChangePassword eye names | 55 | 3a-2a, 3a-3b.1, 3a-5.2, 3a-7 |
| 3a-9.1 | `phase3/3a-9.1-date-range` | `DateRangeField`, used in MyProgress, scoped-CSS leak test | 55 | 3a-2b.2 |
| 3a-9.2 | `phase3/3a-9.2-progress-mails` | ProgressPage, RecentTasks, ScheduleMails restyle, unlabeled selects fixed | 60 | 3a-9.1, 3a-3b.1, 3a-6.2, 3a-7 |

Per card: 3a-1 100, 3a-2a 40, 3a-2b 100, 3a-3 100, 3a-3b 100, 3a-4 100, 3a-5 95, 3a-6 105, 3a-7 45, 3a-8 115,
3a-9 115 minutes. 3a-6.2 (65) is the only part above 60: if its executor runs long, it splits again at its Task
boundary (DataTable parts and `ProjectCardList` first, `WorkspaceTable` and the `--update-all` second).

Changes against `stage-3a.md`'s order: 3a-6 does not need 3a-5 (no shared file; merging after 3a-5.1 only saves one
baseline rebase); 3a-3 needs 3a-1.2, not 3a-2b (behaviour only, no theme file); 3a-9.1 needs only 3a-2b.2; 3a-8.2
needs 3a-5.2 (`AppDialog`), not 3a-6.

## Dependency graph

```mermaid
graph LR
  K11[3a-1.1 kit] --> K12[3a-1.2 shell pins]
  K11 --> M2A[3a-2a MUI 4]
  M2A --> T1[3a-2b.1 cleanup]
  T1 --> T2[3a-2b.2 Operate values]
  K12 --> N1[3a-3.1 nav table]
  K12 --> N2[3a-3.2 guard, errors]
  T2 --> F1[3a-5.1 feedback]
  T2 --> F2[3a-5.2 re-auth dialog]
  T2 --> C1[3a-6.1 chips]
  T2 --> FL[3a-7 fields]
  T2 --> D1[3a-9.1 date range]
  N1 --> S1[3a-3b.1 layout frame]
  N2 --> S1
  T2 --> S1
  F1 -. Layout.js .-> S1
  S1 --> S2[3a-3b.2 desktop bar]
  S2 --> P1[3a-4.1 notifications]
  P1 --> P2[3a-4.2 mobile shell]
  C1 --> TB[3a-6.2 table skin]
  FL --> TB
  S1 --> A1[3a-8.1 profile]
  TB --> A1
  FL --> A1
  M2A --> A2[3a-8.2 account forms]
  S1 --> A2
  F2 --> A2
  FL --> A2
  D1 --> D2[3a-9.2 progress, mails]
  S1 --> D2
  TB --> D2
  FL --> D2
```

Critical path: 3a-1.1, 3a-2a, 3a-2b.1, 3a-2b.2, 3a-3b.1, 3a-3b.2, 3a-4.1, 3a-4.2: about 390 agent minutes plus
eight CI runs (about 160 minutes), so about 9 to 10 hours from the first branch to the last merge if every wave runs
in parallel and the owner answers each go within the CI time.

## Parallel waves (separate branches in separate worktrees)

A wave starts when the parts it depends on have merged. Within a wave, merge in the order given so the later part
rebases over the shared lines named in the conflict map.

| Wave | Parts that may run at the same time | Merge order inside the wave and why |
|---|---|---|
| 1 | 3a-1.1 | alone (every later pin uses the kit) |
| 2 | 3a-1.2, 3a-2a | either; they share no source file (3a-1.2 reads `MobileNavbar.jsx`, 3a-2a changes its imports at lines 17-18; 3a-1.2's drawer test finds the menu button by role, not by icon) |
| 3 | 3a-2b.1, 3a-3.1, 3a-3.2 | any; no shared source file (theme files versus `Header.jsx`, versus `web.route.js`, `Layout.js` 116-118, new files). 3a-3.1 and 3a-3.2 both edit 3a-1.2's pins (`Header.test.jsx` versus `Layout.test.jsx`) |
| 4 | 3a-2b.2 (and any 3a-3 part still open) | alone for the theme: every wave-5 part reads its tokens |
| 5 | 3a-5.1, 3a-5.2, 3a-6.1, 3a-7, 3a-9.1, then 3a-3b.1 | 3a-5.1 before 3a-3b.1 (`Layout.js` fallbacks; 3a-3b.1 may start in parallel and rebase); `tokens.js` is touched by 3a-5.1 (`alert`), 3a-6.1 (`chip`), 3a-7 (legacy field keys): each appends its own group at the end of the object, so the rebase is mechanical; 3a-7 before 3a-6.2 (next wave) |
| 6 | 3a-3b.2, 3a-6.2, 3a-8.2 | any; 3a-8.2 touches only account files; 3a-6.2 and 3a-3b.2 share no source file (theme table keys versus `Header.jsx`, `header.js`) |
| 7 | 3a-4.1, 3a-8.1, 3a-9.2 | any; 3a-8.1 and 3a-9.2 both change the `profile-self` screenshot (ScheduleMails sits on the profile page): the second to merge rewrites that baseline |
| 8 | 3a-4.2 | alone (`MobileNavbar.jsx`, `header.js` deleted) |

Five parts at once in wave 5 is the most the conflict map allows; if fewer executors are available, run 3a-5.1,
3a-7 and 3a-9.1 first (they unblock 3a-3b.1, 3a-6.2 and 3a-9.2).

## Conflict map (files touched by more than one part)

| File | Parts (region) | Rule |
|---|---|---|
| `src/ui/pages/component/common/Header.jsx` | 3a-3.1 (links 350-666 become one list, help 736-763, brand 803-822, `MenuItem` keys 944/981/1005, `Modal` props 1230-1246); 3a-3b.1 (769-794); 3a-3b.2 (toolbar 795-1021 except the bell 834-858); 3a-4.1 (state and fetch 118-172, bell, notifications menu 1022-1192, dead popovers 1193-1224) | strictly serial: 3a-3.1, 3a-3b.1, 3a-3b.2, 3a-4.1 (line numbers are at `64c977a6`; each part re-reads them) |
| `src/ui/pages/component/common/MobileNavbar.jsx` | 3a-2a (imports 17-18); 3a-3b.1 (line 288, `position` only); 3a-4.1 (notifications 37-116, modal 321-490, a bell in the bar); 3a-4.2 (restyle) | serial in that order |
| `src/ui/Layout.js` | 3a-3.2 (boundary around 116-118); 3a-5.1 (Suspense fallbacks 101 and 116 become `PageLoader`); 3a-3b.1 (landmarks, skip link, geometry, scroll listener) | 3a-3.2 and 3a-5.1 may run together (three-line rebase); 3a-3b.1 last |
| `src/ui/pages/component/common/PageLoader.jsx` | 3a-3.2 or 3a-5.1, whichever runs first, with the contract's interface `PageLoader({ label = "Loading" })` | the second part reuses it |
| `src/ui/styles/header.js` | 3a-3b.1 (removes `parentContainer`, `AudioparentContainers`); 3a-3b.2 (desktop keys); 3a-4.1 (four modal keys); 3a-4.2 (deletes the file) | serial |
| `src/ui/styles/LayoutStyles.js` | 3a-3b.1 only (keys used by `Transliteration.jsx`, `modelname` and `textAreaTransliteration`, stay) | |
| `src/ui/pages/component/common/Modal.jsx` and Header's use of it | 3a-3.1 fixes Header's `onClose={() => fn}` (Modal reads `handleClose`, so neither the close control nor a backdrop click closes it today: verified at `64c977a6`); 3a-5.1 changes `Modal.jsx` (Escape, viewport) | 3a-5.1's Modal pins are written against the code after 3a-3.1 if it has merged (its plan says to re-run the backdrop pin first and drop the backdrop `fix:` if it already passes) |
| `src/web.route.js` | 3a-3.2 only (3a-8 no longer redirects `/edit-profile`: D5 revised) | |
| `src/ui/theme/theme.js` | 3a-2b.1, 3a-2b.2, 3a-7 (field rules), 3a-6.2 (`tableSkin`), 3a-5.1 only if it needs `MuiAlert` rules | serial by dependency: 2b.1, 2b.2, then 3a-7, then 3a-6.2; 3a-5.1 keeps alert colours in `Snackbar.jsx` via the theme palette when possible |
| `src/ui/theme/tableTheme.js` | 3a-2b.1, 3a-2b.2, 3a-6.2 | serial by dependency |
| `src/ui/theme/tokens.js`, `tokens.test.js` | 3a-2a (comment line 82; legacy tests out), 3a-2b.1 (`legacy`), 3a-2b.2 (`operate`, `shadow`), 3a-5.1 (`alert`), 3a-6.1 (`chip`), 3a-7 (legacy field keys), possibly 3a-3b.2 (app bar) | each part appends one named group and its `pairs`; never reorder existing keys |
| `src/index.css` | 3a-2b.2 (`--operate-*` mirrors), possibly 3a-3b.2 | |
| `DESIGN.md` | 3a-2a (line 293: the legacy theme sentence), 3a-2b.2 (creates "Operate surfaces" with subsections), 3a-7 and 3a-6.2 (fill only their subsection) | 3a-2b.2 first |
| `src/ui/pages/container/UserManagement/ChangePassword.jsx` and its test | 3a-2a (icons; appends pins), 3a-8.2 (eye names, layout) | 3a-2a first |
| `src/ui/pages/component/Tabs/MyProgress.jsx` | 3a-9.1 (picker block and range handler), 3a-9.2 (form layout) | serial |
| `src/ui/pages/container/UserManagement/ProfilePage.jsx` | 3a-8.1 only (ScheduleMails is a child component: 3a-9.2 changes `ScheduleMails.jsx`, not this file) | screenshot overlap only (`profile-self`) |
| 3a-1.2's pins `Header.test.jsx`, `MobileNavbar.test.jsx`, `Layout.test.jsx` | changed on purpose by 3a-3.1 (D4), 3a-3.2 (unknown route), 3a-3b.1/.2 (queries only), 3a-4.1/.2 (bell and menu names) | each with a `Characterization-change:` line |
| `e2e/csp.spec.js` | 3a-3.2 (adds a role-6 `me` fixture so the two role-6-only screens are not guarded away) | |
| `scripts/preview/shots.js` (the before/after preview screenshot helper while 3.0-6b is missing) | created by 3a-2b.1 (its plan holds the spec); later parts reuse it | 3a-2a and 3a-1 attach manual screenshots |
| `docs/handoff/test-baseline.json`, `scripts/lint/eslint-baseline.json`, `docs/handoff/coverage-baseline.json`, `e2e/routes.js`, `e2e/a11y-baseline.json`, `e2e/layout-baseline.json`, `e2e/__screenshots__/**` | every part | never merge these by hand: after rebasing, regenerate (`npm run counts:update`, `npm run lint:baseline`, `npm run coverage:update` only if the floor moved, `RATCHET_WRITE=1 ...`, `scripts/visual-update.sh --update '<ids>'`) and commit |
| `docs/handoff/PHASE3-STATUS.md`, `DECISIONS.md`, `KNOWN-ISSUES.md`, `sessions/` | every part's last commit | append only; resolve by keeping both sides |

## How each part is verified on the preview stack

The preview with seed data needs 3.0-3b merged (PR #21, merged; it brings the 13 projects, tasks, bookmarks and the 31
notifications the views produce). 3.0-3b2 (PR #34) brings notification lists of 0, 1 and 50 for the bell (14 projects, 83 notifications),
read and unread items, scheduled report mails and `enable_mail`. Until 3.0-2b merges there is no `--pr`: the executor
walks the branch on the dev server (`scripts/preview.sh up`, then the checklist). Each plan's "Preview verification"
section has the exact clicks; in short:

| Part | Accounts | Checked on the preview | Needs 3.0-3b2 for |
|---|---|---|---|
| 3a-1.1 | all 6 role accounts | `capture-me.js` captures the six `me` bodies (only `.invalid` addresses; no password written) | |
| 3a-1.2 | `annotator`, `owner` | nothing changes visibly; header links per role match the pins | |
| 3a-2a | `owner` (role 6 cannot list datasets, K-57) | Change Password eye buttons toggle; Dataset settings "Upload Data" opens and Close closes | |
| 3a-2b.1 | `owner` | screenshots of `projects`, a workspace, `admin`, own profile at 1440 and 390 are byte-equal before and after | |
| 3a-2b.2 | `owner`, landing and login signed out | calm palette, no stripes, no orange tab line, soft menu shadow, focus ring; landing and login unchanged | |
| 3a-3.1 | `annotator`, `manager`, `owner` at 1440 and 390 | links per D4, brand link, Help label, transliteration modal closes | |
| 3a-3.2 | `annotator`, `owner`, signed out | `/#/admin` as annotator shows "Not available for your role"; `/#/nothing` shows "Page not found"; real request of the guarded route answered 403 for the annotator | |
| 3a-3b.1/.2 | `owner` at 1440 and phone width, one audio route | skip link, content below the bar after resize, menus by keyboard; audio page unchanged | |
| 3a-4.1/.2 | `annotator` (3 unread of 28), `manager` (1 of 23), `owner` (10 of 50) at 390 and 1440 (3.0-3b2; with 3.0-3b alone 26, 21 and 0) | count in the button name, mark one read (count drops), mark all read, empty state for `admin` or `nolang` (no notifications), one GET per load | 3.0-3b2 brings the 50-item scroll and mixed read and unread (`owner`) |
| 3a-5.1/.2 | `owner` | Change Password mismatch shows the Atlas snackbar; page loads show the loader; `ReauthDialog` has no screen yet (Jest only) | |
| 3a-6.1/.2 | `owner` | Projects table (stage chips, pager, empty state with a filter), Workspaces table; Admin user table and a dataset items table pick up the skin | |
| 3a-7 | `owner` | create annotation project and project settings forms; labelled selects | |
| 3a-8.1/.2 | `photo`, `nolang`, `annotator`, `unverified`, `owner` | avatar, empty languages, edit name and reload, e-mail change code in Mailpit (port 8025), `/#/edit-profile` still the edit form | the mail toggle's starting state, the scheduled-mails section content |
| 3a-9.1/.2 | `annotator`, `reviewer`, `owner` | My Progress for 15 Aug to 12 Dec 2026 lists the annotator's 118 annotated tasks; "Not Authorised" for another user; Recent tasks pages | the seeded scheduled mails (until then create one and delete it on the preview) |

## Proposed rows and decisions (copied by the first execution session; not edited here)

**`PHASE3-STATUS.md`, stage 3a table.** Replace the 11 rows by the 21 parts above (task id, title, inventory id of
the card, hard dependencies, state `todo`, branch, plan `tasks/<card>.md` in Notes). Keep 3a-1's note "first part
needs 3.0-3b merged". Add a line under the table: "Parallel waves and the conflict map: `tasks/3a-overview.md`."

**`DECISIONS.md`.** Master ends at P-59 and PR #21 adds P-54 to P-58, so the stage-3a numbers start at P-60. The
3a-2b, 3a-6 and 3a-7 plans already use P-60 to P-67; the other plans use local labels, mapped here:

| Number | Plan label | Decision |
|---|---|---|
| P-60 | 3a-2b | dead and duplicate theme blocks are deleted, not revived |
| P-61 | 3a-2b | `palette.secondary` is white with ink text ("content on the primary fill"); the card's `fix:` is replaced by a guard test (no bug: it is 21:1 today) |
| P-62 | 3a-2b | the landing and auth pages keep today's value of every global rule 3a changes (`html.atlas-sheet` scope) |
| P-63 | 3a-2b | Operate tokens: surface `#FFFFFF`, line `#C5D6D1`, tableHead `#DCEBE7`, rowStripe `#F4F9F7`, rowHover `#E3F0EC`, inkMuted `#3F524C`, menu and dialog shadows |
| P-64 | 3a-6 | chip colours (`tokens.chip`, every pair at least 6.37:1) |
| P-65 | 3a-7 | in-app fields on white; hover border ink; label and select icon muted ink |
| P-66 | 3a-6 | empty-state copy ("No projects match these filters", "No projects yet", "No workspaces yet") |
| P-67 | 3a-6 | table density: cells 8 px by 12 px, line dividers, no shadow, no sticky header |
| P-68 | 3a-1 PD-1 | test users are `me` bodies captured from a fresh seeded preview (`capture-me.js`); replaced by the 3.0-4b fixtures with an equality test when those land |
| P-69 | 3a-1 PD-2, all plans | stage 3a ships as 21 PRs (splits above); 3a-1.2 waits for 3a-1.1 because pins run against the base's code |
| P-70 | 3a-1 PD-3 | `mockHttp` builds request keys itself in the 3.0-4a `requestKey` format; 3.0-4a adds an agreement test |
| P-71 | 3a-1 PD-4 | `renderWithProviders` also takes a history array as `route` and returns `getLocation()` |
| P-72 | 3a-3 P-3a3-1 | `/my-organization/:orgId` stays roles 5 and 6 (the backend at `7b3bcb30` lets role 4 read it; the guard follows the navigation) |
| P-73 | 3a-3 P-3a3-2 | dataset routes stay roles 4, 5 and 6 (role 6 without superuser is refused by the backend, K-57) |
| P-74 | 3a-3 P-3a3-3 | the guard checks `role` only, not `is_superuser`: a role-5 superuser sees "Not available" on the two role-6-only dataset pages (their buttons are already disabled for it) |
| P-75 | 3a-3b P-3a3b-1 | shell geometry from a sticky header wrapper; audio and OCR task pages keep their old geometry (K-13 stays open for them) |
| P-76 | 3a-3b P-3a3b-2 | app bar on forest with paper links and an ochre active underline, unless 3a-2b.2 set it |
| P-77 | 3a-4 P-3a4-1 | `NotificationsPanel` gains a `notifications` prop (additive contract change) so button and panel share one hook |
| P-78 | 3a-4 P-3a4-2 | a bell with the unread count in the mobile bar |
| P-79 | 3a-4 P-3a4-3 | the drawer's links become `nav aria-label="Main"`, heading "Pages" |
| P-80 | 3a-4 P-3a4-4 | notifications empty and error texts |
| P-81 | 3a-5 | `TabPanel` ids `${idPrefix}-panel-${index}` and the `tabA11yProps` helper |
| P-82 | 3a-5 | `tokens.alert`: success white on forest, error white on `#C62828`, warning ink on ochre, info ink on water (no new hex) |
| P-83 | 3a-8 | the photo control shows only on the viewer's own profile (the upload always targets the viewer) |
| P-84 | 3a-9 | `DateRangeField` text `d MMM yyyy – d MMM yyyy` (`en-IN`), forest range colour, one month at phone width |
| P-85 | 3a-5 | `ReauthDialog` ships unused; the eleven `window.alert` screens adopt it in their own cards (D9 default) |

**Owner decisions (defaults applied, nobody is asked during these parts):** D3, D4, D7 (3a-3) and D9 (3a-5) as their
defaults. **D5 default revised** by the 3a-8 plan: the card's premise is wrong. `/edit-profile` has an inbound link
(the "Edit Profile" button of your own profile, `ProfileDetails.jsx:239-245`, verified) and `EditProfile.jsx` is the
only form that edits names, phone, languages, availability, participation, username and e-mail; a redirect would
remove editing. New default: keep `/edit-profile`, restyle it, no redirect, no deletion; ask the owner at 3a-8.2
whether to merge editing into the profile page in a later card.

**`KNOWN-ISSUES.md`.** PR #21 uses K-64 to K-70 (with master's K-67), so new rows start at K-71:

| Proposed | Issue | Owner |
|---|---|---|
| K-71 | Header passes `onClose={() => handleTransliterationModelClose}` to `common/Modal`, which reads `handleClose`: neither the close control nor the backdrop closes the transliteration modal (extends K-9) | 3a-3.1 `fix:` |
| K-72 | Four menus share `id="menu-appbar"` | 3a-3b.2 `fix:` |
| K-73 | Marking a notification read also navigates (desktop: button inside the item's `Link`; mobile: `Box` `onClick`) | 3a-4.1 `fix:` |
| K-74 | The mail toggle and the photo upload on someone else's profile act on the viewer's id (`ProfilePage.jsx:48, 91`) | 3a-8.1 (photo); toggle kept, product decision later |
| K-75 | `ScheduleMails` defaults a manager's mail to organisation level (report level 1) | pinned in 3a-9.2; later card after a real-backend check |
| K-76 | `WorkspaceTable` passes the page number as the API `timeout` argument | pinned in 3a-6.2; 3c-1 |
| K-77 | Every `MenuItems` instance uses the id `demo-simple-select-standard` (four on one page in `InterAutomateDataset`) | 3a-7 `fix:` |
| K-78 | `react-date-range` CSS is imported by 4 files and sits in the main bundle from the first page load (K-24's scope is wider than thought); 3a-9.1's leak test checks the analytics picker keeps its pinned look | 3a-9.1, then P-26 adopters |

Also correct: K-14 (the Spinner already has the progressbar role and no blocking overlay), K-11 note "63 Snackbar
users" (the card said 51), K-60 note "3a-8: not shown in phase 3".

## What these plans could not verify

- Nothing was run: no Jest, Playwright, preview or Docker (the worktree had no `node_modules`; the preview stack on
  the machine belonged to another session and was left alone). Seed numbers come from `PREVIEW.md` on PR #21's branch.
- Open until the parts run, each with a fallback in its plan: whether `web.route.js` imports under Jest (3a-1.2),
  whether MUI 5 closes `Modal` on a backdrop click once the prop is right (3a-3.1, 3a-5.1), whether jsdom resolves the
  `html.atlas-sheet &` rules in `getComputedStyle` (3a-2b.2, 3a-7), whether a missing join date throws in MyProgress
  (3a-9.2), the analytics picker's default look (3a-9.1), MUI icon parity of the MUI 4 swaps (3a-2a).
- The `me` bodies are not captured yet (3a-1.1 does it on a fresh seed).
