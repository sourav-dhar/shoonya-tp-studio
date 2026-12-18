# Phase 3 inventory: logged-in app restyle (read-only survey)

> **Copied into the repository on 2026-12-18 by the planning session.** The body below is the survey as written, except
> that local workspace paths were replaced by repository names. Checked for public safety: it names no server address,
> key, account email or secret. Read the corrections first; where they disagree with the body, the corrections win.
>
> **Corrections (planner, 2026-12-18, checked against `master` at `1d7f6acc`):**
> 1. `src/ui/pages/component/common/XlitInput.jsx`, `XlitInput.test.jsx`, `e2e/transliteration.spec.js` and
>    `src/utils/xlit/*` (with their tests) exist only on the unmerged branch `feat/transliteration-xlit` (frontend PR #4),
>    not on `master`. On `master` the transliteration page has **no** tests. The "17 test files" in section 7 counts
>    that branch; `master` has 13 Jest suites (194 tests) and 7 Playwright specs (59 desktop + 61 mobile = 120 listed tests).
> 2. Line counts in this file were taken with a method that counts a last line without a newline; `wc -l` on `master`
>    gives one less for several files (for example `Header.jsx` 1248, `Layout.js` 124, `theme.js` 518, `tableTheme.js` 59,
>    `legacyTheme.js` 37). The task cards in `docs/superpowers/plans/phase3/` use the `master` counts.
> 3. ESLint baseline on `master` (`npx eslint src --ext .js,.jsx`): 533 files, 4 errors (all in
>    `Label-Studio/ocrRtlDirection.test.js`), 1,144 warnings; 21 of them are `no-dupe-keys` (the `theme.js` duplicates of 1.2).
> 4. The backend's `OCRTableEditing` project type, which `TaskTable` routes to `OCRTable/`, is not in this fork's
>    `projects/project_registry.yaml`; the seed uses `OCRTranscriptionEditing` for the OCR case.

Repo: this repository (`sourav-dhar/shoonya-tp-studio`), branch `master` at `1d7f6acc` (`git pull origin master` said "Already up to date").
Companion backend read for facts: the backend repository `sourav-dhar/shoonya-tp-core`, directory `backend/`.
Survey method: grep and file reads only; nothing was run or built, no repo file was changed. "Not verified" means I did not check it in a browser or against a running backend.
Working-tree note: at the start of the survey `e2e/transliteration.spec.js` showed as modified (+9/-5, `focus()` instead of `click()`); at the end `git status` was clean. I did not touch it, so another process changed it meanwhile. The transliteration test descriptions below follow the committed version.

Scope counts (exclusions: Label-Studio, CL-Transcription, OCRTable, Landing, auth pages, tests): 162 `.js/.jsx` files in the survey set.
- 22 in-scope routes, listed in section 2.
- Shared component files: `component/common` 35 (excluding the test), `Project` 12, `Tabs` 18, `Workspace` 1, `Organization` 2, `ConfirmDialog` 1, so 69.
- Container files: Admin 7, Dataset 20, Glossary 3, Organization 1, Progress 18, Project 13, Transliteration 2, UserManagement 16 (9 in scope), Workspace 5.

---

## 1. Architecture facts

### 1.1 Routing, Layout, gating
- Router is `HashRouter` (`src/web.route.js:103`); every logged-in route is `ProtectedRouteWrapper(<Layout component={...} Backbutton? backPressNavigationPath? />)`, lines 112-322.
- Auth gate: `ProtectedRoute` (`web.route.js:90-96`) only checks `localStorage.shoonya_access_token` through `authenticateUser()` (`src/utils/utils.js:4-11`). It is not a role gate.
  - **No route is role-gated.** `/#/admin`, `/#/datasets`, `/#/workspaces` open for any signed-in user. The nav only hides the links, and screens hide or disable their own buttons.
- 401 handling: `src/utils/sessionExpiry.js` installed in `src/index.js:21`. A 401 clears tokens, resets redux and goes to `/#/` with a notice. The e2e `session.spec.js` covers it.
- There is no catch-all `path="*"` route and no error boundary anywhere (grep, 0 hits). An unknown hash renders an empty page. There is no 404 or error screen and no footer; "Footer" only appears in commented code.
- `Layout` (`src/ui/Layout.js`, 125 lines):
  - Renders `Header` (lazy, `Suspense fallback="Loading...."`, lines 100-106), then a container with an optional `BackButton` (line 112-114, `sx color:"white"`), then the page in `Suspense` (115-117).
  - Layout calls `window.addEventListener('scroll', ...)` in the render body (line 79-83): a listener leak per render. The `show` state is never used for UI.
  - `localStorage.rtl === "true"` injects a `<style>` into `<head>` (85-91). Header also injects `#rtl-style` (`Header.jsx:251-288`), so there are two mechanisms.
  - Audio and OCR pages switch to `Audioroot`/`Audiocontainer` through a pathname test (`isProjectTaskPage`, line 93). That is phase 4-5, but it shares `LayoutStyles`.
  - `LayoutStyles.js:20-30` `root.height = window.innerHeight` and `header.js:4-10` `parentContainer.marginBottom = innerHeight*0.13`, `width = innerWidth*0.98`. Both are evaluated once at module load, so they do not follow resize or rotation.
  - Layout wraps in another `ThemeProvider` with the same theme. Theme providers nest: `index.js:27-33` (MUI5 + MUI4 legacy) then `web.route.js:330`, `Layout.js:96`, and 62 files that import `ThemeProvider` under `ui/` (excluding Landing). `tableTheme` is provided in 32 files.
- Roles (numeric): `src/utils/UserMappedByRole/Roles.js` 1 Annotator, 2 Reviewer, 3 SuperChecker, 4 WorkspaceManager, 5 OrganizationOwner, 6 Admin. This matches backend `users/models.py:60-73`, so every role exists in this fork.
- Desktop nav (`Header.jsx:347-565`, `renderTabs`):

| Role | Links |
|---|---|
| 1, 2, 3 | Projects, Analytics (lines 348-382) |
| 4 WorkspaceManager | Workspaces, Projects, Analytics (383-424). **No Datasets link, though `/datasets` works.** |
| 5 Owner | Organization (`/my-organization/<org.id or 1>`), Projects, Datasets, Analytics, Admin (425-492) |
| 6 Admin | same five as Owner (493-561) |
| other | `null` |

- Mobile nav (`Header.jsx:567-663` `tabs`, passed to `MobileNavbar`, breakpoint `down("md")` at line 105) is a **different rule set**:
  - Organization only for 5/6, Workspaces only for 4, Datasets for 4/5/6, Admin **only for 6**, Projects and Analytics for all.
  - So desktop/mobile differ: WSM sees Datasets on mobile only; Owner sees Admin on desktop only.
- User menu (`Header.jsx:666-689`): My Profile `/profile/<id>`, My Progress `/progress/<id>`, Change Password `/Change-Password`, Logout (`dispatch(Logout()); localStorage.clear(); navigate("/")`).
- Settings menu (691-708): Transliteration (opens a modal, not the `/transliteration/` route), Enable RTL-typing (checkbox, `localStorage.rtl`, `document.documentElement.dataset.rtlTyping`, dispatches `rtltypingchange`).
- Help menu (733-746) and `appInfo` (748-760) `window.open("https://github.com/AI4Bharat/Shoonya/wiki/Shoonya-FAQ")`.
- Brand: `Header.jsx:800-819` renders `<a onClick={navigate("/projects")}>` (no href, not keyboard operable) with `Shoonya_Logo.webp` and the text "Shoonya" (`headerTitle` uses the **Rowdies** font, `header.js:44`).
- Notifications: `fetch(NotificationAPI)` raw, refetched on `[unread, selectedNotificationId]` (`Header.jsx:117-171`) and duplicated in `MobileNavbar.jsx:40-94`. Mark-read uses `PATCH /notifications/changeState`.
- Header mounts `FetchLoggedInUserDataAPI("me")` into redux on every Layout mount (`Header.jsx:173-175`). The initial `fetchLoggedInUserData.data` is `[]` (`reducers/UserManagement/FetchLoggedInUserData.js`), so every role check is `undefined`-safe but briefly false.
- Redux API layer: `redux/actions/apitransport/apitransport.js` (axios) writes `apiStatus` (`progress`, `error`, `message`, `loading`). About 21 files read `apiStatus`. Many screens also call raw `fetch(obj.apiEndPoint(), obj.getHeaders())` directly, so there are two request paths.
- `BASE_URL`: `src/config/config.js` (`REACT_APP_BASE_URL`, default `http://localhost:8000`); `ENDPOINTS` in `src/config/apiendpoint.js` (20 lines).
- Localisation: `src/config/localisation.js` (61 lines, `translate()`); ~84 `translate(` calls in these areas. Most strings are plain English literals.

### 1.2 Theme and CSS locations
| File | Role |
|---|---|
| `src/ui/theme/tokens.js` (100) | Language Atlas tokens, `pairs`, focus ring. Guarded by `tokens.test.js`. |
| `src/ui/theme/theme.js` (519) | MUI5 theme `themeDefault`. |
| `src/ui/theme/tableTheme.js` (60) | `createTheme({...themeDefault, components:{...}})` overriding MuiButton, MuiPopover, MUIDataTableFilter, MuiFormControl (`padding:"24px"`). Used by 33 files (32 `ThemeProvider`s). |
| `src/ui/theme/legacyTheme.js` (38) | MUI4 theme for the legacy `ThemeProvider` in `index.js:30`. |
| `src/index.css` (103) | CSS vars mirroring tokens, `body{background:paper}`, global `:focus-visible` ring (ochre outline plus ink box-shadow), `.full-page-loader`. |
| `src/ui/styles/{Dataset,header,LayoutStyles,GlobalStyles,AudioTranscriptionLandingStyle}.js` | `makeStyles` from `@mui/styles`. `Dataset.js` (316) is imported by **70 files**; `AudioTranscriptionLandingStyle.js` (648) by 14 (phase 4-5); `header.js` and `LayoutStyles.js` by 2 each; `GlobalStyles.js` by 0 (dead). |
| `src/IndicTransliterate/index.css` | Imported globally by `Transliteration.jsx:5` (red hover, `!important`). Loaded eagerly because `Transliteration` is imported by `web.route.js:29` and `Header`. |

**Theme defects that change what a restyle will actually do** (by JS semantics; not verified in a browser):
- `theme.js` has duplicate keys in one object literal, so the later one wins and the earlier `styleOverrides` blocks are dead:
  `MUIDataTableFilterList` (167, 429), `MUIDataTableFilter` (181, 454), `MUIDataTable` (216, 434), `MUIDataTableToolbar` (228, 444), `MUIDataTableBodyCell` (240, 480).
  The surviving later blocks use MUI4-style `{paper, responsiveBase, root}` without `styleOverrides`, which MUI5 ignores. So the intended table min-height, hidden filter chips and `textTransform: capitalize` on body cells probably never apply. `MUIDataTableBodyRow` (419), `MUIDataTableHeadCell` (464), `MuiBox.root` (414), `MuiButton.label` (344), `MuiTab.wrapper` (also v4-only) are dead in the same way.
- Live and global: `MuiPaper` (273-281) `boxShadow:"none !important"`, `borderRadius:0`, `border:1px solid rgb(224 224 224)` on **every** Paper (Menu, Popover, Dialog, Drawer, Alert, Card). `MuiTableCell.head` (261-272) `backgroundColor:"#F8F8FA !important"`. `MuiTableRow` (141-160) zebra `#D6EAF8`/`#E9F7EF` (blue/green). `MuiTabs.indicator` `#FD7F23` (367-373). `MuiAppBar` gradient `#f1f1f1 -> #ffffff` (302-311). `MuiButton` size heights 40/30 with `borderRadius:20px`. `MuiIconButton` `borderRadius:5%`. `body2.color #0C0F0F`, `caption.color #3A3A3A`.
- `palette.secondary` is all white (`theme.js:13-18`), so `color="secondary"` buttons are white-on-white.

### 1.3 Styling approaches (survey set of 162 files)
| Approach | Files |
|---|---|
| MUI5 `sx=` | 119 |
| inline `style={...}` | 82 |
| `makeStyles` (`@mui/styles`) definitions | 5 style modules (`ui/styles/*`), consumed by about 80 files; plus `SuperCheckerTasks.jsx` imports `@mui/styles` directly |
| `styled()` (MUI5) | 15 |
| `withStyles` | 0 live (only a comment in `Layout.js:10`) |
| MUI4 `makeStyles` | 0 |
| CSS files imported by in-scope files | `react-date-range` default CSS (5 files, global), `IndicTransliterate/index.css` (1) |
| files containing a hex literal | 41 (about 170 rgb/rgba literals in 37 files) |
| `!important` | 39 occurrences in 15 files (header.js 18, theme.js 2, Dataset.js 1, AudioTranscription 1, others) |

### 1.4 Legacy MUI 4 (`@material-ui/*`) imports
Real imports in the survey set: **11 import lines in 10 files**, all trivial (icons and one `IconButton`); the rest are comments.
| Area | File:line | What |
|---|---|---|
| Shell | `component/common/MobileNavbar.jsx:17-18` | `Menu`, `Close` icons |
| Shared | `component/common/AddUsersDialog.jsx:1`, `InviteUsersDialog.jsx:1` | `Add` icon |
| Shared | `component/common/DetailsViewPage.jsx:46` | `DriveEta` icon |
| Account | `container/UserManagement/ChangePassword.jsx:21-23` | `IconButton`, `Visibility`, `VisibilityOff` |
| Dataset | `container/Dataset/DatasetSettings.jsx:12-13` | `IconButton`, `Close` |
| Analytics | `Progress/MetaAnalytics/MetaAnalytics.jsx:26`, `Progress/Workspace/MetaAnalytics.jsx:26`, `Progress/TaskAnalytics/TaskAnalytics.jsx:17`, `Progress/Workspace/TaskAnalytics.jsx:25` | `KeyboardArrowDown`, `FilterList` icons |
| Theme | `ui/theme/legacyTheme.js:1` | MUI4 `createTheme` |
| App root | `src/index.js:8` | legacy `ThemeProvider` |
| Out of scope | `CL-Transcription/TranscriptionRightPanel.jsx:71` | icons |
Migration is mechanical: swap to `@mui/icons-material` and `@mui/material/IconButton`, then delete `legacyTheme.js`, the provider and its test lines in `tokens.test.js:4,38,42,56`. Because `@material-ui/core` ThemeProvider still wraps the app, MUI4 JSS can still style `IconButton`s in ChangePassword and DatasetSettings; after migration these pick up the MUI5 theme (borderRadius 5%, focus ring).

### 1.5 Hard-coded colours and fonts (in-scope, outside the theme files)
- `#2C2799` (old indigo): 11 occurrences, 8 files. `Dataset/DatasetSearchPopup.jsx:34`, `Project/SearchPopup.jsx:22`, `Project/AllTaskSearchPopup.jsx:30` (set imperatively, see risk 5), `Tabs/WorkspaceSetting.jsx:183` (button background), `Progress/TaskAnalytics/TaskCountAnalyticsChart.jsx:355`, `AudioTaskAnalyticsChart.jsx:356` (recharts fill), `ui/styles/header.js:198` (`menuButton`), `AudioTranscriptionLandingStyle.js:39,426,477,526` (phase 4-5).
- `#FD7F23` (old orange): `theme.js:370` (tab indicator) and `Dataset/DatasetDetails.jsx:239` (Tabs `TabIndicatorProps`).
- Other hex, heaviest first (files): `AudioTranscriptionLandingStyle.js` 44; `Project/ProjectAnalytics.jsx` 35; `common/DetailsViewPage.jsx` 31; `Admin/TaskDetails.jsx` 18 and `AnnotationDetails.jsx` 18 (JSON-tree and Monokai-style colours: `#F92672 #A6E22E #AE81FF ...`); `header.js` 16 (`#2A61AD`, `#2e5cb8`, `#1a3a7a`, `#303F9A`); `Dataset.js` 6; `Project/TaskTable.jsx` 6; `SuperCheckerTasks.jsx` 5; `MobileNavbar.jsx` 5; chart files 5 each (`#17b2e8`).
- Top repeated literals: `#E0E0E0` x26, `#FFF` x19, `#FFFFFF` x16, `#F5F5F5` x16, `#D3D3D3` x10, `#CF5959` x8, `#17B2E8` x8, `#515A5A` x6, `#3A3A3A` x6, `#2A61AD` x4 (profile avatar `ProfilePage.jsx:365-367`, plus the three avatar styles in `header.js` with `!important`).
- Role and stage chips are rgba colours in code: `utils/UserMappedByRole/UserMappedByRole.js` (green, purple, orange, blue, grey, tomato), `UserMappedByProjectStage.js`. Used in project, members and admin tables.
- Bookmark star `#f57c00` (`BookmarkButton.jsx:70`); Chart.js dataset colours from `utils/Colors_JSON/Colors_JSON.js`.
- Fonts: `Roboto` literal in 11 `fontFamily: "Roboto"` plus 14 `'Roboto, sans-serif'` (Dataset/Project card files, TaskTable.jsx:936, SuperCheckerTasks.jsx:538, every recharts `fontFamily="Roboto"` x9 files, `Dataset.js:7,227`, `LayoutStyles.js:105`); `Rowdies` in `header.js:44,179`, `GlobalStyles.js:71,85` (the header brand font); `"sans-serif"` in `header.js:20`. `Poppins` is not named in any in-scope file (still loaded by `ui/theme/fonts.js:13-15`, together with Rowdies; fonts.js keeps them for the legacy files, per FORK_NOTES).
- `<html lang="en">` is fixed in `public/index.html:2`; Bengali and Chakma content is not language-tagged. `<title>` is "Shoonya TP Studio".

### 1.6 mui-datatables and its theme
- 30 files import `mui-datatables` (list in section 3). 27 use a `customFooter` (page jump `Select`) and the same `options` skeleton (`rowsPerPageOptions [10,25,50,100]`, `selectableRows:"none"`, `download/print/filter/search false`, `responsive:"vertical"` or `"standard"`).
- Server-side tables (`serverSide: true`): `TaskTable.jsx:1079`, `SuperCheckerTasks.jsx`, `AllTaskTable.jsx:369`, `DataitemsTable.jsx:384`, `RecentTasks.jsx`, `AnnotationProject.jsx` (dataset item preview). Everything else paginates client-side.
- 28 files copy the same effect: after mount they `querySelector('.MuiDataTable-responsiveBase')` and `classList.add('MuiDataTable-vertical')` (e.g. `ProjectCardList.jsx:57-59`, `TaskTable.jsx:206-210`). mui-datatables 4 class names are `MUIDataTable-*`, so these are probably no-ops (not verified). Do not assume they matter, but do not rename the classes without checking.
- Tables are wrapped in `<ThemeProvider theme={tableTheme}>` (32 files), so restyling `tableTheme.js` plus `theme.js` table keys is the single lever for all 30 tables.
- Cell and header rendering is custom: columns use `customBodyRender`/`customHeadLabelRender` (e.g. `TaskTable.jsx:540-542` puts a search `IconButton` with `SearchIcon id={col.name+"_btn"}` in the header). Rows are arrays of JSX (`TaskTable.jsx:444-518` builds `[id, ...data, status, <Link><CustomButton/></Link>]`), so cell content is JSX, not data.

### 1.7 Chart libraries
| Library | Files | Where |
|---|---|---|
| `chart.js` + `react-chartjs-2` | 5 | `Progress/ProgressAnalytics.jsx` (bar, `ChartJS.register` lines 32-40), `Progress/Workspace/ProgressAnalytics.jsx`, `PerformanaceAnalytics/PerformanceAnalytics.jsx`, `Progress/Workspace/PerformanceAnalytics.jsx`, `component/Project/ProjectAnalytics.jsx` (Pie, `ChartJS.register` line 41) |
| `recharts` | 9 | `Progress/TaskAnalytics/{TaskCountAnalyticsChart,AudioTaskAnalyticsChart,ContextualSentenceVerificationChart,SingleSpeakerAudioTranscriptionEditing}.jsx`, `Progress/MetaAnalytics/{Audio...,Sentance...,Word...,SingleSpeaker...}Chart.jsx`, `common/ResponsiveChartContainer.jsx` (20 lines) |
| `html2canvas` + `jspdf` | 6 | PNG/PDF export of `#chart-container` (`ProgressAnalytics.jsx:792-806`, workspace copy) |
| `react-date-range` `DateRangePicker` | 11 | analytics, reports, MyProgress, logs; default CSS imported globally in 5 files |
| `date-fns` | 12 | formatting (`formatDistanceToNow` in Header) |
| `react-json-tree` | Admin `TaskDetails`, `AnnotationDetails` | JSON viewer with its own colour theme |
| `react-drag-drop-files` `FileUploader` | `Dataset/DatasetSettings.jsx:15,237` | drag and drop upload |
| `material-ui-dropzone` | 1 (`common/DragAndDrop.jsx`, dead) | none live |
| `quill` | 0 in scope (CL-Transcription only) | phase 4-5 |
Chart colours: Chart.js uses `colorsData` (`utils/Colors_JSON`), recharts uses hex/rgb literals per bar. Fonts in charts are hard-coded `Roboto`. No `Atlas` palette in any chart.

### 1.8 Dialogs, modals, loaders, snackbars
- Dialogs: MUI `Dialog` or `Popover` inline in each screen (about 40 uses; counts per file in section 3). No single dialog wrapper. `common/Modal.jsx` (56) is a custom MUI `Modal` with a position computed once from `window.matchMedia` (used by Header's transliteration modal and DatasetSettings). `ConfirmDialog.jsx` is used only by CL-Transcription (phase 4-5).
- Re-auth pattern: 8 files confirm destructive actions by re-calling the Login API with `localStorage.email_id` plus a typed password and `window.alert("Invalid credentials...")` on failure (`TaskTable.jsx:1094-1109`, `SuperCheckerTasks.jsx:698`, `MembersTable.jsx:656,664`, `DeleteProjectTasks.jsx:159`, `Deallocation...jsx:266,273`, `DeleteDataItems.jsx:160`, `DeduplicateDataItems.jsx:184`). Also `Admin/EditProfile.jsx:216` uses `alert()`. `AdvancedOperation.jsx:478-490` has the same pattern.
- Snackbar: `common/Snackbar.jsx` (40) is used in 51 in-scope files (64 repo-wide). It builds a **new `createTheme()` per render** with only a Snackbar override (lines 9-18) inside an `MuiThemeProvider`, so the `Alert` renders with the default MUI palette, not the Atlas theme. Fixed 10 s `autoHideDuration`. `Alert variant="filled"`. State is one `{open,message,variant}` object per screen.
- Loaders: `common/Spinner.jsx` (39) is a `CircularProgress` over the `progressDiv` style from `Dataset.js` (used in 35 in-scope files), shown as `{loading && <Spinner/>}`; `FullPageLoader.jsx` + `hooks/useFullPageLoader.jsx` is used only by the Label Studio screens. `Layout`'s own fallback is the plain text `Loading....`.
- No skeletons; empty states are mostly `textLabels.body.noMatch` ("No records "), not designed.

### 1.9 localStorage keys touched by in-scope code
`shoonya_access_token`, `shoonya_refresh_token`, `email_id` (re-auth), `rtl`, `enableTags`, `source` (Header writes it unconditionally), `projectSelectedFilters` (ProjectList), `datasetSelectedFilters` (DatasetList), `searchFilters`, `labelAll`, `labellingMode`, `Stage`, `SuperCheckerStage` (TaskTable/SuperCheckerTasks hand off to Label Studio), `TaskData` (read by `Transliteration.jsx`), `projectData`, `Dataitem`, `DataitemsList`, `TransliterateLogging`. Anything that renames these breaks the hand-off to phase 4-5 screens.

### 1.10 Accessibility baseline (static grep)
- No `<h1>`, `<main>` or `<nav>` landmark in the app interior (only `AuthShell` has `main`); headings are Typography variants chosen for size: ProfilePage goes h4 (organisation) then h3 (user). No skip link in the shell.
- 34 `IconButton`s; 26 have neither `aria-label` nor `title` text on the element. Many sit inside a `Tooltip` with a string title (MUI gives them a name), but not these: header table-column search buttons (`TaskTable.jsx:407-412` and the same in `AllTaskTable`, `SuperCheckerTasks`, `RecentTasks`, `DataitemsTable`), the three password show/hide toggles (`ChangePassword.jsx:187,224,260`), `MobileNavbar.jsx:309` menu button, `BookmarkButton` (state in Tooltip only), `TablePaginationActions.jsx` (2).
- Clickable non-controls: Header logo `<a onClick>` (no href), `MobileNavbar` (2), `TaskTable`, `SuperCheckerTasks`, `Glossary`.
- Colour-only state: `NotificationsIcon` unread dot colour (`Header.jsx:1090-1098`), role/stage chips (text is present), bookmark star filled vs outline (icon shape differs).
- `TabPanel` is copy-pasted 14 times (grep) and wraps content in `<Typography>` (a `<p>`), nesting block content in a paragraph.
- Table headers cannot be sorted (`sort:false`); keyboard path into tables relies on mui-datatables.
- Existing axe tests cover only the landing and auth pages (`e2e/a11y.spec.js`).

---

## 2. Screen inventory
Roles column: "route" = any signed-in user can open the URL (section 1.1). "Nav" = who sees the nav link. "Screen gate" = how the screen itself hides content. Line counts are `wc -l`. API paths abbreviated: `P=/projects/`, `W=/workspaces/`, `D=/data/`, `O=/organizations/`, `T=/task/`, `U=/users/`, `A=/users/account/`.

### 2.1 Shell
| Item | Files (lines) | Notes |
|---|---|---|
| Layout/Header/nav/snackbar/loaders | `Layout.js` 125, `common/Header.jsx` 1249, `MobileNavbar.jsx` 494, `BackButton.jsx` 14, `Snackbar.jsx` 40, `Spinner.jsx` 39, `FullPageLoader.jsx` 11, `styles/header.js` 236, `LayoutStyles.js` 110 | Data: `GET A me/fetch/`, `GET /notifications/` (raw fetch), `PATCH /notifications/changeState`, `POST A update_ui_prefs/` (unused handler, commented out). States: notifications empty, loading is silent, fetch error logs only. Risky: RTL style injection and `dataset.rtlTyping` event, `keydown` Escape listener re-registered every render (`Header.jsx:194-199`, deps `[keyPress]`), `window.open`, `localStorage.clear()` on logout, transliteration `Modal` embedding the page, `Menu key={setting}` using an object as key (`[object Object]`). Responsive: `useMediaQuery(down("md"))` swaps whole AppBar for MobileNavbar (Drawer plus notifications Modal). Dead: `Footer`, `renderSpinner/renderError` (commented), `handleTranscriptionFlowChange`, `appInfo`/`Popover`s (`moreHorizon`, `popoverAnchorEl`) that never open. Tests: none. |

### 2.2 Profile and account
| Route | Components | Data sources | Roles | States and notes |
|---|---|---|---|---|
| `/profile/:id` (`web.route.js:131`) | `ProfilePage` 486, `ProfileDetails` 260, `ScheduleMails` 653, `MyProgress` 713 (dormant here), `RecentTasks` 398 (dormant), `UpdateEmailDialog` 98, `BookmarkButton` 80 | `GET A <id>/...` (`FetchUserById`), `POST A enable_email/` (raw fetch, uses **logged-in** id), `POST U account/<id>/edit_user_profile_image/` (axios multipart), `GET /projects/user-projects/` (bookmarks), `POST A update/`, `POST A update_email/`, `POST A verify_email_updation/`, `GET U languages/fetch/`, scheduled mail CRUD `U <id>/{schedule_mail,get_scheduled_mails,update_scheduled_mail,delete_scheduled_mail}/`, `GET W user-workspaces/loggedin-user-workspaces/` | route; screen: mail toggle and "View Progress" for WSM/Owner/Admin or self (`ProfilePage.jsx:408`); ScheduleMails and Bookmarks only for self and WSM/Owner/Admin (`450,457`); photo upload hidden `Input type=file` + `label`/`IconButton component="span"` (`357-380`) | Loading: `Spinner`. Error: snackbar only. Empty: no handling for missing `userDetails.organization` (crash if null). Forms: ProfileDetails has first/last name, email (+verify dialog), phone, username (required), languages multi-select with Chips, availability, participation; no inline validation beyond `required`. Tables: bookmarked projects (`MUIDataTable`), ScheduleMails (columns + Actions, 6 Selects). Avatar colour `#2A61AD !important`; Chip list without `key` (`:403`). `MyProgress`/`RecentTasks` are commented out here (`:438-445`). |
| `/edit-profile` (`:119`) | `UserManagement/EditProfile.jsx` 336 | same as ProfileDetails (near duplicate: diff shows 156 differing lines) | route; **no link to it exists** (the "Edit Profile" button is commented out, `ProfilePage.jsx:421-426`) | Reachable only by typing the URL. Candidate for removal or redirect. |
| `/Change-Password` (`:125`) | `ChangePassword.jsx` 301 | `PATCH A <id>/update_my_password/` (raw fetch; the API class says POST, `ChangePassword.js` is overridden by `method:"PATCH"` at call site) | route | Three password fields with show/hide `IconButton`s from MUI4 (unnamed), mismatch check is client side only ("New Password and Confirm Password must match"); fields cleared before the request (`:84-87`); status via `apiStatus` effect (`:52-60`). |
| `/progress/:id` (`:153`) | `ProgressPage.jsx` 134 (component is **named `ProfilePage`**, `:18`), `MyProgress` 713, `RecentTasks` 398 | `GET A <id>/fetch/`, `POST U user_analytics/`, `GET T annotated_and_reviewed_tasks/get_users_recent_tasks/` (server paged), `GET P types/` | route; screen: content for WSM/Owner/Admin or self; others get red "Not Authorised to View Details" (`:~110`) | `MyProgress`: `DateRangePicker` (`react-date-range` + global CSS), 3 `Radio`s (Annotator/Reviewer/SuperChecker), project-type `Select`s, `MUIDataTable`. Risky: date-range picker, `react-date-range` CSS leakage. |

### 2.3 Projects
| Route | Components | Data | Roles | States, forms, tables, risky parts |
|---|---|---|---|---|
| `/projects` (`:137`) | `Project/ProjectList.jsx` 199 (memo wrapper; List/Card radio is inverted: "List" renders `ProjectCardList` = table, "Card" renders `ProjectCard` = grid), `ProjectCardList.jsx` 450, `ProjectCard.jsx` 189, `common/ProjectCard.jsx` 127, `common/ProjectFilterList.jsx` 252, `common/Search.jsx` 60, `BookmarkButton.jsx` 80 | `GET P projects_list/optimized/?project_type&project_user_type&archived_projects`, `GET P user-projects/`, bookmark `POST/DELETE P <id>/bookmark|unbookmark/` | all roles (nav: all) | Filters persisted in `localStorage.projectSelectedFilters` (`ProjectList.jsx:~85-100`), filter `Popover`. Table columns (`ProjectCardList.jsx`): Project Id, Project Title, Project Type, Project Stage (`UserMappedByProjectStage` chip), Target Language, Project Mode, Workspace Id, Bookmarked, Action. Client-side pagination; search is a global redux string (`SearchProjectCards`) matched in JS (`ProjectCardList.jsx:~67-105`). `Search` autofocuses on mount (`Search.jsx:18-20`). Empty: table "No records"; card view shows nothing. Fixed `minHeight` table from dead theme key. Bookmarked first (`useMemo`). |
| `projects/:id` (`:143`, `backPressNavigationPath="/projects"`) | `ProjectDetails.jsx` 499, `ProjectDescription.jsx` 50, tabs below | `GET P <id>` | all roles; tabs gated by membership (`:191-215`) | Tab visibility computed: Annotation tasks and Annotators if `isAnnotators`; Review if reviewer; Super Check if superchecker; Reports/Analytics if any of them; All Tasks only for WSM/Owner/Admin. **Selected tab is a redux index** (`projectTab.value`, `:185`), so tab order changes with role. The "Reports"/"Analytics" tabs have an `onClick={handleClick}` that opens nothing (dead anchor). Info cards: values map `labeled_task_count` to "Unassigned Review Tasks" and `reviewed_task_count` to "Unassigned Super Check Tasks" (labels vs fields, `:168-180`). Settings `IconButton` only for WSM/Owner/Admin with `marginLeft:140px` (`:468`). |
| tab: Tasks (annotation/review) | `component/Project/TaskTable.jsx` 1430, `FilterList.jsx` 233, `SearchPopup.jsx` 91, `common/FindAndReplaceDialog.jsx` 50, `common/ColumnList.jsx` 107 | `GET T?project_id&...` (server paged), `POST P <id>/next/`, `POST P <id>/assign_new_tasks/`, `assign_new_review_tasks/`, `POST P <id>/unassign_tasks/?annotation_status=[..]`, `unassign_review_tasks/`, `POST T <id>/find_and_replace_words_in_annotation/`, `POST /users/auth/jwt/create` (re-auth) | members of the project | Dynamic columns from `task.data` keys (`:523-545`), status column, "Annotate/Edit/View/Review" link-button into task screens (routes depend on `project_type`: Acoustic or `VerbatimTranscriptionCharacterTagging` -> `AudioTranscriptionLandingPage`, OCR table -> `OCRTable`, else `task/` or `review/`). Toolbar: status filter popover, column chooser, De-allocate dialog (re-auth), Pull Size Select (0.5x/1x/1.5x of `tasks_pull_count_per_batch`), Pull New Batch (disabled with reason Tooltip), Find and Replace. Writes `searchFilters`, `labelAll`, `Stage`, `labellingMode`. `window.addEventListener("resize")`. Empty: "No records " string. Pull is gated by `max_pending_tasks_per_user`, `is_archived`, frozen users. Highest-risk table in the app. |
| tab: Super Check Tasks | `SuperCheckerTasks.jsx` 980 (imports `@mui/styles` directly), `SuperCheckerFilter.jsx` 111, `AllTasksFilter.jsx` 145, `AllTaskSearchPopup.jsx` 115 | `assign_new_supercheck_tasks/`, `unassign_supercheck_tasks/`, tasks list | super checkers | Same pattern as TaskTable; second copy to keep in sync. |
| tab: All Tasks | `AllTaskTable.jsx` 436 | `GET T?...` (server paged) | WSM/Owner/Admin | serverSide table, search popups, `AllTasksFilter`. |
| tab: Annotators/Reviewers/Super Checkers | `MembersTable.jsx` 797, `AddUsersDialog.jsx` 388, `InviteUsersDialog.jsx` 214, `Tabs/Invites.jsx` 81 | `POST P <id>/add_project_annotators|add_project_reviewers|add_project_supercheckers/`, `remove_annotator/`, `remove_frozen_user/`, `POST P <id>/<reviewer path>/`, `GET O <orgId>/users/`, `GET U invite/pending_users/`, approve/reject manager suggestions, `POST U invite/generate/`, `invite/regenerate/` | add/remove buttons for WSM/Owner/Admin (`MembersTable.jsx:428-454`) | Used on project, dataset (`type="dataset"`) and organisation pages. Columns: Name, Email, Role (chip), Actions, Invited By. Re-auth plus "Incorrect pin" `window.alert`. CSV email parsing in InviteUsersDialog (`FileReader`, `accept=".csv"`, hidden `input`). |
| tab: Reports | `ReportsTable.jsx` 459 | `POST P <id>/get_analytics/` | members | `DateRangePicker`, role `Radio`s, `MUIDataTable`; hard-coded `#CF5959`-style hex (1). |
| tab: Project Analytics | `ProjectAnalytics.jsx` 635 | same endpoint | members | `Pie` (`chart.js`), `DateRangePicker`, 35 hex colours. |
| `projects/:id/projectsetting` (`:159`) | `ProjectSetting.jsx` 101 (tabs Basic/Advanced/Read-only/Logs) | `GET P <id>` | route; link only for WSM/Owner/Admin; Advanced controls disabled for WSM in places (`AdvancedOperation.jsx:545,657,668,694,752,809`) | `BasicSettings.jsx` 474 (`PUT P <id>/` via `EditUpdate`, language and domain selects, `OutlinedTextField`), `AdvancedOperation.jsx` 862 (publish `POST P <id>/project_publish/`, archive with password dialog, export `project_export/`, pull `pull_new_items/`, download `export_project_tasks/` and csv/json/tsv, change stage `change_project_stage/`, metadata download), `ReadonlyConfigurations.jsx` 242, `ProjectLogs.jsx` 347 (`GET P <id>/get_async_task_results/?task_name=` table with `DateRangePicker`), `DeleteProjectTasks.jsx` 410, `DeallocationAnnotatorsAndReviewers.jsx` 688, `DownloadProjectButton.jsx` 230 (creates and clicks a temp `<a>` link, `:115`), `SuperCheckSettings.jsx` 217, `ExportProjectDialog.jsx` 107. Archive and delete flows use re-auth plus `window.alert`. |
| `create-annotation-project/:id` (`:200`; **`:id` is the workspace id**) | `Workspace/AnnotationProject.jsx` 1589 | `GET P types/`, `P language_choices/`, `GET D instances/?dataset_type=`, `D dataset_fields/<type>/`, `POST D dataitems/get_data_items/` (server-paged preview, `DatasetSearchPopup`), `POST P` (create) | route; entry buttons on the workspace page | Largest form in the app (36 `sx` blocks): title, description, domain/type `Select`s, dataset instance select, sampling mode and parameters, filter string, variable parameters, annotators per task, stage, auto-annotation, acoustic stage, `Switch` "Auto-copy L1 to L2". "Required" is a `Typography label=` prop (no real `required`). Create disabled with a long boolean (`:1533-1546`). After create it `navigate(replace)` then `window.location.reload()` (`:376-380`). Preview table is serverSide `MUIDataTable`. |
| `create-collection-project/:id` (`:206`) | `CollectionProject.jsx` 311 | `POST P` with `workspace_id:+id` | route | same entry, small form; `window.location` not used. |

### 2.4 Workspaces and organisation
| Route | Components | Data | Roles | Notes |
|---|---|---|---|---|
| `workspaces` (`:212`) | `Workspace/WorkSpaceList.jsx` 34, `common/WorkspaceTable.jsx` 322, `Workspace/AddWorkspaceDialog.js` 103 | `GET W` (`Organization/GetWorkspace`), `POST W` | nav: WSM only; Owner/Admin reach it only by URL | Columns Id, Name, Manager, Created By, Actions; the Add dialog opens from the org page. |
| `workspaces/:id` (`:188`) | `WorkSpaceDetails.jsx` 139, `common/DetailsViewPage.jsx` 702 (shared with org), `Tabs/ProjectTable.jsx` 368, `Tabs/Annotators.jsx` 493, `Tabs/ManagersTable.jsx` 425, `common/WorkspaceReports.jsx` 808, `Progress/Workspace/{TaskAnalytics,MetaAnalytics,ProgressAnalytics,PerformanceAnalytics}.jsx` | `GET W <id>`, `W <id>/projects/`, `W <id>/members/`, `W <id>/list-managers/`, `addmembers/`, `assign_manager/`, `removemembers/`, `unassign_manager/`, `remove_frozen_user/`, `W <id>/{cumulative_tasks_count,cumulative_tasks_count_all,periodical_tasks_count,performance_analytics_data,project_analytics,user_analytics,send_user_analytics}/`, `POST /functions/schedule_project_reports_email` | route | Tabs: Projects, Members, Managers, Reports, Analytics (menu: Task/Meta/Advance/Performance). Settings icon is always visible: the gate `Annotator !== role \|\| Reviewer !== role \|\| SuperChecker !== role` is always true (`DetailsViewPage.jsx:~284`). Invite dialog is also reachable here (`InviteUsersDialog`, CSV). |
| `workspaces/:id/workspacesetting` (`:194`) | `WorkspaceSettingTabs.jsx` 93, `Tabs/BasicWorkspaceSettings.jsx` 235, `Tabs/WorkspaceSetting.jsx` 192 | `PUT W <id>/`, `POST W <id>/archive/`, `GET /functions/download_all_projects?workspace_id=` | route | Archive uses re-auth; a `#2C2799` button (`WorkspaceSetting.jsx:183`). |
| `my-organization/:orgId` (`:218`) | `Organization/MyOrganization.jsx` 17 -> `DetailsViewPage` (`pageType=organization`), `Tabs/Workspaces.jsx` 13, `Tabs/Members.jsx` 31, `Tabs/Invites.jsx` 81, `Organization/OrganizationReports.jsx` 819, `prefered_workspace.jsx` 397, `Tabs/OrganizationSettings.jsx` 63 | `GET O <id>/users/`, `PUT O <id>/` (`EditOrganization`), `O <id>/{project_analytics,user_analytics,quality_reports,send_user_analytics}/`, `U invite/generate/`, `POST /functions/schedule_project_reports_email` | nav: Owner/Admin; others reach by URL | Title and "Created by" read from `fetchLoggedInUserData.organization`. Reports: Users / Project / **Payment** reports radios (`OrganizationReports.jsx:548-550`; backend mentions "payment" only in report tasks, not verified). |

### 2.5 Admin
| Route | Components | Data | Roles | Notes |
|---|---|---|---|---|
| `/admin` (`:112`) | `Admin/DashBoard.jsx` 83 (4 tabs: Task Details, Annotation Details, User Details, Queued Tasks Status), `TaskDetails.jsx` 266, `AnnotationDetails.jsx` 190, `UserDetail.jsx` 568, `UserInfo.jsx` 127, `Admin/EditProfile.jsx` 277, `QueuedTasksDetails.jsx` 364 | `GET T <id>/`, `T <id>/annotations/`, `GET A user_details`, `PATCH A <id>/edit_user_details/`, `GET /tasks/get_celery_tasks`, `GET A <id>/fetch/` | nav: Owner (desktop only) and Admin; route open to all | `react-json-tree` JSONTree (own colour theme, 18 hex each), task-id lookup `TextField` plus Button, user table (columns Id, Email, UserName, First, Last, Languages, Participation, Role, Active, Actions), user-edit `Dialog` with role `Select`, `alert()` on role demotion (`EditProfile.jsx:216`). `TaskDetails` shows only "Task not found"/"Something went wrong"; it never reports a network failure. |

### 2.6 Datasets
| Route | Components | Data | Roles | Notes |
|---|---|---|---|---|
| `datasets` (`:224`) | `Dataset/DatasetList.jsx` 176, `DatasetCardList.jsx` 387 (table: Dataset Id/Title/Type/Action), `DatasetCard.jsx` 176, `common/DatasetCard.jsx` 58, `DatasetFilterList.jsx` 190, `DatasetSearchPopup.jsx` 108 | `GET D instances/?dataset_visibility&dataset_type` | nav: Owner/Admin on desktop, WSM/Owner/Admin on mobile (see 1.1); "Automate Datasets" and "Create Dataset & Project" buttons `disabled` unless Admin (`:141,154`) | Same inverted List/Card radio. Filters in `localStorage.datasetSelectedFilters`. |
| `datasets/:datasetId` (`:230`) | `DatasetDetails.jsx` 271, `common/DataitemsTable.jsx` 440, `Tabs/DatasetProjectsTable.jsx` 377, `DatasetLogs.jsx` 328, `common/DatasetReports.jsx` 443, `MembersTable` (type `dataset`), `DatasetDescription.jsx` 50 | `GET D instances/<id>`, `D instances/<id>/users/`, `POST D dataitems/get_data_items/` (server paged), `D instances/<id>/projects/`, `GET D instances/<id>/get_async_task_results/?task_name=`, `POST D instances/<id>/project_analytics/` | route | Tabs: Datasets, Members, Projects, Logs, Reports (Settings tab commented out `:245,263`). The settings gear gate is always true (`:159`). Row actions per dataset item; `DateRangePicker` in logs. |
| `datasets/:datasetId/datasetsetting` (`:236`) | `DatasetSettingTabs.jsx` 72, `Tabs/BasicDatasetSettings.jsx` 258, `DatasetSettings.jsx` 334, `DownloadDataSetButton.jsx` 149, `DeleteDataItems.jsx` 411, `DeduplicateDataItems.jsx` 325 | `PUT D instances/<id>/`, `GET D instances/<id>/download/?export_type=CSV|JSON|TSV`, `POST D instances/<id>/upload/` (multipart `dataset`,`filetype`,`deduplicate`), `GET D instances/accepted_filetypes/`, `POST D dataitems/<ids>/delete_data_items/`, `GET D instances/<id>/remove_duplicates_from_dataset_instance/?deduplicate_fields_list=` | route | **Upload uses `FileUploader` from `react-drag-drop-files` inside a custom `Modal`**; delete and dedupe use the re-auth pattern; a `Switch` "Delete Duplicate Records". Download creates blobs. MUI4 `IconButton` Close icon. |
| `create-Dataset-Instance-Button` (`:263`) | `CreateNewDatasetInstance.jsx` 325 | `GET D instances/dataset_types/`, `POST D instances/` (`instance_name, parent_instance_id, instance_description, dataset_type, organisation_id, users`) | route | Form with `helperText`/`error` per field (`:168-202`), the only form with inline error text. Uses `Header` import but not rendering it. |
| `datasets/automate` (`:242`) | `AutomateDatasets.jsx` 36, `InterAutomateDataset.jsx` 454, `IntraAutomateDataset.jsx` 69, `DraftDataPopulation.jsx` 284, `PopulateAiModel.jsx` 371 | `POST /functions/automated_sentence_text_translation_job`, `/functions/schedule_draft_data_json_population`, `GET /functions/get_indic_trans_supported_languages`, `POST /functions/<model>` | button disabled unless Admin, route open | Model lists hard-code "AI4Bharat IndicTrans", "IndicTrans V2", "AI4Bharat-Dhruva ASR" (`InterAutomateDataset.jsx:286,295`, `PopulateAiModel.jsx:268`). The backend `functions/` module exists but the model services are AI4Bharat's (not verified that any works on this fork; FORK_NOTES says no MT or ASR for Kokborok). |
| `datasets/create-dataset-and-project` (`:248`) | `CreateDatasetAndProject.jsx` 1046 | `GET D instances/?dataset_type=SpeechConversation`, `D instances/<id>/pipeline_dataset_language/`, `D instances/<id>/pipeline_dataset_stats/`, `POST D instances/validate_pipeline_csv/` and more | button disabled unless Admin | **Cannot work on this backend**: `validate_pipeline_csv` and `pipeline_dataset_stats` have no match anywhere in `backend-repo/backend` (grep). The page is a "Josh Talks child-speech / Bodhan" pipeline with "organisation fixed to AI4Bharat, audio uploaded on ShaktiCloud" copy (`:997-1009`) and a sample file `public/sample-files/bodhan_sample.csv`. Complex: Stepper, `<input type=file accept=.csv>`, polling with back-off, Blob download. |

### 2.7 Analytics, glossary, transliteration
| Route | Components | Data | Roles | Notes |
|---|---|---|---|---|
| `analytics` (`:273`) | `Progress/ProgressList.jsx` 70 (tabs Task / Meta / Advance / Performance), `TaskAnalytics/TaskAnalytics.jsx` 343 + 4 recharts charts, `MetaAnalytics/MetaAnalytics.jsx` 311 + 4 recharts charts, `ProgressAnalytics.jsx` 1166, `PerformanaceAnalytics/PerformanceAnalytics.jsx` 559 | `GET O public/1/cumulative_tasks_count/` (**org id 1 hard-coded**, `Progress/TaskAnalytics.js`), `GET O public/<orgId>/cumulative_tasks_count/?metainfo=true` (MetaAnalytics), `POST O <orgId>/cumulative_tasks_count/`, `periodical_tasks_count/`, `performance_analytics_data/` | nav: every role | `Progress/Workspace/*` is a near duplicate (diff 330 lines vs org copy; `PerformanceAnalytics` copies differ by 48 lines) used by the workspace page; `Progress/Workspace/ProgressList.jsx` is dead (0 importers). Controls: `DateRangePicker`, project-type and language `Select`s, base-period `Select`, PNG/PDF export (`html2canvas`+`jsPDF`). The `public/...` endpoints rely on `Workspace.public_analytics` flag (`backend organizations/views.py:2777`). |
| (no route; embedded in LSF screens) | `Glossary/Glossary.jsx` 723, `AddGlossary.jsx` 385, `SuggestAnEdit.jsx` 231 | `https://glossary-api.ai4bharat.org/glossary-explorer/v1/{domain,sentence/phrases/search,review,glossary/create,suggest}` | used by LSF/ReviewLSF/SuperCheckerLSF (phase 4-5) | Hard-coded AI4Bharat host (FORK_NOTES lists it). Add/Suggest are blocked by `privacyGuard`; remaining lookups send the task's source text. Contains an `MUIDataTable` and `@ai4bharat/indic-transliterate` inputs. |
| `transliteration/` (`:257`) | `Transliteration/Transliteration.jsx` 265, `languages.js` 253, `common/XlitInput.jsx` | `https://xlit-api.ai4bharat.org/tl/<lang>/<word>` (owner decision per FORK_NOTES), `POST /logs/transliteration_selection/` (blocked) | route only; the same component is the Header modal | Reads `getProjectDetails.tgt_language` from redux and `localStorage.TaskData`. Imports `IndicTransliterate/index.css`. Only screen with real tests (e2e + Jest). |

### 2.8 Dead or unreachable (grep: 0 importers, or commented-out routes)
- Routes: commented-out `pro2`, `pro3` (`web.route.js:285-296`). `/edit-profile` has no inbound link. `/transliteration/` has no nav link (Header opens the modal; the call is commented, `Header.jsx:695`). `create-Dataset-Instance-Button` is reachable only from the datasets page button.
- Files with zero importers: `common/Autocomplete.jsx`, `common/Card.jsx`, `common/DragAndDrop.jsx`, `common/StandardTextField.jsx`, `common/UserCard.jsx`, `Tabs/AnnotatorsTable.jsx` (302), `Tabs/SettingsTable.jsx`, `Progress/Workspace/ProgressList.jsx`, `Project/AnnotateTask.jsx` (286, with 4 hex and `window.location.reload()`), `styles/GlobalStyles.js`. `ConfirmDialog.jsx` is used only by phase 4-5.
- `Header` imported but unused in `ProjectDetails.jsx:14`, `CreateNewDatasetInstance`, `CollectionProject`.

---

## 3. Shared component inventory
"Users" counts importing files in the survey set (static import analysis); "tokens?" means it already uses `tokens`/theme rather than literals. Almost nothing in `component/*` imports `tokens`; the 100% token-driven code today is the landing, auth pages and `theme.js` itself.

### 3.1 `component/common` (35 files)
| File (lines) | Purpose and props | Users | tokens? | Risk |
|---|---|---|---|---|
| `Header.jsx` (1249) | AppBar, role nav, 4 menus, notifications, settings, transliteration modal | 1 (Layout); 3 unused imports | partly (via theme) | **High**, see 1.1 |
| `MobileNavbar.jsx` (494) | `tabs, userSettings, appSettings, appInfo, loggedInUserData` Drawer plus notifications Modal | 1 | no (5 hex, JSS) | High |
| `BackButton.jsx` (14) | `label, backPressNavigationPath` contained primary button; Layout forces `color:white` | 1 | uses theme primary | Low |
| `Button.jsx` (9) `CustomButton` | `label, buttonVariant, color, disabled` + rest -> MUI `Button` | **47 files** (52 imports) | theme only | **High blast radius** (`color="warning"`, `secondary` white) |
| `Snackbar.jsx` (40) | `open, handleClose, anchorOrigin, variant, message, hide` | 51 | **no** (own default theme) | High |
| `Spinner.jsx` (39) | CircularProgress over `progressDiv` (Dataset.js) | 35 | no | Medium |
| `FullPageLoader.jsx` (11) | `.full-page-loader` in `index.css` | LSF only | no | Low (phase 4) |
| `Modal.jsx` (55) | `open, handleClose, top, left, topTranslate, leftTranslate, isTransliteration` | 2 | no (`#FFFFFF`) | Medium (position computed once; `disableEscapeKeyDown`) |
| `Tooltip.jsx` (20) | wrapper | 9 here, 8 in CL | no | Low |
| `TabPanel.jsx` (43) | `children,value,index` | 2 (and 13 local copies) | no | Low, merge candidate |
| `OutlinedTextField.jsx` (11), `StandardTextField.jsx` (10, dead), `Autocomplete.jsx` (27, dead) | thin wrappers | 17 / 0 / 0 | theme | Medium (17 forms) |
| `MenuItems.jsx` (36) | `Select` wrapper, `menuOptions, value, handleChange` | 8 (dataset forms) | no | Medium |
| `Search.jsx` (60) | global redux search box, autofocus, dispatches `SearchProjectCards` on mount | 12 | no | Medium (shared global state) |
| `ColumnList.jsx` (107) | "View Columns" popover with checkboxes | 12 | no | Medium |
| `TablePaginationActions.jsx` (71) | first/prev/next/last icon buttons | 2 | no | Low (2 unnamed buttons) |
| `ProjectCard.jsx` (127), `DatasetCard.jsx` (58) | card visuals (`Roboto` inline) | 1 each | no | Low |
| `ProjectFilterList.jsx` (252) | Popover with filters; writes filters up | 2 | no | Medium |
| `AddUsersDialog.jsx` (388) | Dialog by `addUserTypes` (annotator, manager, project annotator/reviewer/superchecker) | 2 | no | High (many API paths) |
| `InviteUsersDialog.jsx` (214) | emails chips plus CSV file read | 2 | no | Medium (FileReader) |
| `UpdateEmailDialog.jsx` (98) | verify new email | 2 | no | Medium |
| `ExportProjectDialog.jsx` (107), `FindAndReplaceDialog.jsx` (50) | Dialogs | 1 each | 3 hex in Find&Replace | Low |
| `DetailsViewPage.jsx` (702) | org + workspace page shell, tabs, dialogs, menus | 2 | 31 hex | **High** |
| `DataitemsTable.jsx` (440) | server-paged dataset items table | 1 | no | High (dynamic columns, search popup `getElementById`) |
| `WorkspaceTable.jsx` (322) | workspace list table | 2 | no | Medium |
| `WorkspaceReports.jsx` (808) | reports with date range, send-email | 1 | no | High |
| `DatasetReports.jsx` (443) | dataset reports | 1 | no | Medium |
| `ResponsiveChartContainer.jsx` (19) | recharts `ResponsiveContainer` | 8 | no | Medium |
| `XlitInput.jsx` + test | transliteration input (Jest-tested) | 4 here, 6 in LSF | no | **Medium, has tests** |
| `UserCard.jsx` (40), `Card.jsx` (44), `DragAndDrop.jsx` (25) | dead | 0 | | none |

### 3.2 `component/Project` (12), `Tabs` (18), `Workspace` (1), `Organization` (2), `ConfirmDialog`
| File | Purpose | Users | Risk |
|---|---|---|---|
| `Project/TaskTable.jsx` 1430 | annotation/review task table (props `type`, `ProjectDetails`) | 1 (ProjectDetails) | **Highest** (section 2.3) |
| `Project/SuperCheckerTasks.jsx` 980 | supercheck task table | 1 | High |
| `Project/MembersTable.jsx` 797 | members, also used for datasets | 4 (Details, Invites, Members, DatasetDetails) | High |
| `Project/ProjectAnalytics.jsx` 635, `ReportsTable.jsx` 459 | per-project analytics and reports | 1 each | High (chart.js, date range) |
| `Project/AllTaskTable.jsx` 436, `SuperChecker.jsx` 219 | all-tasks, super checker panel | 1 each | Medium |
| `Project/FilterList.jsx` 233, `SuperCheckerFilter.jsx` 111, `AllTasksFilter.jsx` 145 | status filter popovers (`Dataset.js` classes) | 1/1/2 | Medium |
| `Project/SearchPopup.jsx` 91, `AllTaskSearchPopup.jsx` 115 | column search popovers; set `#2C2799` on header icon by id | 1 / 3 | **High** (null deref if the `_btn` id disappears) |
| `Tabs/AdvancedOperation.jsx` 862 | project admin actions | 1 | High |
| `Tabs/BasicSettings.jsx` 474, `ReadonlyConfigurations.jsx` 242 | project settings | 1 each | Medium |
| `Tabs/BasicDatasetSettings.jsx` 258, `BasicWorkspaceSettings.jsx` 235, `WorkspaceSetting.jsx` 192, `OrganizationSettings.jsx` 63 | settings forms | 1-2 | Low-Medium |
| `Tabs/Annotators.jsx` 493, `ManagersTable.jsx` 425, `ProjectTable.jsx` 368, `DatasetProjectsTable.jsx` 377, `Workspaces.jsx` 13, `Members.jsx` 31, `Invites.jsx` 81 | detail-page tables | 1-2 each | Medium |
| `Tabs/MyProgress.jsx` 713, `RecentTasks.jsx` 398 | profile/progress panels | 2 each | Medium-High |
| `Tabs/AnnotatorsTable.jsx` 302, `SettingsTable.jsx` 19 | dead | 0 | none |
| `Workspace/AddWorkspaceDialog.js` 103 | create workspace dialog | 1 | Low |
| `Organization/OrganizationReports.jsx` 819, `prefered_workspace.jsx` 397 | org reports | 1 / 1 | High |
| `ConfirmDialog.jsx` 51 | confirm Complete/Cancel (hard-coded "Complete") | 1 (CL) | out of scope |

---

## 4. Risk register (15 riskiest things to break in a restyle)
Tests column: **E2E-mock** = Playwright with `e2e/support/mockApi.js` (today returns role 5 for `me`, `[]` for every other GET, `{}` otherwise, so it only proves "page mounts"); **Jest** = `renderWithProviders`.
Existing tests that touch this scope: `tokens.test.js`, `fonts.test.js` (theme), `XlitInput.test.jsx`, `e2e/transliteration.spec.js` (`/transliteration/`), `e2e/privacy.spec.js:35` (loads `/projects` signed in, empty list), `e2e/session.spec.js` (401 on `/projects`). Nothing else renders an in-scope screen.

| # | Risk | Why | Would existing tests catch it? |
|---|---|---|---|
| 1 | Global `MuiPaper` / `MuiTableCell` / `MuiTableRow` / `MuiButton` overrides in `theme.js` (273-281, 261-272, 141-160, 333-366) | Every Paper (menus, dialogs, cards, snackbars) gets a forced border and no shadow; table zebra is blue/green; changing them restyles all 30 tables, every dialog and all 47 `CustomButton` users at once. Dead duplicate `MUIDataTable*` keys will "start working" if fixed, changing table heights and cell casing. | No. Needs screenshot tests of 3-4 representative tables and dialogs. |
| 2 | `TaskTable` / `SuperCheckerTasks` / `AllTaskTable` (server-paged, dynamic columns from task data, JSX rows, links into Label Studio, pull/deallocate with re-auth) | Row array shape and `Link` targets depend on `project_type`; `localStorage` hand-off (`labelAll`, `searchFilters`, `Stage`, `labellingMode`) feeds phase 4-5 screens; a visual refactor that touches the row builder breaks entry into annotation. | No. Needs characterization tests with seeded tasks (section 7). |
| 3 | `Header.jsx` (1249 lines): role nav, notifications, RTL injection, transliteration modal, logout | One file holds role gating (desktop and mobile rules differ), `localStorage.clear()`, `document.head` style injection, `rtltypingchange` event used by OCR screens (`ocrRtlDirection`), Escape listener. Splitting it can silently drop one. | Partly: `transliteration.spec` signs in and loads Header; `ocrRtlDirection.test.js` covers the RTL side. No role-nav test. |
| 4 | MUI4 vs MUI5 and JSS vs emotion collisions | `LegacyThemeProvider` still wraps the app; `@mui/styles` `makeStyles` classes (70 files via `Dataset.js`) are injected after emotion, which is why `header.js` uses `!important`; JSS rules can beat `sx` and theme. Two `IconButton`s (ChangePassword, DatasetSettings) are MUI4 and ignore the MUI5 theme. | No. |
| 5 | Imperative DOM colouring by id: `document.getElementById(col + "_btn").style.color = "#2C2799"` (`SearchPopup.jsx:22,32`, `AllTaskSearchPopup.jsx:30,46`, `DatasetSearchPopup.jsx:34,48`) | Renaming or wrapping the header `SearchIcon id=...` or changing the header renderer throws `Cannot read properties of null`; colour is a leftover indigo and is lost on rerender. | No. |
| 6 | `ProjectDetails` tabs: redux index (`projectTab.value`) plus role-computed tab list, copy-pasted `TabPanel` (14 copies) | Reordering, renaming or adding a tab changes what a stored index means; role cases (annotator vs reviewer vs owner) each render a different set. | No. Needs per-role snapshot of tab labels. |
| 7 | Charts: Chart.js (5 files) and recharts (9 files) with hard-coded hex, `html2canvas` PNG/PDF export of `#chart-container`, `react-date-range` global CSS | New palette must be passed as data, not CSS; html2canvas fails on unsupported CSS colour functions and ignores CSS variables in some cases (not verified); the date-range CSS is global and styles `.rdr*` for the whole app; `ResponsiveChartContainer` needs a sized parent. | No. |
| 8 | File upload and drag/drop: `FileUploader` (`DatasetSettings.jsx:237`), CSV invite (`InviteUsersDialog.jsx:150-156`), profile photo (`ProfilePage.jsx:357-380` hidden `Input` + `label`), Create-Dataset CSV | Hidden inputs are driven by a `label htmlFor` or `component="span"`; restyling buttons can detach the label and make upload unreachable by keyboard. | No. |
| 9 | Re-auth confirmation dialogs (8 files) with `window.alert` and the Login API | Password field inside a Dialog inside a table cell; autofocus; `localStorage.email_id`. Dialog restyle must keep focus order; `window.alert` blocks and cannot be styled. | No. |
| 10 | `Layout` geometry: `height: window.innerHeight`, `marginBottom: innerHeight*0.13`, fixed `AppBar`, scroll listener leak, `Backbutton` white text | The offset below the AppBar is a viewport fraction computed at load; any new header height produces overlap or a gap; the white BackButton text relies on the primary-filled button. | No (responsive spec covers only landing and auth). |
| 11 | Snackbar's own `createTheme()` (51 users) | It ignores the Atlas theme; fixing it changes severity colours everywhere (forest primary, contrast). `Alert variant="filled"` colours must be checked for 4.5:1. | No. |
| 12 | Forms with MUI `Select`/`OutlinedTextField` (17 users) and `FormControl padding:24px` in `tableTheme` | `tableTheme.MuiFormControl.root.padding:"24px"` inflates every FormControl inside a table theme provider (toolbars, filters, pagination `Select`). | No. |
| 13 | `AnnotationProject.jsx` create flow (1589 lines, `window.location.reload()`, long disabled expression, dataset preview table with search popup) | Creating a project is the owner's core job; restyle touches 36 `sx` blocks, variable-parameter inputs and `Switch`. | No. |
| 14 | Role/stage chips and Admin `react-json-tree`, bookmark star | Colour-coded rgba chips carry meaning in tables; JSON tree theme colours are hex in two files; changing contrast could hide state. | No. |
| 15 | Global CSS: `:focus-visible` ring in `index.css`, `IndicTransliterate/index.css` (global red hover, `!important`), `react-date-range` CSS, LS/quill CSS from lazy chunks | Leaks across screens. Whether the vendored Label Studio and `cl_ui.css`/`lsf.css` styles stay in `<head>` after leaving an annotation screen is **not verified** (LSF is imported as a module, not an iframe, `LSF.jsx:6`; its CSS is injected by JS). | `fonts.spec.js` checks the focus ring on the landing page only. |

---

## 5. Suggested grouping: four stages, 33 independently shippable tasks
Complexity 1 (trivial) to 5 (hard). "Needs" lists dependencies. Each task should ship with the characterization tests listed in section 7 for its screens. Do the stage in the order shown.

### Stage 3a: shell, profile and account, shared components (9 tasks)
| ID | Task | Cx | Needs |
|---|---|---|---|
| 3a-1 | **Test harness**: extend `mockApi` with role-parameterised `me` (roles 1-6) and fixtures per route; Jest helpers; screenshot plus axe spec that visits every in-scope route logged in (baseline before any change). | 3 | none |
| 3a-2 | **Theme foundation**: fix duplicate/dead keys in `theme.js`, move literals to tokens, decide `MuiPaper` policy, `palette.secondary`, tab indicator, `tableTheme`; migrate 11 `@material-ui` imports to MUI5 and drop `LegacyThemeProvider`/`legacyTheme.js` (update `tokens.test.js`). | 4 | 3a-1 |
| 3a-3 | **Shell desktop**: `Layout`, `Header` desktop AppBar, user/settings/help menus, nav (single role-to-links table shared with mobile), `BackButton`, fix layout geometry and scroll-listener leak, add 404/empty route and error boundary page. | 5 | 3a-2 |
| 3a-4 | **Shell mobile and notifications**: `MobileNavbar`, shared `NotificationsPanel` replacing the two copies, `header.js` removal. | 4 | 3a-3 |
| 3a-5 | **Feedback primitives**: `Snackbar` (use the app theme), `Spinner`/loaders, `Modal`, `Tooltip`, `TabPanel` (single copy), shared dialog pattern with the re-auth form; `CustomButton`. | 3 | 3a-2 |
| 3a-6 | **Data table skin**: `tableTheme`, mui-datatables chrome (toolbar, footer `Select`, `TablePaginationActions`, `ColumnList`, `Search`, `MenuItems`), role and stage chips (`UserMappedByRole`, `UserMappedByProjectStage`). Prove on `ProjectCardList` and `WorkspaceTable`. | 4 | 3a-2, 3a-5 |
| 3a-7 | **Field primitives**: `OutlinedTextField`, `MenuItems`, `Autocomplete`, form layout conventions, remove dead wrappers. | 2 | 3a-2 |
| 3a-8 | **Profile and account**: `ProfilePage`, `ProfileDetails`, `UpdateEmailDialog`, `EditProfile` (redirect or delete), `ChangePassword` (labelled show/hide). | 3 | 3a-5, 3a-7 |
| 3a-9 | **Progress page and mail schedule**: `ProgressPage`, `MyProgress`, `RecentTasks`, `ScheduleMails`, `react-date-range` theming (shared date-range wrapper reused later). | 4 | 3a-6 |

### Stage 3b: projects (10 tasks)
| ID | Task | Cx | Needs |
|---|---|---|---|
| 3b-1 | Project list: `ProjectList`, `ProjectCardList`, `ProjectCard` (both), `ProjectFilterList`, `BookmarkButton`. | 3 | 3a-6 |
| 3b-2 | Project details shell: `ProjectDetails`, `ProjectDescription`, tab bar, tab-visibility table by role (replace redux index with keys only if the e2e pin is in place). | 3 | 3a-5 |
| 3b-3 | `TaskTable` plus `FilterList`, `SearchPopup`, `FindAndReplaceDialog`, `ColumnList` (replace the `getElementById` colouring with state). | 5 | 3b-2, 3a-6 |
| 3b-4 | `AllTaskTable`, `AllTasksFilter`, `AllTaskSearchPopup`. | 3 | 3b-3 |
| 3b-5 | `SuperCheckerTasks`, `SuperChecker`, `SuperCheckerFilter`. | 4 | 3b-3 |
| 3b-6 | `MembersTable`, `AddUsersDialog`, `InviteUsersDialog`, `Invites` (also serves org and dataset pages, so land before 3c-1 and 3d-2). | 4 | 3a-6 |
| 3b-7 | `ReportsTable`, `ProjectAnalytics` (Chart.js pie, date range). | 4 | 3a-9 |
| 3b-8 | `ProjectSetting`, `BasicSettings`, `ReadonlyConfigurations`, `ProjectLogs`. | 3 | 3b-2 |
| 3b-9 | `AdvancedOperation` plus `DeleteProjectTasks`, `DeallocationAnnotatorsAndReviewers`, `DownloadProjectButton`, `SuperCheckSettings`, `ExportProjectDialog` (re-auth dialogs). | 5 | 3b-8, 3a-5 |
| 3b-10 | `AnnotationProject` and `CollectionProject` creation forms. | 5 | 3a-7, 3a-6 |

### Stage 3c: workspaces, organisation, admin (6 tasks)
| ID | Task | Cx | Needs |
|---|---|---|---|
| 3c-1 | `DetailsViewPage` shell plus `WorkSpaceList`, `WorkspaceTable`, `AddWorkspaceDialog`, `MyOrganization`, `Workspaces`/`Members` tabs. | 4 | 3b-6 |
| 3c-2 | Workspace tabs: `ProjectTable`, `Annotators`, `ManagersTable`. | 3 | 3c-1 |
| 3c-3 | Workspace settings: `WorkspaceSettingTabs`, `BasicWorkspaceSettings`, `WorkspaceSetting`, `OrganizationSettings`. | 2 | 3c-1 |
| 3c-4 | Reports: `WorkspaceReports`, `OrganizationReports`, `prefered_workspace`. | 5 | 3a-9, 3c-1 |
| 3c-5 | Admin dashboard: `DashBoard`, `TaskDetails`, `AnnotationDetails` (JSON tree theme), `QueuedTasksDetails`. | 3 | 3a-6 |
| 3c-6 | Admin users: `UserDetail`, `UserInfo`, `Admin/EditProfile` dialog. | 3 | 3c-5 |

### Stage 3d: datasets, analytics, glossary, transliteration page (8 tasks)
| ID | Task | Cx | Needs |
|---|---|---|---|
| 3d-1 | Dataset list: `DatasetList`, `DatasetCardList`, `DatasetCard` (both), `DatasetFilterList`, `DatasetSearchPopup`. | 3 | 3a-6 |
| 3d-2 | Dataset details: `DatasetDetails`, `DataitemsTable`, `DatasetProjectsTable`, `DatasetLogs`, `DatasetDescription`. | 4 | 3b-6, 3a-9 |
| 3d-3 | Dataset settings and `DatasetReports`: `DatasetSettingTabs`, `BasicDatasetSettings`, `DatasetSettings` (drag-drop upload), `DownloadDataSetButton`, `DeleteDataItems`, `DeduplicateDataItems`. | 5 | 3d-2, 3a-5 |
| 3d-4 | `CreateNewDatasetInstance` plus automate family (`AutomateDatasets`, `Inter`/`Intra`, `DraftDataPopulation`, `PopulateAiModel`); first decide whether to hide the AI4Bharat model options. | 4 | 3a-7 |
| 3d-5 | `CreateDatasetAndProject`: decide first (remove, hide behind a flag, or restyle); backend endpoints are absent. | 2 (if removed) to 4 | owner decision |
| 3d-6 | Analytics A: `ProgressList`, `TaskAnalytics`, `MetaAnalytics` and the 8 recharts charts, `ResponsiveChartContainer`, chart palette in tokens. | 5 | 3a-9 |
| 3d-7 | Analytics B: `ProgressAnalytics`, `PerformanceAnalytics` (org) and the workspace duplicates (`Progress/Workspace/*`), de-duplicate, `html2canvas` export. | 5 | 3d-6, 3c-1 |
| 3d-8 | Glossary components and the `/transliteration/` page. | 3 | 3a-5 |

Totals: 3a 9, 3b 10, 3c 6, 3d 8 = 33 tasks. Critical path: 3a-1 -> 3a-2 -> 3a-5/3a-6 -> everything else. 3b-6 gates 3c-1 and 3d-2; 3a-9 gates all report and analytics tasks.

---

## 6. Seed data required
Goal: every in-scope screen renders with realistic rows for manual preview, mocked e2e and real-backend runs.

### 6.1 Backend entities (models seen in `backend-repo/backend`)
| Entity | Model (file) | Notes |
|---|---|---|
| Organization | `organizations.Organization` (`title`, `email_domain_name`, `is_active`, `created_by` **OneToOne**, so one org per creating user) | Needed before any dashboard works (backend FORK_NOTES: "A user needs an organization (and Organization Owner role) before the dashboard and profile work") |
| Users | `users.User` roles 1-6 (`ROLE_CHOICES`), `organization` FK, `languages`, `participation_type`, `enable_mail`, `profile_photo` | one per role at least, plus: a frozen user, an inactive user, an unverified-email user, a user with no languages, a user with a profile photo and one without, a user with scheduled mails |
| Invites | `organizations.Invite` (`invite_code`) | pending and accepted |
| Workspaces | `workspaces.Workspace` (`workspace_name`, `organization`, `members`, `managers`, `frozen_users`, `is_archived`, `public_analytics`) | at least: 2 active, 1 archived, one with `public_analytics=True` (needed by `/analytics` public endpoints), one empty |
| Dataset instances | `dataset.DatasetInstance` (`instance_name`, `instance_description`, `dataset_type`, `parent_instance_id`, `organisation_id`, `users`, `public_to_managers`) | types from `DATASET_TYPE_CHOICES`: SentenceText, TranslationPair, QuestionAnswer, Summarization, TextAudit, OCRDocument, BlockText, Conversation, SpeechConversation. Cover at least SentenceText, TranslationPair (en to Kokborok), QuestionAnswer, TextAudit, plus one derived (parent) instance, one empty, one with 1000+ items (paging 10/25/50/100 and the `rowsPerPageOptions` up to 1000 in `DataitemsTable`) |
| Data items | `SentenceText`, `TranslationPair`, `QuestionAnswer`, `Summarization`, `TextAudit` (`dataset/models.py`) | include Kokborok in Bengali script, Latin, mixed-script rows and a very long row, plus a duplicate pair for the dedupe screen |
| Projects | `projects.Project` (`project_type` from `project_registry.yaml`, `project_mode` Annotation/Collection, `project_stage` 1/2/3, `is_published`, `is_archived`, `sampling_mode` Random/Batch/Full, `required_annotators_per_task`, `src_language`, `tgt_language`, `workspace_id`, `dataset_id`) | types worth seeding: MonolingualCollection (Collection mode), MonolingualTranslation, TranslationEditing, QuestionAnswerEditing, SummarizationEditing, TextAuditing, ContextualTranslationEditing; one Audio type (e.g. AudioTranscription) and one OCR type for the type-dependent links; states: draft, published, archived, stage 1 / 2 / 3, bookmarked and not, one with frozen users, one with zero unassigned tasks |
| Project members | many-to-many annotators, `annotation_reviewers`, `review_supercheckers` on the project | users as annotator only, reviewer only, both, superchecker |
| Tasks | `tasks.Task` (`task_status` incomplete/annotated/reviewed/exported/freezed/super_checked, `annotation_users`, `review_user`, `super_check_user`) | **created by a Celery task** at project creation (`projects/tasks.py:360-384`, `create_tasks_from_dataitems`), so a worker and Redis must be running |
| Annotations | `tasks.Annotation` (`annotation_status` unlabeled/labeled/skipped/draft/unreviewed/accepted/to_be_revised/accepted_with_minor_changes/..., `completed_by`, `result`) | needed for: Task table status filters (unlabeled, draft, skipped, labeled), review filters, Reports, Analytics, Recent Tasks, Admin AnnotationDetails |
| Notifications | `notifications.Notification` (`seen_json`, `on_click`, `notification_type`, `title` as "id-text") | read, unread, empty |
| Bookmarks | `projects.ProjectBookmark` (fork addition, migration `projects/0056`) | for profile and project list |
| Scheduled mails | `users.CustomPeriodicTask` | for `ScheduleMails` |
| Reports inputs | annotations dated over 3 or more months and several languages | so the date-range, periodical and cumulative charts, `performance_analytics_data` and `quality_reports` are non-empty; two or more project types |
| Async task results | rows returned by `get_async_task_results` (celery results) | Project logs and Dataset logs tabs; `get_celery_tasks` for Admin Queued Tasks |

### 6.2 States to seed or mock per screen
Empty org (no workspaces, projects, datasets); a user with no tasks; a project with zero unassigned tasks (disables "Pull"); a project stage 3 (Super Check tab visible); an archived project and archived workspace; a pending invite list; 401 response; 500 response; 403 on a restricted endpoint (profile of another user as annotator -> "Not Authorised"); slow response (spinner); a project with 3 or more dataset-defined columns, one with a very long cell; a notification list of 0, 1, 50.

### 6.3 API calls the frontend makes to create them (usable by a seed script)
Base `${BASE_URL}`, header `Authorization: JWT <access>` after `POST /users/auth/jwt/create` `{email,password}`.
| Create | Call | Body (from the frontend API classes) |
|---|---|---|
| Invite users to org | `POST /users/invite/generate/` | `{organization_id, emails[], role}` (`InviteUsersToOrgAPI.js`) |
| Accept invite and set profile | `PATCH /users/invite/<code>/accept/` | sign-up fields (`SignUp.js`) |
| Update profile | `POST /users/account/update/` | `username, first_name, last_name, languages, phone, availability_status, participation_type` |
| Workspace | `POST /workspaces/` | `{organization, workspace_name, is_archived, public_analytics}` |
| Workspace members / manager | `POST /workspaces/<id>/addmembers/` `{user_id:[...]}`; `POST /workspaces/<id>/assign_manager/` `{ids:[...]}` | |
| Dataset instance | `POST /data/instances/` | `{instance_name, parent_instance_id, instance_description, dataset_type, organisation_id, users}` |
| Dataset rows | `POST /data/instances/<id>/upload/` multipart `dataset` (file), `filetype` (csv), `deduplicate` | accepted types via `GET /data/instances/accepted_filetypes/`; the repo ships `backend-repo/scripts/hf_to_shoonya.py` and `create_language_projects.py` |
| Project | `POST /projects/` | `{title, description, created_by, users, workspace_id, organization_id, project_type, project_mode, dataset_id:[...], sampling_mode, sampling_parameters_json, filter_string, variable_parameters, required_annotators_per_task, project_stage, label_config:"string", src_language, tgt_language, automatic_annotation_creation_mode?, acoustic_enabled_stage}` (`AnnotationProject.jsx:671-696`) |
| Project members | `POST /projects/<id>/add_project_annotators/` `{ids}`, `.../add_project_reviewers/`, `.../add_project_supercheckers/` | |
| Publish | `POST /projects/<id>/project_publish/` | fails with 403 if annotators < `required_annotators_per_task` |
| Pull tasks | `POST /projects/<id>/assign_new_tasks/` `{num_tasks}`; `assign_new_review_tasks/`; `assign_new_supercheck_tasks/` | |
| Next task | `POST /projects/<id>/next/` | |
| Annotation | `POST /annotation/` | body is the whole annotation object (`PostAnnotation`) |
| Bookmark | `POST /projects/<id>/bookmark/` | |
| Notification | created server side (no frontend create call) | Django shell |
| Scheduled mail | `POST /users/<id>/schedule_mail/` | |
| Org / user directly | Django shell: `Organization.objects.create(...)`, `User.objects.create_user(...)` with `role` and `organization`, because there is no signup route for the first owner | |

For mocked e2e, the fixtures must match these response shapes: `GET /projects/projects_list/optimized/` returns an array of projects (fields used by the table: `id, title, project_type, project_stage, tgt_language, project_mode, workspace_id, is_bookmarked`); `GET /projects/<id>` is an object with `annotators[], annotation_reviewers[], review_supercheckers[], frozen_users[], unassigned_task_count, labeled_task_count, reviewed_task_count, tasks_pull_count_per_batch, max_pending_tasks_per_user, project_stage, is_published, is_archived, project_mode, project_type`; `GET /task/?project_id=...` returns `{results|[...], total_count}` with `data{}`, `annotation_status`, `id`; `GET /users/account/me/fetch/` returns `{id, role, organization:{id,title,created_by}, username, ...}`. The current `mockApi` (`[]` for every other GET) is not enough for any of them. Exact response schemas: not verified.

---

## 7. Test gaps
Existing: `src/**/*.test.*` has 17 files (about 3,240 lines): theme tokens/fonts, Landing, Login/auth pages, `XlitInput`, `xlit*`, `privacyGuard`, `sessionExpiry`, OCR RTL, plus `e2e/` 8 specs. Only `transliteration.spec`, `privacy.spec:35` and `session.spec` touch the app interior. `npm run test:ci` and `e2e` were not run during this survey.

### Stage 3a
Pin before restyling:
- Role matrix: for roles 1-6 the nav links (desktop and mobile separately, today they differ; decide the intended rule and pin it), the user menu items, logout clears storage and returns to `/`.
- Notifications: empty, unread badge count, mark-one and mark-all-read call `PATCH /notifications/changeState`, link target `on_click`.
- RTL toggle writes `localStorage.rtl`, `data-rtl-typing` and fires `rtltypingchange` (reuse `ocrRtlDirection.test.js` expectations).
- Escape closes the transliteration modal; settings menu items.
- Layout: `Backbutton` navigates to `backPressNavigationPath` or `-1`; unknown route renders something (today nothing).
- Snackbar renders message and severity; auto-hide.
- ProfilePage: own profile shows toggle, schedule mails and bookmarks; another user's page as annotator hides them; photo upload posts multipart (mock) and refetches; ChangePassword mismatch message and PATCH body; ProgressPage "Not Authorised" branch.
- Axe baseline for each route logged in as roles 1 and 6.
Hard to test: `window.open`, the DateRangePicker interaction (`react-date-range`), real `html2canvas` output, `useMediaQuery` breakpoint swap (needs Playwright viewport), layout offsets computed from `innerHeight`, notifications fetch loop timing.

### Stage 3b
- `/projects`: filters persisted in `localStorage.projectSelectedFilters`, request querystring from filters, global search filtering, bookmarked-first order, list vs card toggle.
- Project details tab set for: annotator only, reviewer only, annotator+reviewer, superchecker, WSM/Owner/Admin at stages 1, 2, 3 (labels and order), tab persists via redux.
- TaskTable: columns derived from `data` keys, status filter changes the querystring, pagination and rows-per-page requests, "Annotate/Edit/View/Review" link per project type (Acoustic, OCR, default), Pull Size options, pull disabled messages (4 cases), deallocate dialog re-auth success and failure, find-and-replace body, `localStorage` keys written on "Start labelling" (`searchFilters`, `labelAll`, `Stage`, `labellingMode`).
- Members: add/remove visible only to WSM/Owner/Admin; CSV invite parsing (`FileReader`), re-auth.
- Settings: publish, archive, pull data, export; each re-auth dialog; disabled states for WSM.
- AnnotationProject: create button disabled until required fields, POST body, redirect.
Hard to test: Label Studio navigation after "Start labelling", server-paged tables with realistic data without a backend (needs fixtures), Celery-created tasks on a real backend, password re-auth with real credentials.

### Stage 3c
- DetailsViewPage as workspace vs organisation: tab labels, add-member vs invite flows by role (WSM uses `InviteManagerSuggestions`, others `InviteUsersToOrgAPI`), settings icon visibility (today always).
- Workspace archive (re-auth) and settings save (`PUT`).
- Reports: send-email call bodies, date range -> request, payment radio.
- Admin: tab list, task lookup (404, 200, error), user table, role edit PATCH and the demotion `alert`.
Hard: `react-json-tree` DOM, date-range, real email sending.

### Stage 3d
- Datasets: list filters and `localStorage.datasetSelectedFilters`; Admin-only buttons disabled for other roles; upload posts `FormData{dataset,filetype,deduplicate}`; download triggers a link; delete and dedupe re-auth; item table paging (rows per page up to 1000); create instance form errors.
- Analytics: tab switch, request bodies (`public/1/...` hard-coded id), chart renders with seeded data (assert canvas/SVG exists, not pixels), PNG/PDF export click calls `html2canvas`.
- Glossary: only reachable inside LSF screens (phase 4-5); pin that Add/Suggest remain blocked (`privacyGuard`).
- Transliteration page: keep `transliteration.spec.js` and `XlitInput.test.jsx` as-is (already good).
Hard: chart pixels (use data assertions), recharts sizing under jsdom (use Playwright), drag-drop upload in jsdom, polling timers in `CreateDatasetAndProject`.

---

## 8. Surprises
1. No route is role-gated; nav and in-screen conditions are the only gates. Several are inverted or inconsistent: the settings gear in `DetailsViewPage` and `DatasetDetails` always shows (`A!==x || B!==x || C!==x`), desktop and mobile navs differ, WSM has no Datasets link on desktop, Owner has no Admin link on mobile.
2. `CreateDatasetAndProject` (`datasets/create-dataset-and-project`) calls `validate_pipeline_csv`, `pipeline_dataset_language`, `pipeline_dataset_stats`; none exist in this backend. It is a Josh Talks / Bodhan / ShaktiCloud pipeline whose copy says "organisation fixed to AI4Bharat". The nav button is Admin-only, but the page is dead on this fork.
3. `Automate Datasets` lists AI4Bharat IndicTrans, IndicTrans V2 and Dhruva ASR (`InterAutomateDataset.jsx:286,295`, `PopulateAiModel.jsx:268`); backend FORK_NOTES says no MT or ASR supports Kokborok. Whether the backend `functions/` calls succeed here is not verified.
4. Hard-coded AI4Bharat: Help menu to `github.com/AI4Bharat/Shoonya/wiki/Shoonya-FAQ` (`Header.jsx:737,752`), glossary host (`redux/actions/api/Glossary/*`), xlit host (owner decision), `Landing.jsx:492` "Built on Shoonya by AI4Bharat", `localisation.js:2`, `public/ai4bharat*.png`, `languages.js` `"Author":"AI4Bharat"`, comments in `config.js`.
5. Analytics `TaskAnalytics` and `MetaAnalytics` hit `/organizations/public/1/...` with **org id 1 hard-coded** (`redux/actions/api/Progress/TaskAnalytics.js`), and need workspaces with `public_analytics=True` (backend `organizations/views.py:2777`). On a fresh install with org id != 1 the Analytics tabs for those two will be empty or wrong.
6. `ProgressPage.jsx` exports a component named `ProfilePage`; `/edit-profile` has no inbound link and duplicates `ProfileDetails`; the List/Card radios are inverted in `ProjectList` and `DatasetList` (List renders `ProjectCardList`, which is a table).
7. Header/Layout bugs worth fixing during the shell task: scroll listener added on every Layout render, Escape keydown re-registered every render, `Menu key={setting}` with object keys, `moreHorizon`/notification `Popover`s that can never open, `onClose={() => handleTransliterationModelClose}` returns the function instead of calling it (`Header.jsx:1229,1238`), and `common/Modal.jsx:6,41` only reads a `handleClose` prop, so the backdrop click never closes the modal (Escape closes it, via the window listener in `Header.jsx:189-199`).
8. `theme.js` dead and duplicate keys (section 1.2): intended table sizing and hidden filter chips are silently not applied today.
9. Re-auth uses the Login API plus `window.alert`; in `MembersTable` and `Deallocation...` there is also an "Incorrect pin entered" branch whose pin source I did not trace (not verified).
10. Layout and header geometry use `window.innerHeight/innerWidth` at module load (Section 1.1).
11. `Snackbar` builds a fresh theme per render; `Spinner`'s overlay (`progressDiv` in `Dataset.js`) blocks the page but is not focus-trapped.
12. `TaskTable.jsx` options object defines `textLabels` twice (`:1043` and `:1065`), the second wins (pagination `rowsPerPage` label "currentRowPerPage" from the first is lost). `ProjectDetails` "Reports"/"Analytics" tabs carry a dead `onClick` that sets `anchorEl` for a menu that is not rendered.
13. `Progress/Workspace/*` (4 files) are near-duplicates of the org analytics files (330 and 48 diff lines), and `Project/TaskTable` vs `SuperCheckerTasks` is a second near-duplicate of 1000 lines, so any visual change must be made twice or first de-duplicated.
14. The bookmark feature (`/projects/user-projects/`, `/bookmark/`) is a fork addition on the backend (backend FORK_NOTES), not in upstream; it works only with this backend.
15. The backend registry also has types the frontend treats specially by name (`Acoustic*`, `VerbatimTranscriptionCharacterTagging`, `OCRTableEditing`), and this fork's task types (`QuestionAnswerEditing`, `SummarizationEditing`, `TextAuditing`) go through the generic `task/` link: confirm the generic path is right for them (works per backend FORK_NOTES, not re-verified).
16. Accessibility: `<html lang="en">` is fixed; no landmarks or h1; unnamed icon buttons (section 1.10). Existing a11y tests do not cover any in-scope page.
