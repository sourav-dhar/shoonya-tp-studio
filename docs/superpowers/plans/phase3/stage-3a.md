# Stage 3a: shell, profile and account, shared building blocks

Stage 3a builds the pieces every later screen consumes (theme, navigation, guard, error pages, feedback, table skin,
fields, date range) and restyles the shell, profile, account and progress screens. Each card below is one working
session; its session writes its own step-by-step plan (`docs/superpowers/plans/phase3/tasks/<id>.md`) with the
`superpowers:writing-plans` skill before touching code. Stage 3.0 must be merged first (fixtures, preview, visual,
axe and real-backend jobs). Line counts are `wc -l` on `master` at `1d7f6acc`.
Session lengths include about 1.5 hours of fixed overhead (task plan, a CI visual run, preview `--reset`, up to
three review rounds, about 20 minutes of CI). If a task's own plan estimates more than 6 hours, the session splits
the card before coding and records the split in `PHASE3-STATUS.md` and `DECISIONS.md`. Screenshot and axe roles follow
D15 (pending; default roles 5 and 1, and 6 and 1 for the two views only role 6 may open).

**Changes to the inventory's breakdown (section 5), with reasons:**
- 3a-1 is re-scoped: the harness it described (role fixtures, route sweep, screenshot and axe baselines) is built by
  stage 3.0. 3a-1 now builds the Jest characterization kit and pins the shell's behaviour before the theme changes it.
- 3a-2 is split into 3a-2a (MUI 4 removal, nearly no visual change) and 3a-2b (theme values, a global visual change),
  so each PR's screenshot diff can be reviewed on its own.
- 3a-3 is split into 3a-3 (navigation table, route guard, 404, error boundary: behaviour, D3, D4, D7) and 3a-3b
  (desktop shell restyle), per P2 (restyle is not refactor).

**Order:** 3a-1, 3a-2a, 3a-2b, 3a-3, then 3a-3b, 3a-5 and 3a-7 in any order, then 3a-4 (after 3a-3b), 3a-6 (after
3a-5), 3a-8 (after 3a-3b, 3a-5, 3a-6 and 3a-7), 3a-9 (after 3a-3b, 3a-6 and 3a-7).

## Contracts that stages 3b, 3c and 3d rely on

Names, files and props are binding; a card that needs to change one records it in `DECISIONS.md` and updates every
user in the same PR.

| Piece | Card | File | Interface |
|---|---|---|---|
| Test render | 3a-1 | `src/test-utils/renderWithProviders.js` | `renderWithProviders(ui, { route = "/", path, role, user, preloadedState } = {}) -> RenderResult & { store }`. A fresh store per call (`makeStore(preloadedState)` exported from `src/redux/store/store.js`, default export unchanged). `role` (1-6) puts `userForRole(role)` into `fetchLoggedInUserData.data`; `path` (for example `"/projects/:id"`) wraps `ui` in a matching `<Route>` so `useParams` works. |
| Users | 3a-1 | `src/test-utils/users.js` | `userForRole(role) -> object`: the recorded `me` body of that role (copied from `e2e/fixtures/real/role-<n>.json`; a test keeps them equal). |
| HTTP mock | 3a-1 | `src/test-utils/http.js` | `mockHttp(routes, { unmatched = "throw" } = {}) -> { calls, restore }`. `routes` keys use the e2e `requestKey` format; values `{ status = 200, body }` or `(req) => ({ status, body })`. Covers `global.fetch` and `axios.get/post/put/patch/delete` (the API transport's calls). `calls`: `{ via, method, key, url, body }`. |
| Viewport | 3a-1 | `src/test-utils/viewport.js` | `setViewportWidth(px)`: installs a `window.matchMedia` that evaluates `min-width`/`max-width` queries, so MUI `useMediaQuery` follows it; `resetViewport()`. |
| Navigation table | 3a-3 | `src/ui/navigation/navigation.js` | `NAV_LINKS: Array<{ id, label, roles: number[], to: (user) => string \| null }>` and `navLinksFor(user) -> Array<{ id, label, to }>` (`[]` while `user.role` is unknown; a link whose `to` returns `null` is left out). Desktop `Header` and `MobileNavbar` render only this. |
| Route guard (D3) | 3a-3 | `src/ui/navigation/routeAccess.js`, `RoleRoute.jsx` | `ROUTE_ACCESS: Array<{ pattern, roles }>` (react-router patterns), `rolesFor(pathname) -> number[] \| null` (`null` = any signed-in role), `<RoleRoute roles={[...]}>{page}</RoleRoute>` placed **inside** `Layout` (Header loads `me`): unknown role → `<PageLoader label="Checking access" />`; role not allowed → `<NotAvailablePage />`; else children. |
| Error pages | 3a-3 | `src/ui/pages/container/Errors/` | `NotFoundPage` (h1 "Page not found", link "Go to your projects" when signed in, "Go to the start page" otherwise), `NotAvailablePage` (h1 "Not available for your role", text, link to `/projects`), `AppErrorBoundary({ children, resetKey })` (class; fallback h1 "Something went wrong", buttons "Reload" and link "Go to your projects"; resets when `resetKey` changes; logs with `console.error`). Routes: `<Route path="*">` signed in (inside `Layout`) and signed out. |
| Page header | 3a-3b | `src/ui/pages/component/common/PageHeader.jsx` | `PageHeader({ title, subtitle, actions, back })` renders the page's single `h1`, an optional subtitle, right-aligned `actions` (stacked at 360 px) and an optional back link `{ to, label }`. Shell provides `<main id="main">`, a skip link "Skip to main content" and `<nav aria-label="Main">`. |
| Notifications | 3a-4 | `src/hooks/useNotifications.js`, `src/ui/pages/component/common/NotificationsPanel.jsx`, `NotificationsButton.jsx` | `useNotifications() -> { items, unreadCount, loading, error, filter, setFilter, markRead(ids), markAllRead(), refresh() }` (same requests as today: `GET /notifications/...`, `PATCH /notifications/changeState`); `NotificationsPanel({ open, onClose, anchorEl, variant: "popover" \| "drawer" })`; `NotificationsButton({ unreadCount, onClick })` with `aria-label` "Notifications, <n> unread". |
| Snackbar | 3a-5 | `src/ui/pages/component/common/Snackbar.jsx` | Props unchanged: `{ open, handleClose, anchorOrigin, variant, message, hide }` (51 users); no own theme; default auto-hide stays 10,000 ms. |
| Loaders | 3a-5 | `Spinner.jsx` (unchanged call `<Spinner />`), new `PageLoader.jsx` | `Spinner` gets `role="progressbar"` and `aria-label="Loading"`; `PageLoader({ label = "Loading" })` replaces `Layout`'s "Loading...." text fallback. |
| Dialogs (D9) | 3a-5 | `AppDialog.jsx`, `ReauthDialog.jsx`, `src/hooks/useReauth.js` | `AppDialog({ open, onClose, title, children, actions, maxWidth = "sm" })` (labelled by its title, close button "Close", full screen below 600 px). `useReauth() -> { verify(password) -> Promise<boolean> }` posts `{ email: localStorage.email_id, password }` to `/users/auth/jwt/create` exactly as today. `ReauthDialog({ open, title, description, confirmLabel, onConfirm, onClose })`: password field labelled "Password", wrong password shows "Incorrect password. Try again." inline and keeps the dialog open (replaces `window.alert`), success awaits `onConfirm()` then closes, focus returns to the opener. |
| Modal, TabPanel, Button | 3a-5 | `Modal.jsx`, `TabPanel.jsx`, `Button.jsx` | `Modal` props unchanged, backdrop click calls `handleClose`; `TabPanel({ children, value, index, idPrefix = "tab" })` renders a `div` (no `<p>` wrapper); `CustomButton` props unchanged. Local `TabPanel` copies (13) are replaced by the card that owns each screen. |
| Table skin | 3a-6 | `src/ui/theme/tableTheme.js`, `src/ui/pages/component/common/DataTable/` | `tableTheme` (same export, 32 providers); `baseTableOptions({ serverSide, count, page, rowsPerPage, onChangePage, onChangeRowsPerPage, noMatch })`; `TableFooterPager({ count, page, rowsPerPage, rowsPerPageOptions = [10, 25, 50, 100], onChangePage, onChangeRowsPerPage })`; `TableHeaderSearchButton({ column, active, onClick })` with `aria-label` "Search <column>" and `aria-pressed` (replaces the `getElementById(... + "_btn").style.color` pattern); `EmptyState({ title, description, action })`. |
| Chips | 3a-6 | `src/ui/pages/component/common/Chips.jsx` | `RoleChip({ role })`, `StageChip({ stage })`; `UserMappedByRole(roleId)` and `UserMappedByProjectStage(stage)` keep returning `{ id, name, element }`, with `element` now the chip. Colours from `tokens.chip` (every pair in `tokens.pairs`). |
| Fields | 3a-7 | `OutlinedTextField.jsx`, `MenuItems.jsx`, `Form/FormSection.jsx`, `Form/FormActions.jsx` | `OutlinedTextField` pass-through unchanged; `MenuItems({ menuOptions, value, handleChange, label })` (new optional `label` gives the select an accessible name); `FormSection({ title, description, children })`; `FormActions({ children })`. |
| Date range | 3a-9 | `src/ui/pages/component/common/DateRangeField.jsx` | `DateRangeField({ value: { startDate, endDate }, onChange, minDate, maxDate, staticRanges, label = "Date range" })`: a button showing the range, opening `react-date-range` in a popover; Escape closes; the library CSS is imported once here and every override is scoped under `.atlas-date-range`. Each screen adopts it in its own card. |
| Chart palette | 3b-7 | `tokens.chart`, `src/ui/theme/chartPalette.js` | `chartPalette(n) -> string[]` (Chart.js and recharts both take colours as data). Defined in 3b-7, the first chart task; 3d-6 and 3d-7 consume it. |

---

## 3a-1: Jest characterization kit and the shell pinned

| | |
|---|---|
| Goal | Give every later card a fast Jest kit (fresh store, role users, HTTP mock, viewport) and pin today's shell behaviour per role before anything changes it. No visible change. |
| Depends on | Stage 3.0 merged |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3a-1-test-kit` |
| Decisions | none |

**Files in scope.** Create `src/test-utils/{users,http,viewport}.js` and their tests; modify `src/test-utils/renderWithProviders.js` (20), `src/redux/store/store.js` (37, add `makeStore`, keep the default export). Tests for `ui/pages/component/common/Header.jsx` (1248), `MobileNavbar.jsx` (494), `ui/Layout.js` (124), `BackButton.jsx` (14).

**Out of scope.** Any change to component code; Label Studio screens.

**Characterization tests first** (all must pass on unchanged code):

| File | Test | Asserts |
|---|---|---|
| `src/test-utils/renderWithProviders.test.js` | `each render gets a fresh store` | a dispatch in one render is not visible in the next |
| | `role seeds the logged-in user` | `store.getState().fetchLoggedInUserData.data.role === 4` for `{ role: 4 }` |
| `src/test-utils/users.test.js` | `the six users equal the recorded me bodies` | deep-equal to `GET /users/account/me/fetch/` in each `role-<n>.json` |
| `src/test-utils/http.test.js` | `fetch and axios calls are answered and recorded` | one table answers both; `calls[0].key` is the `requestKey` |
| `.../common/Header.test.jsx` (desktop) | `desktop links per role (today)` (`test.each` 1-6) | link names: 1, 2, 3 `["Projects","Analytics"]`; 4 `["Workspaces","Projects","Analytics"]`; 5, 6 `["Organization","Projects","Datasets","Analytics","Admin"]` |
| | `the user menu lists profile, progress, password and logout` | menu item names, and `My Profile` href `/profile/<id>` |
| | `logout clears storage and returns to the start page` | after "Logout": `localStorage.length === 0`, location `/` |
| | `the RTL setting writes storage, the data attribute and the event` | `localStorage.rtl === "true"`, `document.documentElement.dataset.rtlTyping === "true"`, one `rtltypingchange` event (same expectations as `ocrRtlDirection.test.js`) |
| | `Escape closes the transliteration modal` | open it from the settings menu, press Escape: the modal is gone (Header's window listener; `Modal` itself ignores Escape today) |
| | `help opens the AI4Bharat FAQ in a new window` | `window.open` called with `https://github.com/AI4Bharat/Shoonya/wiki/Shoonya-FAQ` |
| | `the unread count is shown` / `marking one read patches changeState` | the badge number for a fixture list; the `PATCH /notifications/changeState` body as the current code builds it (read `Header.jsx:117-171` and assert that exact body) |
| `.../common/MobileNavbar.test.jsx` | `mobile links per role (today)` (`setViewportWidth(390)`) | sets: Organization for 5, 6; Workspaces for 4; Datasets for 4, 5, 6; Admin for 6; Projects and Analytics for all |
| `src/ui/Layout.test.jsx` | `back goes to backPressNavigationPath` / `back without a path goes back one step` | location after click |
| | `an unknown route renders an empty page (today)` | the router renders no main content for `/no-such-page` (3a-3 changes this on purpose) |

**Restyle work.** None.

**`fix:` items.** None (bugs seen here are fixed by their owning cards).

**Acceptance.** `npm run test:ci` count up by the tests above, all green; no file under `src/ui`, `src/redux` (except `store.js`'s added export) or `src/utils` changes behaviour; visual and axe jobs unchanged (no baseline touched); `docs/handoff/test-baseline.json` bumped.

**Risks and traps.** The store is a singleton today; `makeStore` must build the same reducer and middleware so tests see real behaviour. `store.js` uses `persistCombineReducers` but no `persistStore` or `PersistGate` runs anywhere in `src`, so nothing is written to or rehydrated from `localStorage` (review M9); still clear `localStorage` in `beforeEach` because screens write their own keys. `window.open` and `useMediaQuery` (trap list) are mocked, not exercised.

**Preview checklist.** Nothing visible changes: `scripts/preview.sh up`, log in as `annotator` and `admin`, the header looks as before.

**Rollback.** Revert the PR; tests only.

---

## 3a-2a: Remove MUI 4 (legacy provider, theme and imports)

| | |
|---|---|
| Goal | Drop `@material-ui/*` from every in-scope file and remove `LegacyThemeProvider` and `legacyTheme.js`, so one theme system remains. |
| Depends on | 3a-1 |
| Complexity, session | 2; 3.5 to 4.5 hours |
| Branch | `phase3/3a-2a-remove-mui4` |
| Decisions | none |

**Files in scope.** `src/index.js` (provider), `src/ui/theme/legacyTheme.js` (37, delete), `src/ui/theme/tokens.test.js` (114, the legacy lines), and the 10 files with real MUI 4 imports (inventory 1.4): `component/common/MobileNavbar.jsx` (494), `AddUsersDialog.jsx` (388), `InviteUsersDialog.jsx` (214), `DetailsViewPage.jsx` (702), `container/UserManagement/ChangePassword.jsx` (301), `container/Dataset/DatasetSettings.jsx` (334), `Progress/MetaAnalytics/MetaAnalytics.jsx` (310), `Progress/Workspace/MetaAnalytics.jsx` (315), `Progress/TaskAnalytics/TaskAnalytics.jsx` (342), `Progress/Workspace/TaskAnalytics.jsx` (357).

**Out of scope.** `CL-Transcription/TranscriptionRightPanel.jsx` (phase 4-5) keeps its MUI 4 icons, so the `@material-ui/*` packages stay in `package.json`. Any restyle.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `container/UserManagement/ChangePassword.test.jsx` | `mismatched passwords show the message` | text "New Password and Confirm Password must match", no request |
| | `a matching change patches update_my_password` | one `PATCH` to `/users/account/<id>/update_my_password/` with the exact body the code sends today |
| | `the fields are cleared before the request` | all three inputs empty when the request is made |
| | `each eye button toggles its field` | by position (they have no names yet): input `type` goes `password` to `text` |
| `container/Dataset/DatasetSettings.test.jsx` | `the close icon closes the upload modal` | dialog gone after clicking the close icon |

**Restyle work.** Mechanical: icons to `@mui/icons-material`, `IconButton` to `@mui/material/IconButton`; remove the provider in `index.js`, delete `legacyTheme.js`, remove its lines from `tokens.test.js` (inventory names lines 4, 38, 42, 56).

**`fix:` items.** None here; the unnamed eye buttons are fixed in 3a-8.

**Acceptance.** `grep -rn "@material-ui" src | grep -v CL-Transcription | grep -v ':[[:space:]]*//'` prints nothing (two commented-out imports remain, `Layout.js:10` and `OrganizationReports.jsx:31`: comments outside this card's scope, removed by the cards that own those files). All jobs green. Visual: only `change-password` (roles 5, 1, both widths) and `dataset-settings` (role 5, both widths) may change (the two `IconButton`s now take the MUI 5 theme); any other diff fails. Axe baseline unchanged or smaller.

**Risks and traps.** MUI 4 JSS could have been styling these two `IconButton`s (trap: JSS versus emotion order); check both screens in the preview at 390 px.

**Preview checklist.** As `admin`: Change Password shows three fields with eye buttons that still toggle; Dataset settings (`/datasets/<kok-qa>/datasetsetting`) upload dialog opens and closes with its X.

**Rollback.** Revert the PR (no data or API change).

---

## 3a-2b: Theme foundation (one lever for every screen)

| | |
|---|---|
| Goal | Make `theme.js` and `tableTheme.js` correct and token-driven: no dead or duplicate keys, Operate-surface values from tokens, readable secondary palette. Every screen changes a little, once, here. |
| Depends on | 3a-2a |
| Complexity, session | 4; 5.5 to 7.5 hours |
| Branch | `phase3/3a-2b-theme-foundation` |
| Decisions | the Operate-surface values (recorded in `DECISIONS.md` and `DESIGN.md`) |

**Files in scope.** `src/ui/theme/theme.js` (518), `tableTheme.js` (59), `tokens.js` (100), `tokens.test.js`, `src/index.css` (103), `DESIGN.md` (add an "Operate surfaces" section); new `src/ui/theme/theme.test.js`.

**Out of scope.** Component files (no `sx` edits), the landing and auth pages' look (their screenshots must not change), Label Studio CSS.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `theme.test.js` | `every component override has only styleOverrides, defaultProps or variants` | fails today: the v4-style `MUIDataTable*`, `MuiButton.label`, `MuiTab.wrapper`, `MuiBox.root` blocks (inventory 1.2) |
| | `the secondary palette is readable` | `contrastRatio(palette.secondary.contrastText, palette.secondary.main) >= 4.5` (fails today: white on white) |
| | `no colour literal outside tokens` | every colour string in `theme.js` and `tableTheme.js` is a value of `tokens` |
| visual | the four representative views pinned before the change | `projects`, `workspace-details`, `admin`, `profile-self` baselines are the "before" for review |

**Restyle work.** Fix the duplicate keys (`MUIDataTableFilterList`, `MUIDataTableFilter`, `MUIDataTable`, `MUIDataTableToolbar`, `MUIDataTableBodyCell`) by keeping one `styleOverrides` block each; decide the global `MuiPaper` rule (no forced border or square corners; menus and popovers use a blurred lift shadow per DESIGN "Blurred Lift Rule"); replace the blue and green zebra (`#D6EAF8`, `#E9F7EF`), the table head `#F8F8FA !important`, the orange tab indicator `#FD7F23` (on paper ochre is 1.91:1, so the indicator is forest), the app bar gradient, `body2 #0C0F0F`, `caption #3A3A3A`, the 20 px pill buttons and `IconButton` 5% radius with token values; `palette.secondary` becomes a token pair that passes 4.5:1; `tableTheme`'s `MuiFormControl padding: 24px` goes. New tokens (for example `line`, `surface`, `tableHead`, `rowHover`) get values chosen in this task, are mirrored in `index.css`, and every text pairing is added to `tokens.pairs`.

**`fix:` items.**
- `fix(3a-2b): secondary buttons are readable` (the contrast test above fails first). Inventory 1.2: `palette.secondary` is all white.

**Acceptance.** `theme.test.js` green; `npx eslint src/ui/theme` shows 0 `no-dupe-keys` (the lint baseline shrinks by those entries: run `npm run lint:baseline`); `tokens.test.js` green with the new pairs. Visual: every in-scope baseline may change (`scripts/visual-update.sh --update-all`, the only other use besides 3a-6); the landing and auth specs stay green unchanged; the PR body includes the gallery for `projects`, `workspace-details`, `admin`, `profile-self` at both widths. Axe: no new violations (contrast should improve). `DESIGN.md` documents the Operate rules (surfaces, lines, tables, dialogs, focus, density).

**Risks and traps.** Risk 1 (global overrides restyle 30 tables, every dialog and 47 `CustomButton` users at once). Trap: fixing the dead keys makes intended table min-heights, hidden filter chips and `textTransform: capitalize` start working; decide each on purpose (keep or drop), do not just revive them. `!important` rules in `header.js` still win over the theme until 3a-3b/3a-4.

**Preview checklist.** As `owner`: projects table, a project page, the workspace page, admin, profile: one calm palette, no blue-green stripes, no orange tab line, menus and dialogs with a soft shadow, focus ring visible on every control with Tab.

**Rollback.** Revert the PR; the theme is the single lever, so a revert restores every screen.

---

## 3a-3: Navigation table, route guard, 404 and error boundary (D3, D4, D7)

| | |
|---|---|
| Goal | One role-to-links table for desktop and mobile, a client route guard that mirrors the backend rules, a 404 page and an error boundary. Behaviour changes only; the shell is restyled in 3a-3b. |
| Depends on | 3a-2b |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3a-3-nav-guard-errors` |
| Decisions | D3, D4, D7 (defaults below) |

**Files in scope.** `src/web.route.js` (routes 112-322), `component/common/Header.jsx` (`renderTabs` 347-565, `tabs` 567-663, help menu 733-760, brand 800-819, Escape listener 189-199, modal close 1229-1238), `MobileNavbar.jsx` (494, consumes the table), `ui/Layout.js` (124, boundary placement); new `src/ui/navigation/{navigation.js,routeAccess.js,RoleRoute.jsx}`, `src/ui/pages/container/Errors/{NotFoundPage,NotAvailablePage,AppErrorBoundary}.jsx`, `component/common/PageLoader.jsx` (if 3a-5 has not landed yet, create it here with 3a-5's interface).

**Out of scope.** Header and MobileNavbar visual restyle (3a-3b, 3a-4); notifications.

**Characterization tests first.** The 3a-1 nav tests already pin today's tables; this card changes them on purpose (commit line `Characterization-change: D4 unifies desktop and mobile navigation`). New tests written before the code:

| File | Test | Asserts |
|---|---|---|
| `src/ui/navigation/navigation.test.js` | `links per role (D4)` (`test.each`) | 1, 2, 3: Projects, Analytics; 4: Workspaces, Projects, Datasets, Analytics; 5, 6: Organization, Projects, Datasets, Analytics, Admin (in this order) |
| | `organization link uses the user's organisation` / `no organisation, no link` | `/my-organization/<org id>`; omitted when `organization` is null (today it falls back to id 1) |
| `routeAccess.test.js` | `the access table` (`test.each`) | `/admin` 5, 6; `/workspaces`, `/workspaces/:id`, `/workspaces/:id/workspacesetting` 4, 5, 6; `/my-organization/:orgId` 5, 6; `/datasets`, `/datasets/:datasetId`, `/datasets/:datasetId/datasetsetting`, `/create-Dataset-Instance-Button` 4, 5, 6; `/datasets/automate` 6; `/datasets/create-dataset-and-project` 6 (Admin-only button; D1 removes the page in 3d-5); `/projects/:id/projectsetting` 4, 5, 6; `/create-annotation-project/:id`, `/create-collection-project/:id` 4, 5, 6; everything else `null` |
| | `static paths win over :param paths` | `rolesFor("/datasets/automate")` and `rolesFor("/datasets/create-dataset-and-project")` return `[6]`, not the `/datasets/:datasetId` roles (rank like react-router's `matchRoutes`, not first match; `KNOWN-ISSUES.md` K-23) |
| `RoleRoute.test.jsx` | `allowed role sees the page` / `other roles see Not available` / `unknown role shows the loader` | |
| `Header.test.jsx`, `MobileNavbar.test.jsx` | updated role tests | both render `navLinksFor(user)` |
| `e2e/route-guard.spec.js` (mocked) | `role 1 on /admin sees "Not available for your role"`; `role 6 on /admin sees the dashboard tabs`; `an unknown path shows "Page not found" signed in and signed out` | |
| `e2e-real/route-guard.spec.js` | `annotator cannot open /admin on the real backend` | the page shows "Not available for your role" |
| `AppErrorBoundary.test.jsx` | `a throwing page shows Something went wrong and the shell stays` | fallback text; header link still present; "Reload" calls `window.location.reload` |

**Restyle work.** Only what the new pages need (tokens, `PageHeader` once 3a-3b exists; until then plain MUI typography with theme values).

**`fix:` items (failing test first, each its own commit).**
- `fix(3a-3): the brand is a real link` (`Header.jsx:800-819`): `getByRole("link", { name: /Shoonya/ })` has `href` `#/projects` (fails today: `<a onClick>` without href).
- `fix(3a-3): closing the transliteration modal calls the handler` (`Header.jsx:1229,1238` returns the function instead of calling it): the close control closes the modal.
- `fix(3a-3): menu items have string keys` (`Menu key={setting}` gives `[object Object]`): no "same key" warning in `console.error` when the settings menu opens.

**Owner decisions.** D3 default: add the guard as tabled (the backend stays the real gate). D4 default: the table above. D7 default: keep the Help link, label it "Shoonya (AI4Bharat) FAQ". The access rows for `/my-organization/:orgId` (WSM excluded) and `/create-Dataset-Instance-Button` (WSM included) are the planner's reading of the nav and buttons; confirm with a real-backend request as `manager` before locking (if the backend allows WSM to read the organisation, ask the owner).

**Acceptance.** Mocked, real and Jest tests above green; axe clean on the new pages; `not-found` view added to `e2e/routes.js` with baselines; visual: role 1 baselines of guarded routes (`admin`, `workspaces`, `workspace-details`, `workspace-settings`, `my-organization`, `datasets`, `dataset-details`, `dataset-settings`, `create-dataset-instance`, `datasets-automate`, `create-dataset-and-project`, `project-settings`, `create-annotation-project`, `create-collection-project`) change to the Not-available page; role 5 baselines change only by the Help label if visible.

**Risks and traps.** `fetchLoggedInUserData.data` starts as `[]`: the guard must wait, not deny (pinned by the loader test). Nothing is rehydrated from `localStorage` (no `persistStore`), so after a reload the role is unknown until `me` returns: the loader covers it. The Escape `keydown` listener (`Header.jsx:194-199`) is removed and re-added on every render: churn, not a leak (review M14); leave it. Trap: Header owns role gating, the RTL event and logout in one file; touch only what the card lists.

**Preview checklist.** Log in as `annotator`: header shows Projects and Analytics; type `/#/admin` → "Not available for your role" with a link back; `/#/nothing` → "Page not found". As `manager`: Workspaces, Projects, Datasets, Analytics. As `owner` at 390 px (devtools): the menu now includes Admin. Help menu says "Shoonya (AI4Bharat) FAQ".

**Rollback.** Revert the PR; no data change. The guard is client-side only.

---

## 3a-3b: Desktop shell restyle (Layout, Header bar, menus, back button)

| | |
|---|---|
| Goal | The desktop shell in Atlas: app bar, menus, back button, landmarks, skip link, `PageHeader`; fix the layout geometry and the scroll-listener leak. |
| Depends on | 3a-3 |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3a-3b-desktop-shell` |
| Decisions | none |

**Files in scope.** `ui/Layout.js` (124), `ui/styles/LayoutStyles.js` (110), `component/common/Header.jsx` (1248: app bar, user, settings and help menus), `ui/styles/header.js` (236: desktop rules), `component/common/BackButton.jsx` (14); new `component/common/PageHeader.jsx`.

**Out of scope.** `MobileNavbar` and notifications (3a-4); `Audioroot`/`Audiocontainer` branches of `Layout` used by audio and OCR pages (phase 4-5: their screenshots must not change; check one audio route manually).

**Characterization tests first.** 3a-1's shell tests stay green unchanged. Add:

| File | Test | Asserts |
|---|---|---|
| `src/ui/Layout.test.jsx` | `the page is inside main and a skip link targets it` | `getByRole("main")` has `id="main"`; the first focusable element is "Skip to main content" with `href="#main"` |
| `e2e/shell.spec.js` (mocked) | `content starts below the app bar at 1440 and after resizing to 390` | the page's first heading top >= app bar bottom, before and after `setViewportSize` (fails today: geometry from `innerHeight` at module load) |
| | `the shell is keyboard operable` | Tab order: skip link, brand, nav links, menus; Enter opens each menu, Escape closes it and returns focus |

**Restyle work.** Consumes the 3a-2b theme and tokens; removes `Rowdies` and `sans-serif` literals and the `#2A61AD`/`#2e5cb8`/`#1a3a7a`/`#303F9A` and `!important` avatar rules from `header.js` desktop parts; `BackButton` loses the forced `color: white`; app bar per DESIGN Operate rules; `PageHeader` used by the error pages from 3a-3.

**`fix:` items.**
- `fix(3a-3b): Layout adds no scroll listener per render` (`Layout.js:79-83`): spy `window.addEventListener`; three rerenders add 0 `scroll` listeners (the unused `show` state goes).
- `fix(3a-3b): layout offsets follow the viewport` (`LayoutStyles.js:20-30`, `header.js:4-10`): the e2e resize test above.

**Acceptance.** New view `shell-user-menu` (`/projects`, steps: open the user menu; roles 5 and 1) axe clean and baselined. Axe: shell-related entries (`link-name`, `button-name`, `region`, `landmark-*` in the header) removed from `e2e/a11y-baseline.json` for every route; 360 px: the header fits on every route (layout baseline shrinks); 200% text (32 px root) on `projects`: no sideways scroll. Visual: every route's header area changes (intended; review `projects` and `admin` at both widths and one audio route manually).

**Risks and traps.** Risk 10 (geometry); trap: `!important` in `header.js` (JSS after emotion) can still override the theme until removed; audio and OCR pages share `LayoutStyles`.

**Preview checklist.** As `owner` at 1440: the bar, links, avatar menu (My Profile, My Progress, Change Password, Logout), settings (Transliteration modal opens; RTL toggle), Help. Press Tab once: "Skip to main content" appears. Resize the window to phone width: content never hides under the bar.

**Rollback.** Revert the PR.

---

## 3a-4: Mobile shell and one notifications panel

| | |
|---|---|
| Goal | Restyle `MobileNavbar`, replace the two notification implementations with one hook and panel, delete `header.js`. |
| Depends on | 3a-3b |
| Complexity, session | 4; 5.5 to 6.5 hours |
| Branch | `phase3/3a-4-mobile-notifications` |
| Decisions | none |

**Files in scope.** `component/common/MobileNavbar.jsx` (494, notifications at 40-94), `Header.jsx` (notifications 117-171, unread dot 1090-1098), `ui/styles/header.js` (236, delete); new `src/hooks/useNotifications.js`, `component/common/NotificationsPanel.jsx`, `NotificationsButton.jsx`.

**Out of scope.** Notification creation (backend); the transliteration modal content.

**Characterization tests first.** 3a-1's notification tests stay. Add, before the code:

| File | Test | Asserts |
|---|---|---|
| `src/hooks/useNotifications.test.js` | `loads with the same request as today` | the URL and query the Header sends now (copy from `Header.jsx:117-171`) |
| | `markRead and markAllRead patch changeState` | bodies equal today's |
| `e2e/notifications.spec.js` (mocked, desktop and mobile) | `annotator sees 3 unread of 5` | button name "Notifications, 3 unread"; list shows 5 titles |
| | `admin sees the empty state` | text "No notifications" |
| | `owner's 50 notifications scroll inside the panel at 390 px` | panel fits the viewport, no page overflow |
| | `the mobile drawer opens, traps focus and closes with Escape` | |

**Restyle work.** Drawer and panel per DESIGN; the unread state is not colour-only (count in the accessible name, visible number); remove the 5 hex literals in `MobileNavbar.jsx` and MUI 4 icons already swapped in 3a-2a.

**`fix:` items.**
- `fix(3a-4): notifications load once per change at mobile width` (today Header and MobileNavbar both fetch): `mockApi` calls to the notifications GET on first mount at 390 px equal 1.
- `fix(3a-4): the mobile menu button has a name` (`MobileNavbar.jsx:309`): `getByRole("button", { name: "Open menu" })`.

**Acceptance.** New views `shell-notifications` (`/projects`, steps: open the notifications panel) and `shell-mobile-menu` (`/projects`, `widths: [390]`, steps: open the menu), roles 5 and 1, axe clean and baselined. `grep -rn "styles/header" src` prints nothing; axe clean on the panel (open state checked in the spec); 360 px fits; visual: mobile (390) baselines of every route change (intended), desktop unchanged except the bell; preview below.

**Risks and traps.** Risk 3 (Header holds several duties); the RTL injection (`Header.jsx:251-288`) and `Layout`'s second mechanism (85-91) stay untouched and pinned by 3a-1.

**Preview checklist.** At 390 px as `annotator`: open the menu (Projects, Analytics, profile items), open notifications: 3 unread of 5, mark one read (count drops to 2), mark all read. As `owner`: 50 items scroll. As `admin`: "No notifications".

**Rollback.** Revert the PR.

---

## 3a-5: Feedback primitives and the re-auth dialog (D9)

| | |
|---|---|
| Goal | One Snackbar on the app theme, accessible loaders, one dialog and one re-auth dialog that replace `window.alert`, a fixed `Modal`, a single `TabPanel`. |
| Depends on | 3a-2b |
| Complexity, session | 3; 4.5 to 5.5 hours |
| Branch | `phase3/3a-5-feedback` |
| Decisions | D9 (default: one accessible dialog, same API calls) |

**Files in scope.** `component/common/Snackbar.jsx` (40), `Spinner.jsx` (39), `Modal.jsx` (55), `Tooltip.jsx` (20), `TabPanel.jsx` (43), `Button.jsx` (9); new `PageLoader.jsx` (unless 3a-3 created it), `AppDialog.jsx`, `ReauthDialog.jsx`, `src/hooks/useReauth.js`; `ui/Layout.js` (replace the "Loading...." fallback with `PageLoader`).

**Out of scope.** Adopting `ReauthDialog` in the eleven screens with a Login-API re-auth (grep `window.alert`; the inventory listed eight): `TaskTable` (3b-3b), `SuperCheckerTasks` (3b-5), `MembersTable` (3b-6), `AdvancedOperation` (3b-9a), `DeleteProjectTasks` and `DeallocationAnnotatorsAndReviewers` (3b-9b), `Annotators` and `ManagersTable` (3c-2), `WorkspaceSetting` (3c-3), `DeleteDataItems` and `DeduplicateDataItems` (3d-3); plus `Admin/EditProfile`'s demotion `alert()` (3c-6). Each owning card does it. `FullPageLoader` (Label Studio only).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `Snackbar.test.jsx` | `shows the message with its severity` | `getByRole("alert")` text and the severity class |
| | `hides after 10 seconds by default` / `uses hide when given` | fake timers: `handleClose` called at 10,000 ms, or at `hide` |
| `Spinner.test.jsx` | `renders a progress indicator` | a `progressbar` role exists |
| `Modal.test.jsx` | `Escape alone does not call handleClose (today)` | `disableEscapeKeyDown` (`Modal.jsx:41`); the transliteration modal closes through Header's window listener (pinned in 3a-1) |
| `Button.test.jsx` | `defaults to contained primary` | classes `MuiButton-contained`, `MuiButton-containedPrimary` |

**Restyle work.** Snackbar severities from tokens (each text pair in `tokens.pairs` at 4.5:1); Spinner overlay from tokens, not focus-blocking; `AppDialog` per DESIGN (paper, ink, 12 px corner); `TabPanel` drops the `Typography` wrapper.

**`fix:` items.**
- `fix(3a-5): the Snackbar uses the app theme` (`Snackbar.jsx:9-18` builds a new default theme each render): e2e `e2e/feedback.spec.js` reads the computed background of `.MuiAlert-root` on a triggered error and expects the token colour (fails today: default MUI red).
- `fix(3a-5): clicking the Modal backdrop closes it` (`Modal.jsx:6,41`): backdrop click calls `handleClose`.
- `fix(3a-5): Escape closes the Modal` (a dialog must close on Escape): `handleClose` called once on Escape (`Characterization-change: Escape closes every Modal`); Header's own listener may also close the transliteration modal, which is harmless.
- `fix(3a-5): Modal position follows the viewport` (computed once from `matchMedia`): with `setViewportWidth` changed between renders, the inline position updates.

New tests for new pieces: `useReauth.test.js` (`posts the stored email and the typed password to the login endpoint`, `resolves false on 400 without a session-expiry redirect`); `ReauthDialog.test.jsx` (`wrong password shows the inline error and stays open`, `success awaits onConfirm then closes`, `focus returns to the opener`, `Enter submits`); `AppDialog.test.jsx` (`labelled by its title`, `Close button closes`).

**Acceptance.** New view `change-password-error` (`/Change-Password`, steps: fill mismatched new passwords and save, so the error snackbar shows; roles 5 and 1) axe clean and baselined. Tests green; axe on a demo route is not possible (no route uses the dialog yet): instead `e2e/feedback.spec.js` mounts the Change Password snackbar and one existing dialog (Find and Replace on `project-details` as role 5) and runs axe on them; visual: only views that use the shared `TabPanel` (find them with `grep -rln "common/TabPanel" src`) may change, plus nothing else.

**Risks and traps.** Risk 11 (51 Snackbar users change colour at once: check `filled` contrast); risk 9 (dialogs in table cells keep focus order). Trap: `Snackbar` builds its own theme.

**Preview checklist.** As `owner`, Change Password with mismatched fields: the message bar is in Atlas colours. Open Profile and upload nothing: no stray alerts. Page loads show the new loader, not "Loading....".

**Rollback.** Revert the PR; no adopter depends on the new dialogs yet.

---

## 3a-6: Data table skin and role and stage chips

| | |
|---|---|
| Goal | One table look for all 30 mui-datatables through `tableTheme` and a few shared parts; meaningful, accessible role and stage chips. Proven on the project list table and the workspace table. |
| Depends on | 3a-2b, 3a-5 |
| Complexity, session | 4; 5.5 to 7.5 hours |
| Branch | `phase3/3a-6-table-skin` |
| Decisions | none |

**Files in scope.** `src/ui/theme/tableTheme.js` (59), table keys of `theme.js`, `component/common/TablePaginationActions.jsx` (71), `ColumnList.jsx` (107), `Search.jsx` (60), `MenuItems.jsx` (36, footer use only), `utils/UserMappedByRole/UserMappedByRole.js` (22), `UserMappedByProjectStage.js` (13); proof screens `container/Project/ProjectCardList.jsx` (450) and `component/common/WorkspaceTable.jsx` (322); new `component/common/DataTable/{tableOptions.js,TableFooterPager.jsx,TableHeaderSearchButton.jsx,EmptyState.jsx}`, `component/common/Chips.jsx`.

**Out of scope.** Other screens' table options and footers (each card adopts `baseTableOptions` and `TableFooterPager` when it restyles its table); the `MUIDataTable-vertical` class effect copied in 28 files (inventory 1.6: probably a no-op; do not touch without a test).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `container/Project/ProjectCardList.test.jsx` | `columns in order` | Project Id, Project Title, Project Type, Project Stage, Target Language, Project Mode, Workspace Id, Bookmarked, Action |
| | `stage chips read Annotation, Review, Supercheck` | for `project_stage` 1, 2, 3 |
| | `ten rows per page by default, then the next page` | row count, page change |
| | `an empty list shows "No records"` | today's text |
| `common/WorkspaceTable.test.jsx` | `columns in order` | Id, Name, Manager, Created By, Actions |
| `UserMappedByRole.test.js` | `role names` | 1 Annotator, 2 Reviewer, 3 SuperChecker, 4 Manager, 5 Owner, 6 Admin; `element` renders the name |

**Restyle work.** `tableTheme` and `theme.js` table rules from tokens (head, row hover, borders, density, sticky header if the table scrolls); `TableFooterPager` replaces the page-jump `Select` on the two proof tables; chips from `tokens.chip.role[1..6]` and `tokens.chip.stage[1..3]` (new tokens; each fg/bg pair in `tokens.pairs` at 4.5:1); `EmptyState` replaces "No records" on the two proof tables (text "No projects match these filters" and "No workspaces yet").

**`fix:` items.**
- `fix(3a-6): pagination buttons have names` (`TablePaginationActions.jsx`, 2 unnamed): `getByRole("button", { name: "Next page" })` and "Previous page", "First page", "Last page".
- `fix(3a-6): column chooser checkboxes are labelled` (`ColumnList.jsx`): each checkbox's accessible name is its column label.

**Acceptance.** Unit tests green; axe entries for the two proof routes (`projects`, `workspaces`) removed from the baseline; 360 px: both tables scroll inside their container, the page does not (`horizontalOverflow` 0); 32 px root on `projects`: header and first column readable. Visual: every view with a table changes (intended; `--update-all` allowed, this is the table lever); review `projects`, `workspaces`, `admin`, `dataset-details` in the gallery.

**Risks and traps.** Risk 1 and 12 (`FormControl padding: 24px` inflated toolbars and footers); trap: `tableTheme` FormControl padding; the dead `MUIDataTable*` keys fixed in 3a-2b now apply.

**Preview checklist.** As `owner`: Projects table (the 10 non-archived seeded projects, stage chips, footer pager), Workspaces table; Admin user table and a dataset's item table pick up the skin too. Tab into the table and through the pager.

**Rollback.** Revert the PR.

---

## 3a-7: Field primitives and form layout

| | |
|---|---|
| Goal | One field look and labelled selects; small form layout pieces; dead wrappers removed. |
| Depends on | 3a-2b |
| Complexity, session | 2; 3.5 to 4.5 hours |
| Branch | `phase3/3a-7-fields` |
| Decisions | none |

**Files in scope.** `component/common/OutlinedTextField.jsx` (11), `MenuItems.jsx` (36), `Autocomplete.jsx` (27, delete), `StandardTextField.jsx` (10, delete); theme `MuiTextField`, `MuiSelect`, `MuiInputLabel`, `MuiFormHelperText` rules; new `component/common/Form/{FormSection,FormActions}.jsx`.

**Out of scope.** Adopting `FormSection` and `MenuItems label` in screens (their cards do it).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `MenuItems.test.jsx` | `choosing an option calls handleChange with its value` | |
| | `disabled options cannot be chosen` | |
| `OutlinedTextField.test.jsx` | `passes props and is outlined` | `MuiOutlinedInput-root`, value and `onChange` |

**Restyle work.** Field rules per DESIGN "Inputs / Fields" (border `field.border`, placeholder `field.placeholder`, error `field.error`, helper text as live region); `FormSection` and `FormActions` layout (actions stack at 360 px).

**`fix:` items.**
- `fix(3a-7): MenuItems can have an accessible name`: with `label="Language"`, `getByRole("combobox", { name: "Language" })` (no label today).

**Acceptance.** Before deleting, `grep -rn "common/Autocomplete\|common/StandardTextField" src` prints nothing. Visual: views with outlined fields change slightly (forms on `create-annotation-project`, `project-settings`, `profile-self`, `dataset-settings`); axe unchanged or smaller.

**Risks and traps.** Risk 12 (17 forms use these). Trap: the global placeholder colour only works on paper or white (DESIGN Fixed Placeholder Rule).

**Preview checklist.** As `owner`: Create annotation project form and Project settings: fields look consistent, focus visible, errors readable.

**Rollback.** Revert the PR.

---

## 3a-8: Profile and account screens (D5)

| | |
|---|---|
| Goal | Restyle profile, profile details, email update and change password; fix their accessibility bugs; redirect `/edit-profile`. |
| Depends on | 3a-3b (`PageHeader`), 3a-5, 3a-6 (table skin), 3a-7 |
| Complexity, session | 3; 5.5 to 6.5 hours |
| Branch | `phase3/3a-8-profile-account` |
| Decisions | D5 (default: redirect `/edit-profile` to `/profile/<own id>`; delete the duplicate after a release) |

**Files in scope.** `container/UserManagement/ProfilePage.jsx` (486), `ProfileDetails.jsx` (260), `component/common/UpdateEmailDialog.jsx` (98), `container/UserManagement/EditProfile.jsx` (336), `ChangePassword.jsx` (301), `web.route.js` (the `/edit-profile` route), bookmarked-projects table inside `ProfilePage`.

**Out of scope.** `ScheduleMails` (653), `MyProgress`, `RecentTasks` (3a-9); `BookmarkButton` (3b-1).

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProfilePage.test.jsx` | `own profile shows the mail toggle, scheduled mails and bookmarks` (role 1, self) | three sections present |
| | `another user's profile as an annotator hides them` | absent |
| | `a manager viewing someone sees the toggle and View Progress` | per `ProfilePage.jsx:408` |
| | `the mail toggle posts enable_email with the logged-in user's id` | pins today's id choice |
| | `uploading a photo posts multipart and refetches` | `POST /users/account/<id>/edit_user_profile_image/` with a `FormData` file; then a refetch |
| `ProfileDetails.test.jsx` | `saving posts users/account/update with the form fields` | exact body |
| | `username is required` | today's behaviour |
| `UpdateEmailDialog.test.jsx` | `update then verify calls update_email and verify_email_updation` | |
| `ChangePassword.test.jsx` | (from 3a-2a) | stays green |
| `e2e-real/profile.spec.js` | `annotator changes first name and sees it after reload` | real backend |

**Restyle work.** `PageHeader` with the user's name as the h1 (organisation as subtitle, fixing the h4-then-h3 order); `FormSection`s; avatar from tokens (removes `#2A61AD`); bookmarks table on the 3a-6 skin; `AppDialog` for the email dialog.

**`fix:` items.**
- `fix(3a-8): a user without an organisation can open a profile` (crash when `organization` is null): renders the name and no organisation line.
- `fix(3a-8): password eye buttons have names`: "Show current password", "Show new password", "Show confirmation"; `aria-pressed` reflects state.
- `fix(3a-8): language chips have keys` (`ProfilePage.jsx:403`): no key warning.
- `fix(3a-8): the photo upload is keyboard operable` (hidden input with `component="span"`, `357-380`): Playwright focuses "Change photo", presses Enter, `page.waitForEvent("filechooser")` resolves.
- `fix(3a-8): /edit-profile opens your profile` (D5): mocked e2e visiting `/#/edit-profile` lands on `/#/profile/<own id>`.

**Acceptance.** Axe clean on `profile-self`, `profile-other`, `change-password` (baseline entries removed); 360 px and 32 px root clean on the same; keyboard path through the profile form and the photo button. Visual: `profile-self`, `profile-other`, `edit-profile` (now the profile), `change-password`, roles 5 and 1, both widths. Real-backend flow above green.

**Risks and traps.** Risk 8 (hidden file input); `localStorage.email_id` and tokens untouched. Seeded states: `photo` (avatar), `nolang` (no chips), `unverified` (pending change), `invited` (cannot log in).

**Preview checklist.** Log in as `photo`: avatar shows; as `nolang`: empty language state; as `annotator`: edit name, save, reload; Change Password with mismatched fields; email change sends a code visible in Mailpit at `http://localhost:8025`. Visit `/#/edit-profile`: you land on your own profile.

**Rollback.** Revert the PR; the redirect goes with it. `EditProfile.jsx` is deleted only in a later PR after a release.

---

## 3a-9: Progress page, scheduled mails and the date-range field

| | |
|---|---|
| Goal | Restyle the progress page, recent tasks and scheduled mails, and build the shared `DateRangeField` that every report and analytics card adopts. |
| Depends on | 3a-3b (`PageHeader`), 3a-6, 3a-7 (`FormSection`) |
| Complexity, session | 4; 5.5 to 7.5 hours |
| Branch | `phase3/3a-9-progress-dates` |
| Decisions | none |

**Files in scope.** `container/UserManagement/ProgressPage.jsx` (134), `component/Tabs/MyProgress.jsx` (713), `component/Tabs/RecentTasks.jsx` (398), `container/UserManagement/ScheduleMails.jsx` (653); new `component/common/DateRangeField.jsx`.

**Out of scope.** Other `react-date-range` users (ReportsTable, ProjectAnalytics, ProjectLogs, WorkspaceReports, OrganizationReports, DatasetLogs, analytics): their cards adopt `DateRangeField`.

**Characterization tests first.**

| File | Test | Asserts |
|---|---|---|
| `ProgressPage.test.jsx` | `an annotator viewing another user sees Not Authorised` | text "Not Authorised to View Details" |
| | `own progress posts user_analytics` | exact body for the default range |
| `MyProgress.test.jsx` | `the role radio changes the request` | Annotator, Reviewer, SuperChecker each change the body |
| | `the project type select changes the request` | |
| `RecentTasks.test.jsx` | `pages through get_users_recent_tasks` | page and size params as today |
| `ScheduleMails.test.jsx` | `lists scheduled mails` / `creating posts schedule_mail` / `deleting calls delete_scheduled_mail` | exact bodies |
| `DateRangeField.test.jsx` | `opens, picks a range, calls onChange, Escape closes` | |
| `e2e/date-range.spec.js` | `the date range CSS does not leak` | on `/projects` after visiting progress, no `.rdr*` styles apply outside `.atlas-date-range` |

**Restyle work.** `PageHeader`, the 3a-6 table skin, `FormSection` for the mail form, `DateRangeField` in `MyProgress`; remove `Roboto` and hex literals in these files.

**`fix:` items.**
- `fix(3a-9): react-date-range overrides are scoped` (risk 7, global CSS): the leak test above.

**Acceptance.** Axe clean on `progress-self`, `progress-other`; 360 px fits; 32 px root on `progress-self`; visual: `progress-self`, `progress-other`, `profile-self` (scheduled mails section), roles 5 and 1, both widths. Real-backend: `e2e-real/progress.spec.js` `annotator's progress for Aug to Dec 2026 lists annotations` (seeded dates).

**Risks and traps.** Risk 7 (`react-date-range` global CSS); the default range is relative to today: in the preview pick 15 Aug to 12 Dec 2026 to see seeded data (visual tests freeze the clock at 15 Dec 2026). `ProgressPage` exports a component named `ProfilePage` (rename is a `refactor:` commit, no behaviour).

**Preview checklist.** As `annotator`: My Progress with range Aug-Dec 2026 shows counts; switch roles radio; Recent tasks pages. As `annotator` open the reviewer's progress (`/#/progress/<reviewer id>`): "Not Authorised". As `owner`: scheduled mails list (weekly), add one, delete it.

**Rollback.** Revert the PR; `DateRangeField` has no other user yet.
