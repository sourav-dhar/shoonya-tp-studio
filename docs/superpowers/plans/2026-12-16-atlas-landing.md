# Atlas Landing and Design Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Language Atlas design foundation (tokens, fonts, theme), a new landing page at `/` with the login in a sheet, and restyled auth pages, all behind unit, integration and end-to-end tests with a green CI.

**Architecture:** A token module feeds the MUI 5 theme (and a small legacy MUI 4 theme). The landing page is a set of small components in `src/ui/pages/container/Landing/` driven by one static data module. Login logic moves out of `Login.jsx` into a `useLogin` hook shared by the landing page's login sheet. Playwright runs against a static production build with the API mocked by route interception, so CI needs no backend.

**Tech Stack:** React 18 (CRA 5), MUI 5 (+ legacy `@material-ui/core`), Redux, react-router 6 HashRouter, Jest + Testing Library, Playwright + axe, self-hosted Fontsource fonts, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-16-atlas-landing-design.md`. Direction contract: `.impeccable/surfaces/src-ui-pages-container-usermanagement-login-jsx.md`. Product truth: `PRODUCT.md`.

## Global Constraints

- Branch `feat/atlas-landing`; one commit per task; every commit message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Stack is fixed (React 18 CRA, MUI 5 + legacy MUI 4, Redux, HashRouter). `package-lock.json` is tracked in git (an earlier version of this plan wrongly said it was gitignored); CI installs with `npm ci --legacy-peer-deps` on Node 22.
- No backend changes and no new API calls. Language counts are static data.
- Real figures only: Kokborok has 2,514 question-answer items and 4,210 word pairs; no other counts, testimonials or partners are shown.
- Product name stays "Shoonya".
- Landing page is the `/` route in the hash router. Login behaviour is unchanged: same endpoint, same localStorage keys (`shoonya_access_token`, `shoonya_refresh_token`, `email_id`, `userCustomTranscriptionSettings`), redirect to `/projects` once the logged-in user is loaded.
- "Join a language" uses `REACT_APP_JOIN_EMAIL`; no address hard-coded.
- Fonts are self-hosted; no requests to `fonts.googleapis.com` or `fonts.gstatic.com`.
- WCAG AA contrast (4.5:1 text, 3:1 large text and UI), visible focus, keyboard-operable plots, `prefers-reduced-motion` respected, usable at 360 px wide with no horizontal scroll.
- Existing tests (20 tests in 2 suites at baseline) stay green throughout.
- Every task must leave `npm run test:ci` green; Tasks 1, 6 and 7 also leave `npm run e2e` green.

## Review Focus

1. Plot field keyboard use: Tab reaches each plot, Enter and Space open its detail, Escape closes it and returns focus to that plot.
2. Login failures without a usable message: a response with no `message`, or a network error (fetch rejects), must show a readable error and not an unhandled rejection or blank snackbar.
3. Email entered with capitals or surrounding spaces is sent trimmed and lowercased.
4. Reduced motion: with `prefers-reduced-motion: reduce`, no entrance or fill animation runs and all content is visible.
5. Join panel when `REACT_APP_JOIN_EMAIL` is unset: shows the invitation-only text and no `mailto:` link; when set, the link is exactly `mailto:<address>`.

(Each line has its test in the owning task below. Narrow-width overflow is covered in Task 7.)

---

### Task 1: Test infrastructure, regression net and CI

**Files:**
- Modify: `package.json`, `.gitignore`, `.github/workflows/build-release-demo.yaml`, `build-release-develop2.yaml`, `build-release-prod.yaml`
- Create: `src/test-utils/renderWithProviders.js`, `src/ui/pages/container/UserManagement/Login.test.js`, `playwright.config.js`, `e2e/support/mockApi.js`, `e2e/login.spec.js`, `.github/workflows/ci.yml`

**Interfaces:**
- Produces: `renderWithProviders(ui: ReactElement, opts?: { route?: string }): RenderResult` (wraps Redux `store` from `src/redux/store/store`, `MemoryRouter` at `route` (default `/`), and `ThemeProvider` with the default theme); `mockApi(page: Page, opts?: { login?: "ok" | "fail" | "noMessage" | "networkError" }): Promise<void>` (intercepts `http://api.test/**`); npm scripts `test:ci`, `build:e2e`, `e2e`.

- [ ] **Step 1: Add dev dependencies and scripts.** Add `@testing-library/react@^14.3.1`, `@testing-library/user-event@^14.5.2`, `@playwright/test@^1.66.0`, `@axe-core/playwright@^4.10.0`, `serve@^14.2.0` to devDependencies. Scripts: `"test:ci": "CI=true react-scripts test --watchAll=false"`, `"build:e2e": "PUBLIC_URL=/ REACT_APP_BASE_URL=http://api.test react-scripts build"`, `"e2e": "playwright test"`. Run `npm install --legacy-peer-deps`, then `npx playwright install chromium` (downloads the Chromium test browser, about 150 MB, from Playwright's CDN). Add `playwright-report/` and `test-results/` to `.gitignore`.
- [ ] **Step 2: Implement `renderWithProviders`** in `src/test-utils/renderWithProviders.js` as specified above.
- [ ] **Step 3: Write characterization tests of the current login** in `Login.test.js` (they describe today's behaviour and must pass on unmodified code). Mock `global.fetch`; clear `localStorage` in `beforeEach`. Tests:
  - `renders the email and password fields`: `getByPlaceholderText(translate("enterEmailId"))` and `translate("enterPassword")` are in the document.
  - `posts the lowercased email to the login endpoint`: type `Test@Example.com` and `pw`, click the `Login` button; `fetch` called once with a URL ending `/users/auth/jwt/create`, method `POST`, body JSON `{"email":"test@example.com","password":"pw"}`; afterwards `localStorage.getItem("shoonya_access_token")` is `"a"`, `shoonya_refresh_token` is `"r"`, `email_id` is `"test@example.com"` (mocked response `{ok:true, json: async()=>({access:"a",refresh:"r"})}`).
  - `shows the server message when login fails`: mocked `{ok:false, json: async()=>({message:"Invalid credentials"})}`; `await screen.findByText("Invalid credentials")`.
- [ ] **Step 4: Run** `npm run test:ci` → expect PASS (20 existing + 3 new).
- [ ] **Step 5: Playwright config and fixture.** `playwright.config.js`: `testDir: "e2e"`, `webServer: { command: "npx serve -s build -l 4173", url: "http://localhost:4173", reuseExistingServer: !process.env.CI }`, `use.baseURL: "http://localhost:4173"`, two projects: `desktop` (Desktop Chrome) and `mobile` (a 360×740 viewport, touch). `mockApi` registers `page.route("http://api.test/**")` with a default `200 {}`/`[]` handler, `POST /users/auth/jwt/create` per `login` option (`ok` → `200 {access:"a",refresh:"r"}`; `fail` → `401 {message:"Invalid credentials"}`; `noMessage` → `500 {}`; `networkError` → abort), and `GET /users/account/me/fetch/` → `200 {id:1,email:"test@example.com",role:5,organization:{id:1,title:"Test"}}`.
- [ ] **Step 6: Write `e2e/login.spec.js`** against the current page: `logs in and lands on projects` (mock `ok`; goto `/#/`; fill placeholders `Enter your Email ID*` and `Enter your Password*`; click `Login`; `await expect(page).toHaveURL(/#\/projects/)`), and `shows an error for bad credentials` (mock `fail`; text `Invalid credentials` visible). Run `npm run build:e2e && npm run e2e` → PASS on the desktop project (the `mobile` project may skip this file for now via `testIgnore`; it is enabled in Task 7).
- [ ] **Step 7: Write `.github/workflows/ci.yml`.** Triggers: `pull_request` and `push` to `master`. Job `unit` (ubuntu, Node 20): checkout, setup-node, `npm install --legacy-peer-deps`, `npm run test:ci`. Job `e2e` (needs nothing, runs in parallel): same install, `npm run build:e2e`, `npx playwright install --with-deps chromium`, `npm run e2e`, upload `playwright-report` on failure. Set `NODE_OPTIONS: --max_old_space_size=4096` and `CI: true` for the build job (CRA treats warnings as errors when `CI=true`; if existing warnings fail the build, set `CI: false` for the build step only and note it in `FORK_NOTES.md`).
- [ ] **Step 8: Guard the three Azure deploy workflows.** Add `if: github.repository == '<upstream slug from `git remote get-url upstream`>'` to each job so they run only on the upstream repo.
- [ ] **Step 9: Commit.** `git add package.json .gitignore src/test-utils src/ui/pages/container/UserManagement/Login.test.js playwright.config.js e2e .github && git commit -m "Add unit, integration and e2e test infrastructure and CI workflow"`. (`package-lock.json` is tracked: commit it whenever dependencies change.)

---

### Task 2: Design tokens, contrast helper, self-hosted fonts and themes

**Files:**
- Create: `src/ui/theme/tokens.js`, `src/ui/theme/contrast.js`, `src/ui/theme/fonts.js`, `src/ui/theme/legacyTheme.js`, `src/ui/theme/tokens.test.js`, `src/ui/theme/fonts.test.js`
- Modify: `src/ui/theme/theme.js`, `src/ui/theme/tableTheme.js`, `src/index.js`, `src/index.css`, `public/index.html`, `package.json`

**Interfaces:**
- Produces: `tokens` (named export from `tokens.js`): `tokens.color.{forest, forestDeep, contour, ochre, vermilion, water, paper, ink, white}` (hex strings; starting values forest `#0F4C3A`, contour `#2FA37A`, ochre `#E6A532`, vermilion `#E4572E`, water `#BFE3E0`, ink `#0B1F1A`; builder fixes `paper`, `forestDeep` and adjusts any value that fails contrast), `tokens.font.{display, body, label}` (CSS font-family strings), `tokens.radius.{sm, md}`, `tokens.space(n: number): string` (n × 8px), `tokens.motion.{fast, base}` (ms strings), `tokens.pairs: Array<{ fg: string, bg: string, min: 3 | 4.5, name: string }>` (every text-on-background pairing used by the landing page and auth pages). `contrastRatio(fg: string, bg: string): number` (WCAG formula) from `contrast.js`. `createLegacyTheme(): Theme` from `legacyTheme.js` (MUI 4 `createMuiTheme`).

- [ ] **Step 1: Write failing tests.** `tokens.test.js`: `every declared text pairing meets its WCAG minimum` (loop over `tokens.pairs`, `expect(contrastRatio(fg,bg)).toBeGreaterThanOrEqual(min)`); `contrastRatio matches known values` (`#000000` on `#FFFFFF` is 21; `#777777` on `#FFFFFF` is within 0.05 of 4.48); `the MUI theme primary is the forest token` (import `theme.js`, `theme.palette.primary.main === tokens.color.forest`); `the legacy theme uses the same primary` (`createLegacyTheme().palette.primary.main === tokens.color.forest`). `fonts.test.js`: `index.html does not load Google Fonts` (read `public/index.html`; no `fonts.googleapis.com` or `fonts.gstatic.com`); `font stacks name a Bengali fallback` (`tokens.font.display` and `tokens.font.body` both include `Anek Bangla`).
- [ ] **Step 2: Run** `npm run test:ci -- tokens fonts` → FAIL (modules missing).
- [ ] **Step 3: Add font packages** (dependencies): `@fontsource-variable/bricolage-grotesque`, `@fontsource-variable/anek-bangla`, `@fontsource/noto-sans-chakma`, `@fontsource/roboto`, `@fontsource/poppins`, `@fontsource/rowdies`. Roboto, Poppins and Rowdies are kept only so the 34 not-yet-migrated files that hardcode those names (87 references) still render until phases 3 to 5. `fonts.js` imports the CSS for each; `src/index.js` imports `./ui/theme/fonts`. Remove the three Google Fonts `<link>` tags from `public/index.html`, set `<title>` to `Shoonya TP Studio` and update the meta description.
- [ ] **Step 4: Implement** `tokens.js` and `contrast.js` per the Interfaces block. Display stack: Bricolage Grotesque Variable then Anek Bangla Variable then sans-serif. Body stack: Roboto then Anek Bangla Variable then Noto Sans Chakma then sans-serif.
- [ ] **Step 5: Retheme.** In `theme.js` and `tableTheme.js` replace the hardcoded font families with `tokens.font.*`, palette primary/background with tokens (`background.default` becomes `tokens.color.paper`, not the old purple), and keep every other existing key. `legacyTheme.js` builds a `createMuiTheme` with the same primary and typography; wrap `<App />` in the legacy `ThemeProvider` (from `@material-ui/core/styles`) inside `src/index.js`. In `index.css` set `body { font-family: var(--font-body); background: var(--color-paper) }` and define the CSS custom properties from tokens at `:root`; add a global `:focus-visible` outline using the contour/ochre token with 3:1 contrast on both light and dark grounds.
- [ ] **Step 6: Run** `npm run test:ci` → all PASS; `npm run build:e2e` succeeds.
- [ ] **Step 7: Commit.** `git commit -m "Add Language Atlas design tokens, self-hosted fonts and themes"`.

---

### Task 3: Landing data module

**Files:**
- Create: `src/ui/pages/container/Landing/landingData.js`, `src/ui/pages/container/Landing/joinContact.js`, `src/ui/pages/container/Landing/landingData.test.js`

**Interfaces:**
- Produces: `LANGUAGES: Array<{ code: string, name: string, nativeName?: string, nativeScript?: "bengali" | "chakma", datasets: Array<{ label: string, count: number }> }>` with 14 entries in this order: Kokborok (`trp`), Chakma (`ccp`), Mog (`rmz`), Mizo (`lus`), Garo (`grt`), Bishnupriya (`bpy`), Halam (`x-halam`), Reang (`x-reang`), Jamatia (`x-jamatia`), Noatia (`x-noatia`), Darlong (`x-darlong`), Kuki (`x-kuki`), Orang (`x-orang`), Uchai (`x-uchai`). `nativeName` is set only for Kokborok (`ককবরক`, bengali), Bishnupriya (`বিষ্ণুপ্রিয়া`, bengali) and Chakma (`𑄌𑄋𑄴𑄟𑄳𑄦`, chakma); everything else is Latin-name only (native names to be verified by native speakers, tracked in `FORK_NOTES.md`). Only Kokborok has `datasets`: `{label:"Question-answer items", count:2514}` and `{label:"English–Kokborok word pairs", count:4210}`; all others `[]`. `isFilled(language): boolean` (true when any dataset count > 0). `totalItems(language): number`. `getJoinContact(env?: { REACT_APP_JOIN_EMAIL?: string }): { email: string | null, href: string | null }` from `joinContact.js` (default `env = process.env`; trims; empty means null; `href = "mailto:" + email`).

- [ ] **Step 1: Write failing tests** in `landingData.test.js`: `lists the 14 fork languages in order starting with Kokborok` (length 14; `LANGUAGES[0].code === "trp"`; codes match the list above); `only Kokborok is filled` (`LANGUAGES.filter(isFilled).map(l=>l.name)` equals `["Kokborok"]`); `Kokborok totals 6724 items from the real counts` (`totalItems(kokborok) === 6724`, datasets contain 2514 and 4210); `language codes are unique`; `getJoinContact returns nulls when unset` (`{email:null,href:null}` for `{}` and for `"  "`); `getJoinContact builds a mailto link` (`{REACT_APP_JOIN_EMAIL:" team@example.org "}` gives `href "mailto:team@example.org"`).
- [ ] **Step 2: Run** `npm run test:ci -- landingData` → FAIL.
- [ ] **Step 3: Implement** both modules per the Interfaces block.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `git commit -m "Add static landing data and join contact helper"`.

---

### Task 4: Plot field and language detail

**Files:**
- Create: `src/ui/pages/container/Landing/{ContourField,LanguagePlot,PlotField,LanguageDetail}.jsx`, `src/ui/pages/container/Landing/useReducedMotion.js`, `src/ui/pages/container/Landing/PlotField.test.js`

**Interfaces:**
- Consumes: `LANGUAGES`, `isFilled`, `totalItems` (Task 3); `tokens` (Task 2).
- Produces: `useReducedMotion(): boolean` (wraps MUI `useMediaQuery("(prefers-reduced-motion: reduce)")`); `<ContourField />` (decorative SVG contour rings, `aria-hidden`, no props); `<LanguagePlot language selected onSelect />` (a `<button>` with `aria-pressed={selected}` and an accessible name `"<name>, <n> items"` or `"<name>, no data yet"`; the label uses `nativeName` in its own script when present and `<span lang>` set appropriately, Latin name otherwise); `<PlotField languages selectedCode onSelect />` (renders one `LanguagePlot` per language in a `role="group"` named `Languages`); `<LanguageDetail language onClose />` (a `role="region"` named by the language with dataset counts or the line "No data yet. Be the first to annotate this language." and a Close button; Escape calls `onClose`).

- [ ] **Step 1: Write failing tests** in `PlotField.test.js`: `renders 14 plots with accessible names` (Kokborok plot name matches `/Kokborok, 6,?724 items/`; Chakma matches `/Chakma, no data yet/`); `Enter selects a plot` (focus plot with `user.tab()`, `user.keyboard("{Enter}")` → `onSelect` called with `"trp"`); `Space selects a plot`; `selected plot has aria-pressed true`; `LanguageDetail shows the real Kokborok counts` (text `2,514` and `4,210`); `LanguageDetail shows the empty line for an unfilled language`; `Escape closes the detail` (`onClose` called); `closing the detail returns focus to its plot` (render `PlotField` with `LanguageDetail` in a small stateful wrapper; open Kokborok with Enter, press Escape, `expect(kokborokPlot).toHaveFocus()`); `reduced motion disables the fill animation` (mock `window.matchMedia` to match reduce; the filled plot has `data-animated="false"`, and `data-animated="true"` otherwise).
- [ ] **Step 2: Run** `npm run test:ci -- PlotField` → FAIL.
- [ ] **Step 3: Implement** the components. Plot shapes are abstract cartographic forms (hand-authored SVG path per plot, vary by index, no real borders); filled plots use vermilion fill, empty plots water-tint with a contour stroke; the fill animates with CSS transitions only when `useReducedMotion()` is false; contrast of plot labels must satisfy `tokens.pairs` (add pairs as needed).
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `git commit -m "Add language plot field and detail panel"`.

---

### Task 5: Login hook and login sheet

**Files:**
- Create: `src/ui/pages/container/UserManagement/useLogin.js`, `src/ui/pages/container/Landing/LoginSheet.jsx`, `src/ui/pages/container/Landing/LoginSheet.test.js`
- Modify: `src/ui/pages/container/UserManagement/Login.test.js` (updated deliberately in Task 6 when `Login` becomes the landing page; the hook and sheet are tested here against a stand-alone render)

**Interfaces:**
- Consumes: `LoginAPI`, `FetchLoggedInUserDataAPI`, `APITransport`, `translate` (existing).
- Produces: `useLogin(): { credentials: { email: string, password: string }, setField(name: "email" | "password", value: string): void, showPassword: boolean, toggleShowPassword(): void, submit(): Promise<void>, submitting: boolean, snackbar: { open: boolean, message: string, variant: "error" | "success" }, closeSnackbar(): void }`. Behaviour identical to today's `createToken` (POST lowercased email, same localStorage keys, dispatch `FetchLoggedInUserDataAPI("me")` on success, `navigate("/projects")` once `state.fetchLoggedInUserData.data` is present and both tokens exist), with these additions: email is trimmed before lowercasing; a missing `message` shows `"Could not sign in. Check your details and try again."`; a rejected `fetch` shows `"Could not reach the server. Check your connection and try again."`; `submit` ignores calls while `submitting`. `<LoginSheet open onClose />`: a right-hand `Drawer` (MUI) titled `Log in`, labelled email and password fields (`getByLabelText("Email")`, `getByLabelText("Password")`, still carrying the existing placeholders), password show/hide toggle button named `Show password`, a `Log in` submit button, a `Forgot password?` link to `/forgot-password`, and a snackbar; Enter submits (replaces the old global keydown listener; active only while open).

- [ ] **Step 1: Write failing tests** in `LoginSheet.test.js` (render with `renderWithProviders`, mock `fetch`): `submits trimmed lowercase email` (type `"  Test@Example.com "`, body email `test@example.com`); `stores tokens on success` (same keys as Task 1); `shows the server message on failure`; `shows a fallback when the response has no message` (`{ok:false, json: async()=>({})}` → the Could-not-sign-in text); `shows a connection message when fetch rejects` (`fetch.mockRejectedValue(new Error("x"))`); `ignores a second submit while one is in flight`; `Enter in the password field submits`; `toggles password visibility` (input type changes from `password` to `text`); `Forgot password link points to /forgot-password`.
- [ ] **Step 2: Run** `npm run test:ci -- LoginSheet` → FAIL.
- [ ] **Step 3: Implement** `useLogin` by moving the logic out of `Login.jsx` (leave `Login.jsx` untouched in this task so Task 1's characterization tests keep passing), then `LoginSheet`.
- [ ] **Step 4: Run** `npm run test:ci` → all PASS (including Task 1's characterization tests). **Step 5: Commit** `git commit -m "Extract login logic into a hook and add the login sheet"`.

---

### Task 6: Landing page and route

**Files:**
- Create: `src/ui/pages/container/Landing/{Landing,OnboardingSteps,JoinPanel,Masthead}.jsx`, `src/ui/pages/container/Landing/Landing.test.js`, `e2e/landing.spec.js`
- Modify: `src/ui/pages/container/UserManagement/Login.jsx` (becomes `export default function Login() { return <Landing /> }`), `Login.test.js`, `e2e/login.spec.js`, `src/ui/styles/loginStyle.js` (remove styles no longer used)

**Interfaces:**
- Consumes: Tasks 2 to 5 (`tokens`, `LANGUAGES`, `PlotField`, `LanguageDetail`, `ContourField`, `LoginSheet`, `getJoinContact`, `useReducedMotion`).
- Produces: `<Landing />` (route component for `/`): masthead with product name and a `Log in` button that opens `LoginSheet`; `h1` headline `Every language of Tripura, on one sheet.` over `ContourField`; a one-line subhead stating the mission using only confirmed facts (build verified datasets for Kokborok and the other Tripura languages); a `Join a language` button that opens `JoinPanel`; the `PlotField` with `LanguageDetail` shown for the selected plot (Kokborok selected by default); `<OnboardingSteps />` as an ordered list `1 Get invited`, `2 Pick a language`, `3 Do your first task`; a footer line crediting upstream (`Built on Shoonya by AI4Bharat`) linking to the upstream repository. `<JoinPanel open onClose />` shows the invitation-only text always, and a `Email us to join` link with `href` from `getJoinContact()` only when an address is configured.

- [ ] **Step 1: Write failing tests** in `Landing.test.js` (integration, `renderWithProviders`): `shows the headline and the 14 language plots`; `Log in opens the login sheet` (click `Log in` → `Log in` heading inside a dialog); `login still works from the landing page` (fill sheet, mocked fetch ok → tokens stored); `Join a language shows the invitation-only text and no mailto link when no address is configured` (`delete process.env.REACT_APP_JOIN_EMAIL`); `Join a language links to the configured address` (`process.env.REACT_APP_JOIN_EMAIL = "team@example.org"` → link `href` is `mailto:team@example.org`; restore env in `afterEach`); `onboarding lists three ordered steps`; `selecting Chakma shows its empty state`; `redirects to /projects when already logged in` (tokens in localStorage and `fetchLoggedInUserData` state populated via the store → router location becomes `/projects`; use a `Routes` wrapper with a `/projects` probe route). Update `Login.test.js` so the three characterization tests first click `Log in` to open the sheet, then assert the same behaviour (deliberate change, noted in the commit message).
- [ ] **Step 2: Write failing e2e** `e2e/landing.spec.js` (desktop and mobile projects): `landing renders the atlas` (headline visible, 14 plot buttons in the `Languages` group, `Kokborok` plot named with `6,724 items`); `plot press shows details` (click `Chakma` plot → `No data yet` visible; click Kokborok → `2,514` visible); `keyboard opens a plot` (focus a plot, press Enter); `join shows the invitation text` ; update `e2e/login.spec.js` to click `Log in` first, then the same assertions (success → `#/projects`; bad credentials → `Invalid credentials`; `noMessage` → fallback text; `networkError` → connection text).
- [ ] **Step 3: Run** `npm run test:ci -- Landing Login` → FAIL.
- [ ] **Step 4: Implement** the components and replace `Login.jsx`. Layout follows the FIRST VIEWPORT block: full-bleed sheet; left seven columns headline and Join; right five columns the plot field; Log in top right; onboarding directly below the fold; margins carry ticked grid-reference marks (decorative, `aria-hidden`). Single entrance animation of the sheet gated by `useReducedMotion`. Remove the now-unused `AppInfo`/`LoginStyle` usage from `Login.jsx` only (other pages still use them).
- [ ] **Step 5: Run** `npm run test:ci`, `npm run build:e2e && npm run e2e` → PASS. Take desktop (1440×900) and phone (390×844) screenshots with `.claude/skills/impeccable/scripts/impeccable shot` of the running dev server (`npm start`, local backend 8001) and fix any visible overlap or clipping in one batch.
- [ ] **Step 6: Commit** `git commit -m "Replace login page with the Language Atlas landing page"`.

---

### Task 7: Restyle forgot-password, confirm-password and sign-up pages, and a11y and responsive e2e

**Files:**
- Create: `src/ui/pages/container/UserManagement/AuthShell.jsx`, `AuthShell.test.js`, `src/ui/pages/container/UserManagement/AuthPages.test.js`, `e2e/a11y.spec.js`, `e2e/responsive.spec.js`
- Modify: `ForgotPassword.jsx`, `ConfirmForgetPassword.jsx`, `SignUp.jsx`

**Interfaces:**
- Produces: `<AuthShell title subtitle? children />`: full-height forest sheet with `ContourField`, the product name linking to `#/`, and a paper-coloured card (`<main>`) holding the `h1` title and `children`. No behaviour of the three pages changes: same API objects, same validations, same navigation.

- [ ] **Step 1: Write failing tests.** `AuthShell.test.js`: `renders the title as the page heading inside main`; `the product name links back to the landing page`. `AuthPages.test.js` (integration, mocked `fetch`): `ForgotPassword renders its email field and heading` and `ForgotPassword submits the email to the existing endpoint` (assert the URL and body the current code sends; read `ForgotPassword.jsx` first and pin its existing behaviour before changing it); `SignUp renders under the invite route and keeps its fields` (render at `/invite/abc` with `Routes`); `ConfirmForgetPassword renders its password fields`.
- [ ] **Step 2: Write e2e.** `a11y.spec.js` (desktop): for `/#/`, `/#/` with the login sheet open, `/#/forgot-password`, and `/#/invite/abc`, run `new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa"]).analyze()` and expect no violations. `responsive.spec.js` (mobile project): at 360 px wide the page has no horizontal scroll (`document.documentElement.scrollWidth <= window.innerWidth`) on the same four routes; the Log in button and a plot button are visible without scrolling horizontally. Enable the `mobile` project for `login.spec.js` and `landing.spec.js`.
- [ ] **Step 3: Run** `npm run test:ci -- AuthShell AuthPages` → FAIL; implement `AuthShell`, wrap the three pages (replace their local purple styling and `AppInfo` usage; keep handlers untouched).
- [ ] **Step 4: Run** `npm run test:ci`, `npm run build:e2e && npm run e2e` → PASS (fix any axe violation by changing tokens or markup, never by disabling a rule).
- [ ] **Step 5: Commit** `git commit -m "Restyle auth pages with the Atlas shell and add a11y and responsive e2e"`.

---

### Task 8: Finish, docs and pull request

**Files:**
- Modify: `FORK_NOTES.md`, `docs/superpowers/specs/2026-12-16-atlas-landing-design.md` (record the verified Chakma font availability), `README.md` (test and e2e commands)
- Create: `DESIGN.md` and `.impeccable/design.json` (via the documenter)

- [ ] **Step 1: Whole-suite regression run:** `npm run test:ci` and `npm run build:e2e && npm run e2e` → all green; count of tests must be at least the 20 baseline plus every new test.
- [ ] **Step 2: Design finish review.** Capture `.impeccable/review/desktop.png` and `mobile.png` with `.claude/skills/impeccable/scripts/impeccable first-viewport`, run `impeccable detect --json` on the changed files and fix mechanical findings, then spawn `impeccable-finish-reviewer` with the direction contract and the captures (Opus, xhigh per the owner's rule), apply its fix batch, and have it verify. Then run `impeccable-documenter` to write `DESIGN.md` and `.impeccable/design.json`.
- [ ] **Step 3: Update docs.** `FORK_NOTES.md`: new design system, test and CI setup, `REACT_APP_JOIN_EMAIL`, native names to verify, deploy workflows guarded. `README.md`: `npm run test:ci`, `npm run build:e2e && npm run e2e`.
- [ ] **Step 4: Commit** `git commit -m "Document the Atlas design system, tests and CI"`.
- [ ] **Step 5: Push and open the PR.** `git push -u origin feat/atlas-landing`, `gh pr create --base master` with a summary and test evidence. Watch CI with `gh run watch`; fix failures until both `unit` and `e2e` jobs are green. Do not merge: report the green PR to the owner, who merges.
