# Shoonya TP Studio (fork notes)

Shoonya TP Studio is a fork of [AI4Bharat/Shoonya-Frontend](https://github.com/AI4Bharat/Shoonya-Frontend) (MIT licence, original copyright retained), customised for the
languages of Tripura. Keep `upstream` as the AI4Bharat repo and merge from it periodically.

## Changes vs upstream
- **API URL is configurable**: `src/config/config.js` reads `REACT_APP_BASE_URL` (default
  `http://localhost:8000`) instead of the hardcoded AI4Bharat backend. Put it in `.env.local` (gitignored).
- **Kokborok** (`trp`) added to `src/utils/LanguageCode.js` and to the OCR language pickers in
  `LSF.jsx`, `ReviewLSF.jsx`, `SuperCheckerLSF.jsx` and `AllTaskLSF.jsx`.
- **Tripura languages** added alongside Kokborok in `LanguageCode.js` and the OCR pickers. Codes are ISO 639-3 for
  Chakma (`ccp`), Mog/Marma (`rmz`), Mizo (`lus`), Garo (`grt`), Bishnupriya (`bpy`); the rest use private-use
  `x-<name>` placeholders until proper codes are confirmed (they matter for ASR/glossary integrations only).
- **Bengali dialects** (written-Bengali to dialect datasets) added to `LanguageCode.js` and the four OCR pickers: Khas Bangla
  (`bn-x-agartala`, shown as "Khas Bangla (Agartala)" in the pickers), Sylheti (`syl`), Noakhali (`oak`, shown as "Noakhali
  (Noakhailla)"), Chittagonian (`ctg`), Cumilla (`bn-x-cumilla`), Mymensingh (`bn-x-mymensin`), Dhakaiya (`bn-x-dhakaiya`).
  `syl`, `oak` and `ctg` are ISO 639-3; the rest are private-use extensions of `bn` (a private-use subtag is at most 8 characters, hence `mymensin`). In `LanguageCode.js` the `label` is the stored
  value (`Khas Bangla`, `Noakhali`) because dataset creation sends it to the backend and the transcription panel compares it with
  the project's stored language. The landing page is not changed here.

## Privacy: what leaves the browser for AI4Bharat's servers
- **Blocked** (`src/utils/privacyGuard.js`, installed in `src/index.js`; tests in `privacyGuard.test.js` and
  `e2e/privacy.spec.js`):
  - Anything sent to `*.shoonya.ai4bharat.org`. The bundled `@ai4bharat/indic-transliterate` library POSTs a log of
    the typing session (the whole text of the input box, the language, the selection steps) to
    `https://backend.shoonya.ai4bharat.org/logs/transliteration_selection/`, with no switch to turn it off. The call
    is answered locally with an empty success, so the suggestion UI behaves exactly as before. The vendored Label Studio
    page no longer preconnects to that host either.
  - The glossary calls that publish what the annotator types: `.../glossary/create` and `.../suggest` on
    `glossary-api.ai4bharat.org` (the Add / Suggest-an-edit actions now fail with a plain "turned off" message).
- **Still sent** (by design, owner decision): transliteration suggestion lookups send the Latin text of the word being
  typed to `https://xlit-api.ai4bharat.org/tl/<lang>/<word>` when a component uses the library's default API
  (and the supported-language list is fetched from `xlit-api.ai4bharat.org/languages`). Components that pass
  `customApiURL={BASE_URL_AUTO}/tasks/xlit-api/generic/transliteration/` call our own backend, which has no such
  route, so they get no suggestions; point `customApiURL` at `https://xlit-api.ai4bharat.org/tl/` to use AI4Bharat's service.
- **Still sent, read-only glossary lookups** on `glossary-api.ai4bharat.org`: the domain list, votes (`review`:
  the item hash and +1/-1) and `sentence/phrases/search`, which sends the task's **source text**
  (`inputs: [taskData.data.input_text]` and the target language) when the glossary panel is opened on a translation
  task. That is dataset text, not text typed by the annotator, so it was left in place; remove the call in
  `Glossary.jsx` if the dataset is confidential. These requests used to carry our `Authorization: JWT ...` header to
  AI4Bharat's host; the header was removed.
- Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) are still requested by the vendored Label Studio build
  and by `@ai4bharat/indic-transliterate` (the visitor's IP address and browser only).

- **Expired sessions**: the backend's access token lasts one day and there is no refresh route. Any 401 from our API
  (redux API layer, other direct axios calls, the Label Studio axios instance, raw `fetch`) now ends the session like
  "Log out" (`src/utils/sessionExpiry.js`, installed in `src/index.js`): tokens and other stored session keys are
  cleared, the redux store is reset and the visitor goes to the landing page (`/#/`) with a "Your session expired,
  please log in again." notice. Sign-in, password-reset and invite calls and other hosts' 401s are ignored, and nothing
  happens when nobody is signed in, so a failed login cannot loop. The `LOGOUT` constant was missing from
  `redux/constants.js`, so `Logout()` never reset the store; it is defined now. The Label Studio instance no longer
  calls the nonexistent `users/auth/jwt/verify` and `refresh` routes.

## Still pointing at AI4Bharat
- Glossary features call `https://glossary-api.ai4bharat.org` (`src/redux/actions/api/Glossary/*`).

## Design system: Language Atlas
- The landing page (`/`) and the three auth pages (forgot password, confirm password, sign up) use the
  Language Atlas: one deep-forest "survey sheet" with ticked margins, contour lines, ochre labels and vermilion
  territories. Direction contract: `.impeccable/surfaces/src-ui-pages-container-usermanagement-login-jsx.md`;
  product context: `PRODUCT.md`.
- **Tokens** live in `src/ui/theme/tokens.js` (colour, field colours, focus ring, radii, spacing, motion, and
  `pairs`, every foreground/background combination with its WCAG minimum). `src/index.css` mirrors the colours and
  fonts as CSS custom properties; `tokens.test.js` fails if the two drift or a pair stops passing. `paper` is a
  cool pale-water light for working surfaces; the page itself is always the forest sheet.
- **Fonts** are self-hosted through Fontsource (`src/ui/theme/fonts.js`): Bricolage Grotesque (display and
  labels), Anek Bangla (Bengali script, used for Kokborok in Bengali), Noto Sans Chakma, and Roboto for body text.
  Roboto, Poppins and Rowdies stay self-hosted only because legacy files still name them (to be migrated to the tokens in phases 3 to 5).
- **Native names to verify with native speakers** (`src/ui/pages/container/Landing/landingData.js`): Kokborok
  (ককবরক), Bishnupriya (বিষ্ণুপ্রিয়া) and Chakma (𑄌𑄋𑄴𑄟𑄳𑄦). Other languages show only their Latin name. The counts
  on the page are static data in the same file (the real Kokborok figures), not fetched.
- **`REACT_APP_JOIN_EMAIL` is a deploy prerequisite.** Set it to a BARE address (for example
  `team@example.org`, never `mailto:team@example.org`); the Join panel builds the `mailto:` link itself. Unset, the
  panel says the contact address is not set up yet and shows no link.

### Global side effects on the not-yet-restyled interior
The theme and `index.css` apply app-wide, so the interior changes a little even though its pages are untouched:
- A global `:focus-visible` two-ring focus indicator (ochre outer ring, ink inner ring) and the MUI `ButtonBase`
  focus override.
- `body` background is `paper` (the cool pale light); `::selection` is ochre, and input carets are forest.
- `palette.primary` is forest (`#0F4C3A`), but 11 interior files (at last count) still hard-code the old `#2C2799`.
- `palette.error.main` is `#C62828` (the default `#d32f2f` is 4.48:1 on paper); outlined-input borders and
  placeholder colours come from `tokens.field` (the defaults failed WCAG AA).
- The page scrollbar is themed only while the landing or an auth page is mounted (`html.atlas-sheet`).

### Google Fonts requests that remain
The app's own fonts are self-hosted, but two third-party sources still contact Google Fonts at runtime: the vendored
Label Studio build (`src/ui/pages/container/Label-Studio/lsf-build/index.html`) and
`@ai4bharat/indic-transliterate`, which injects a `fonts.googleapis.com` link when it loads.

### Phases not done yet
Phases 3 to 6 of the whole-app redesign are separate designs and are not started: the navigation shell, profile,
project, workspace, dataset and annotation screens (phases 3 to 5), and the final phase 6 (migrating the remaining
hard-coded colours and fonts to the tokens, then DESIGN.md).

## Security: stored XSS and the Content-Security-Policy
- **Escaped task data**: the Conversation label config generators (`src/utils/LabelConfig/`) XML-escape every
  value they put into the Label Studio config (`xmlEscape.js`). Dataset metadata is rendered by
  `SafeJsonTable` (React text nodes) instead of `react-json-to-html`'s raw HTML. URLs taken from task data
  (`image_url`) are opened only through `openSafeUrl` (`src/utils/safeUrl.js`, http(s) only). The batch-number
  field uses `parseBatchNumbers` (digits, commas, ranges) instead of `new Function`.
- `src/securitySinks.test.js` fails if `dangerouslySetInnerHTML`, `react-json-to-html`, `new Function`, `eval(` or an
  unreviewed `innerHTML =` / `window.open(` appears in `src/` (the vendored `lsf-build` is excluded).
- **The build runs under `script-src 'self'`** (no `'unsafe-inline'`, no `'unsafe-eval'`): `e2e/csp.spec.js` serves
  `build/` through `e2e/support/cspServer.js` with the policy in `e2e/support/csp.js` and fails on any violation,
  console CSP error or page error on the public pages, the interior pages and every Label Studio task screen.
  Run it with `npm run build:e2e && npm run e2e:csp`. Keep `e2e/support/csp.js` in step with the Caddyfile.
- `src/utils/regeneratorGlobal.js` exists because the vendored Label Studio bundle's regenerator-runtime calls
  `Function()` in strict mode, which a policy without `'unsafe-eval'` turns into an EvalError that kills the
  annotation screens. Do not remove it, and keep it the first import of `src/index.js`.

## Run
`npm i --force && REACT_APP_BASE_URL=http://localhost:8001 PORT=3100 npm start`

## Tests and CI
- `npm run test:ci` runs the Jest suites; `npm run build:e2e && npm run e2e` builds against a mock API host
  (`http://api.test`) and runs the Playwright suite in `e2e/` (functional, responsive and axe accessibility checks)
  with no backend. First time on a machine: `npx playwright install chromium`.
- `.github/workflows/ci.yml` runs on every pull request and push to `master`, on Node 22 (the axe-core
  Playwright package needs Node >= 22.12), on a pinned `ubuntu-26.04` runner, with read-only permissions and a time
  limit per job. It installs with `npm ci --legacy-peer-deps` against the committed `package-lock.json`;
  regenerate the lock with `npm install --legacy-peer-deps`. The jobs: `lint` (the security rules as errors, and a
  per-file, per-rule ESLint ratchet), `unit` (Jest with a coverage floor, the CI script tests, the test-count ratchet
  and, on pull requests, the characterization check), `build` (the production bundle and its gzip budget),
  `build-e2e` and `e2e-mocked` (the Playwright `desktop`, `mobile` and `csp` projects; `e2e-mocked` fails when
  `build-e2e` fails, retries once and reports flaky tests). The build jobs run with
  `CI: false` and without the CRA ESLint plugin for that step only: CRA treats ESLint warnings as errors when
  `CI=true`, and the inherited code base has many warnings. The ratchet baselines live in
  `scripts/lint/eslint-baseline.json` (`npm run lint:baseline`); test counts are not committed, each
  pull request is compared with what its base commit's `master` run measured. `docs/handoff/TESTING.md` has the rules.
- The three upstream Azure deploy workflows (`build-release-*.yaml`) were deleted: they only ran on `AI4Bharat/Shoonya-Frontend`.
