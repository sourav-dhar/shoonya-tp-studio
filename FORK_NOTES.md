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
  typed to `https://xlit-api.ai4bharat.org/tl/<lang>/<word>`. See "Transliteration suggestions" below for how, and
  which languages. The access token, cookies and any other header are never sent there.
- **Still sent, read-only glossary lookups** on `glossary-api.ai4bharat.org`: the domain list, votes (`review`:
  the item hash and +1/-1) and `sentence/phrases/search`, which sends the task's **source text**
  (`inputs: [taskData.data.input_text]` and the target language) when the glossary panel is opened on a translation
  task. That is dataset text, not text typed by the annotator, so it was left in place; remove the call in
  `Glossary.jsx` if the dataset is confidential. These requests used to carry our `Authorization: JWT ...` header to
  AI4Bharat's host; the header was removed.
- Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) are still requested by the vendored Label Studio build
  (the visitor's IP address and browser only). `@ai4bharat/indic-transliterate` used to inject a `fonts.googleapis.com`
  link too; it no longer does, because `XlitInput` gives it the language list locally (none of the 21 names a web font).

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
- Transliteration suggestions call `https://xlit-api.ai4bharat.org/tl/` (overridable, see below).

## Transliteration suggestions
Typing Latin letters in a transliteration input offers native-script suggestions (space or a click inserts one).
- **One component**: every input is `src/ui/pages/component/common/XlitInput.jsx` (a test fails if any file renders the
  library's `IndicTransliterate` directly, or passes the access token as `apiKey`). It takes the app's language (a code
  such as `trp` or a label such as `Kokborok`) and picks the service language; a language with no mapping renders a plain
  input: no request, no `/languages` call.
- **One URL**: `src/utils/xlit/xlitConfig.js`. Default `https://xlit-api.ai4bharat.org/tl/`; override at build time with
  `REACT_APP_XLIT_API_URL` (http(s), no credentials or query; a trailing slash is added). The CSP `connect-src` must
  allow that host (the live Caddy policy already has `xlit-api.ai4bharat.org`; add the host of an override).
- **Contract** (AI4Bharat IndicXlit server): `GET <URL><lang>/<word>` answers
  `{ "success": true, "result": ["sugg1", ...], "input": "...", "at": "..." }`; on an unsupported language or an error
  `result` is `""` and `error` says why. The server rate-limits to 5 requests per second per address.
  `GET <host>/languages` lists the supported languages (the app ships that list in
  `Transliteration/languages.js` and seeds the library's cache with it, so the call is never made and no Google Font is
  injected).
- **Transport** (`src/utils/xlit/xlitTransport.js`, installed by the privacy guard so it applies to the library's own
  `fetch`): bare GET only (no headers at all, `credentials: omit`, `no-referrer`), one request per pause in typing
  (120 ms debounce, the previous word's request is cancelled), 4 s timeout, and a 30 s pause after 3 failures in a row
  (service down or rate limiting). Any failure just means "no suggestions": typing and saving are never blocked and no
  dialog is shown. The library's own usage logging to `backend.shoonya.ai4bharat.org` stays blocked.
- **Language mapping** (`src/utils/xlit/xlitLanguages.js`; a test fails if a language in `LanguageCode.js` is missing):

  | App language | Suggestions |
  |---|---|
  | `as bn brx gom gu hi kn ks mai ml mni mr ne or pa sa sd si ta te ur` (the 21 the service documents; Manipuri is Meetei Mayek) | same code |
  | Kokborok `trp`, Bishnupriya `bpy`, Reang `x-reang`, Jamatia `x-jamatia`, Noatia `x-noatia`, Uchai `x-uchai`, Halam `x-halam`, Orang `x-orang` (Bengali script) | Bengali `bn` |
  | Chakma `ccp` (Chakma script), Mog `rmz` (Burmese script), Mizo `lus`, Garo `grt`, Darlong `x-darlong`, Kuki `x-kuki` (Latin), English `en` | none, plain typing |
  | Dogri `doi`, Santali `sat` | none for now: in newer AI4Bharat server code, not in the documented 21; enable after checking the live `/languages` |

  The scripts in this table should be confirmed with native speakers (Halam and Orang are the least certain; change
  the arrays in `xlitLanguages.js`). The standalone
  transliteration page (`/#/transliteration/`) also lists the Bengali-script Tripura languages.
- **Availability warning**: when this was written (18 Dec 2026) `xlit-api.ai4bharat.org` did not resolve in DNS
  (NXDOMAIN), so no suggestions appear until `REACT_APP_XLIT_API_URL` points at a live instance (for example a
  self-hosted `ai4bharat-transliteration` server, which has these routes). The failure is silent by design.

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
The app's own fonts are self-hosted, but the vendored Label Studio build
(`src/ui/pages/container/Label-Studio/lsf-build/index.html`) still contacts Google Fonts at runtime.

### Phases not done yet
Phases 3 to 6 of the whole-app redesign are separate designs and are not started: the navigation shell, profile,
project, workspace, dataset and annotation screens (phases 3 to 5), and the final phase 6 (migrating the remaining
hard-coded colours and fonts to the tokens, then DESIGN.md).

## Run
`npm i --force && REACT_APP_BASE_URL=http://localhost:8001 PORT=3100 npm start`

## Tests and CI
- `npm run test:ci` runs the Jest suites; `npm run build:e2e && npm run e2e` builds against a mock API host
  (`http://api.test`) and runs the Playwright suite in `e2e/` (functional, responsive and axe accessibility checks)
  with no backend. First time on a machine: `npx playwright install chromium`.
- `.github/workflows/ci.yml` runs both on every pull request and push to `master`, on Node 22 (the axe-core
  Playwright package needs Node >= 22.12), with read-only permissions. It installs with
  `npm ci --legacy-peer-deps` against the committed `package-lock.json`; regenerate the lock with
  `npm install --legacy-peer-deps`. The e2e job builds with `CI: false` for that step only: CRA treats ESLint
  warnings as errors when `CI=true`, and the inherited code base has many warnings.
- The three Azure deploy workflows only run on `AI4Bharat/Shoonya-Frontend`, so they stay inert on this fork.
