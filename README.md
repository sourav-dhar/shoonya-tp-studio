<div align="center">

# Shoonya TP Studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
  <img src="docs/assets/readme/hero-light.svg" alt="Shoonya TP Studio: an annotation and dataset platform for the languages of Tripura. A survey grid of language plots, with Kokborok, Chakma and Bishnupriya lettered in their own scripts, and a dotted path traced from written Bengali to the Sylheti and Noakhali dialects." width="100%">
</picture>

<br>

[![CI](https://github.com/sourav-dhar/shoonya-tp-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/sourav-dhar/shoonya-tp-studio/actions/workflows/ci.yml)
![React 18](https://img.shields.io/badge/React-18-0F4C3A?logo=react&logoColor=white)
![MUI 5](https://img.shields.io/badge/MUI-5-0F4C3A?logo=mui&logoColor=white)
![Redux](https://img.shields.io/badge/Redux-4-0A3629?logo=redux&logoColor=white)
![Jest](https://img.shields.io/badge/tests-Jest-0A3629?logo=jest&logoColor=white)
![Playwright](https://img.shields.io/badge/e2e-Playwright-0A3629?logo=playwright&logoColor=white)
![Atlas design](https://img.shields.io/badge/design-Language%20Atlas-E6A532?labelColor=0B1F1A)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-0F4C3A)](LICENSE)

**An annotation and dataset platform for the languages of Tripura, and for Bengali into its dialects.**<br>
A fork of [AI4Bharat's Shoonya](https://github.com/AI4Bharat/Shoonya-Frontend) front end, built for Kokborok and its neighbours.

</div>

## Contents

[What it is](#what-it-is-and-who-its-for) · [Languages](#the-languages) · [Tour](#tour) · [Features](#features-shipped-and-planned) · [Architecture](#architecture) · [Tech stack](#tech-stack) · [Design system](#design-system-language-atlas) · [Quality pipeline](#quality-pipeline) · [Security](#security-highlights) · [Getting started](#getting-started) · [Project structure](#project-structure) · [Roadmap](#roadmap) · [Contributing](#contributing) · [Credits and licence](#credits-and-licence)

## What it is, and who it's for

Shoonya TP Studio is the browser app of a self-hosted platform for building clean, human-checked text datasets in languages that general annotation tools do not serve. Annotators and reviewers work through tasks; project owners set up workspaces, projects and datasets and export the result. The platform's own scope is Kokborok and the other languages of Tripura (Chakma, Mog/Marma, Mizo, Garo, Bishnupriya, Halam, Reang, Jamatia, Noatia, Darlong, Kuki, Orang, Uchai) and, as a major scope item, written Bengali into the Bengali dialects spoken in Tripura.

This repository holds the **front end only**. The API it talks to is a separate project (`shoonya-tp-core`, a fork of AI4Bharat's Shoonya-Backend).

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/readme/pipeline-narrow.svg">
  <img src="docs/assets/readme/pipeline.svg" alt="Annotation pipeline in five stations: Collect, Translate and edit, Review, Super-check, Export. A pulse travels left to right and lights each station. Under the stations: the owner or manager sets up collection and export, an Annotator translates and edits, a Reviewer reviews, a Super Checker does the final check. The app labels project stages Annotation, Review and Supercheck." width="100%">
</picture>

| Who | What they do in the app |
|---|---|
| **Annotators** | Open the tasks assigned to them and label, edit or transcribe in the embedded task screen. |
| **Reviewers** and **Super Checkers** | Check and correct the previous stage's work. |
| **Project owners and workspace managers** | Create workspaces, projects and datasets, invite members, follow progress, and export the finished data as CSV, TSV or JSON. |
| **Contributors and partners** | Read the landing page to see which languages are open and how to ask to join (sign-up is by invitation). |

The roles in the code are Annotator, Reviewer, Super Checker, Workspace Manager, Organization Owner and Admin. The kinds of work named on the landing page are question-answer pairs reviewed and edited, summaries edited, translation pairs collected and checked, and a text audit that flags mixed scripts, digits and junk glyphs. Which task types a project offers comes from the backend's project types; this repository supplies the screens.

A hosted instance exists for the project's own annotators; ask the maintainers if you would like to join one of the languages.

## The languages

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/readme/languages-narrow.svg">
  <img src="docs/assets/readme/languages.svg" alt="A survey sheet of languages. Top: fourteen plots for the languages of Tripura, Kokborok filled vermilion because it has datasets, the others pale because they are open for their first annotators. Kokborok, Chakma and Bishnupriya are lettered in their own scripts. Bottom: written Bengali connected to seven dialect plots: Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh and Dhakaiya." width="100%">
</picture>

The fourteen plots are the landing page's own data (`src/ui/pages/container/Landing/landingData.js`). Kokborok is the one language with datasets today; every other plot is an invitation to be the first annotators. Beside them the page has "Bengali, as Tripura speaks it", with five dialect plots: Khas Bangla, Sylheti, Noakhali, Chittagonian and Cumilla, none with datasets yet. The app's language lists and OCR pickers (`src/utils/LanguageCode.js`) also offer Mymensingh and Dhakaiya, which the page leaves out as dialects of Bangladesh.

| Language | Code | Script lettering on the landing page | Status on the landing page |
|---|---|---|---|
| Kokborok (ককবরক) | `trp` | Bengali script | has datasets |
| Chakma (𑄌𑄋𑄴𑄟𑄳𑄦) | `ccp` | Chakma script | open |
| Bishnupriya (বিষ্ণুপ্রিয়া) | `bpy` | Bengali script | open |
| Mog, Mizo, Garo, Halam, Reang, Jamatia, Noatia, Darlong, Kuki, Orang, Uchai | `rmz`, `lus`, `grt`, `x-…` | Latin name only | open |
| Khas Bangla (Agartala), Sylheti, Noakhali, Chittagonian, Cumilla | `bn-x-agartala`, `syl`, `oak`, `ctg`, `bn-x-cumilla` | Latin name only | open |
| Mymensingh, Dhakaiya | `bn-x-mymensin`, `bn-x-dhakaiya` | not on the landing page | language option only |

> [!NOTE]
> All native-script names, the three on the landing page and the dialect names in the map, are display labels that await review by native speakers (see `FORK_NOTES.md`). For example, Chittagonian is lettered চট্টগ্রামী here; other spellings exist. Codes marked `x-…` or `bn-x-…` are private-use placeholders until proper codes are confirmed.

## Tour

Recorded from a local production build against the repo's mocked API (the same one the end-to-end tests use). Project names and the form input are invented; no real server or user data is shown.

**The sheet.** The page assembles, plots lift on hover, a plot opens its detail card, and the sheet scrolls on into onboarding and the platform description.

<img src="docs/assets/readme/tour-landing.gif" alt="Screen recording of the landing page at desktop width. The forest-green sheet assembles; the pointer opens the Chakma plot, which says it is waiting for its first annotators, then the Kokborok plot, which lists its datasets; the page scrolls down and back up." width="100%">

**Log in.** The login sheet is a drawer over the landing page. After signing in (the mock API accepts any credentials), the app opens the project list. The interior still carries the older styling; restyling it is the Phase 3 plan below.

<img src="docs/assets/readme/tour-login.gif" alt="Screen recording: the Log in button opens a drawer, an invented e-mail address and a password are typed, and after signing in the project list appears with four invented projects." width="100%">

**Join and sign up.** Sign-up is by invitation: the Join panel says so, and an invite link opens a sign-up form with inline, plain-language errors.

<img src="docs/assets/readme/tour-signup.gif" alt="Screen recording: the Join a language panel explains that sign-up is by invitation and is closed; the invite sign-up form is opened, an empty submit shows field errors, and mismatched passwords show a matching error." width="100%">

**On a phone.** The same sheet at 360 px: no sideways scrolling, plots in a three-column field, the detail card pinned in view, and the login sheet full width.

<div align="center">
<img src="docs/assets/readme/tour-mobile.gif" alt="Screen recording of the landing page at 360 pixels wide: the page scrolls, the Chakma plot is tapped and its detail card opens, the page scrolls back, and the Log in button opens a full-width login sheet." width="300">
</div>

## Features: shipped and planned

| Area | Feature | Status |
|---|---|---|
| Public pages | Language Atlas landing page: fourteen language plots and five Bengali dialect plots, detail cards, onboarding, platform summary | Shipped |
| Public pages | Login sheet, invitation-only Join panel, invite sign-up, forgot and confirm password | Shipped |
| App | Projects, workspaces, organisation, datasets, analytics, admin dashboard, profile and change password | Shipped (older styling) |
| Tasks | Embedded Label Studio front end for annotation, review, super-check and all-tasks screens | Shipped |
| Tasks | Audio transcription screens (annotate, review, super-check, all) and an OCR table screen | Shipped |
| Languages | Kokborok, thirteen other Tripura languages and seven Bengali dialects in the language lists and OCR pickers | Shipped |
| Data | Export a project as CSV, TSV or JSON | Shipped |
| Safety | Stored-XSS hardening, a Content-Security-Policy-ready build, session expiry handling, a privacy guard | Shipped |
| Quality | Jest, Playwright (desktop and 360 px phone), axe accessibility checks, a run under a strict `script-src` policy | Shipped |
| Design | Language Atlas tokens, self-hosted fonts, applied to the landing and auth pages | Shipped |
| Design | Restyle of the whole logged-in interior to the Atlas tokens (Phase 3) | **Planned** |
| Annotation | Restyle of the annotation screens, Label Studio, audio and OCR (Phases 4 and 5) | **Planned** |
| Annotation | Configurable annotation schemas: owners define their own questions per project | **Planned** |
| Datasets | Hugging Face Hub import and export (owner-triggered, private first) | **Planned** |
| Speech | `/voice` dictation into text fields, starting with Bengali | **Planned** |
| Assist | Translation-memory suggestions while editing | **Planned** |
| Review | Text-to-speech read-back for reviewers | **Planned** |
| Integrations | A read-only MCP server over project and dataset data | **Planned** |
| Mobile | Offline-capable mobile web app (PWA) | **Planned** |
| Datasets | Bengali dialect datasets (Khas Bangla, Sylheti, Noakhali and the rest) | **Planned** |

## Architecture

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/readme/architecture-narrow.svg">
  <img src="docs/assets/readme/architecture.svg" alt="Architecture. A browser panel holds React 18 with MUI 5 and Redux, a hash router, the Language Atlas pages, the app interior, the vendored Label Studio front end for task screens, and request guards, built and tested to run under a strict script-src self Content-Security-Policy. It calls a separate Django REST API, shoonya-tp-core, over HTTPS with a JWT header. A dashed box lists the AI4Bharat services still called from the browser and the calls that are blocked." width="100%">
</picture>

- The app is a Create React App build: static files that any file server can host. Routes use `HashRouter`, so they look like `/#/projects`.
- The API address is fixed at build time by `REACT_APP_BASE_URL` (default `http://localhost:8000`, `src/config/config.js`). Requests carry the access token in an `Authorization: JWT …` header.
- Task screens embed a vendored Label Studio build (`src/ui/pages/container/Label-Studio/lsf-build`). The label configurations come from the backend; this repo supplies the surrounding screens and a few config generators (`src/utils/LabelConfig/`).
- Nothing an annotator types and no task text goes to AI4Bharat's servers. Phonetic typing (Roman letters to Bengali or Hindi) runs in the browser (`src/utils/phonetic/`; Bengali rules: jsAvroPhonetic, MPL 1.1). The glossary (it would send a task's source text) and the logging of typing sessions are blocked (`src/utils/privacyGuard.js`; details in `FORK_NOTES.md`).

## Tech stack

| Layer | Used |
|---|---|
| UI | React 18, MUI 5 (MUI 4 icons remain only in the CL-transcription screen until phase 4-5), `mui-datatables`, Recharts and Chart.js |
| State and routing | Redux with `redux-thunk` and `redux-persist`, React Router 6 (`HashRouter`), axios |
| Annotation | `@heartexlabs/label-studio` and a vendored Label Studio build, wavesurfer.js for audio |
| Fonts | Fontsource, self-hosted: Bricolage Grotesque, Anek Bangla, Noto Sans Chakma, Roboto |
| Build | Create React App (`react-scripts` 5) |
| Tests | Jest and Testing Library, Playwright, `@axe-core/playwright` |
| CI | GitHub Actions, Node 22 |

## Design system: Language Atlas

The landing page and the auth pages are one survey sheet: a forest-green ground, contour rings, ochre grid-reference ticks, and one plot per language, filled vermilion when it has data. The system lives in `DESIGN.md`; the values are in `src/ui/theme/tokens.js` and are mirrored as CSS custom properties, with `tokens.test.js` failing if they drift or if a documented text pairing drops below its WCAG minimum.

<img src="docs/assets/readme/design-palette.svg" alt="Eight palette swatches: Forest Sheet 0F4C3A, Deep Forest 0A3629, Contour Green 2FA37A, Ochre E6A532, Vermilion E4572E, Water Tint BFE3E0, Paper E9F4F2 and Ink 0B1F1A, each with its role." width="100%">

| Role | Face | Where |
|---|---|---|
| Display and labels | Bricolage Grotesque Variable, weight 700 to 800 | the headline, plot lettering, buttons |
| Reading text | Roboto, 400 | body copy and the lede |
| Bengali script | Anek Bangla Variable | Bengali, and Kokborok written in Bengali script (`trp-Beng`) |
| Chakma script | Noto Sans Chakma | Chakma lettering (`ccp-Cakm`) |

All four are self-hosted; the landing and sign-in pages request no third-party font. Rules worth knowing: colour carries meaning (vermilion is a territory with data, water tint is open, ochre is "for you"), a native name is lettered larger than its Latin name with its own `lang` tag, shadows are blurred lifts, and every animation is gated on `prefers-reduced-motion`. The README's own graphics follow the same palette; they use a system font stack because external fonts do not load inside images on GitHub.

## Quality pipeline

<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/readme/quality-narrow.svg">
  <img src="docs/assets/readme/quality.svg" alt="Four gates before a change merges. A pulse passes through ESLint with security rules as errors, Jest unit and integration tests, Playwright end-to-end tests on a production build with a mocked API, and a run under a strict script-src self policy, and ends in a check mark. The first gate is the lint job, the second the unit job and the last two the e2e-mocked job of the CI workflow." width="100%">
</picture>

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every pull request and every push to `master`, on Node 22, with read-only permissions and `npm ci --legacy-peer-deps`:

- **`lint`**: `eslint --quiet` over `src/`, which reports every error-level rule, so the security rules below fail the job; then a ratchet: no file may gain an ESLint problem of any rule (counted per file and per rule against `scripts/lint/eslint-baseline.json`), nor a new `eslint-disable` of a security rule.
- **`unit`**: `npm run test:ci` (Jest, a few hundred tests in a few dozen suites), the Node tests of the CI scripts
  (`npm run test:scripts`), a coverage floor (lines, statements, functions and branches may not fall more than 0.2
  points below the recorded measurement), on pull requests a check that the tests pinned before a change also pass on
  the unchanged code, and a test-count ratchet: the Jest test count may not fall and the skipped count may not rise
  compared with what the base commit's `master` run measured (nothing is committed; the Playwright counts per project
  are checked the same way in `e2e-mocked` and `e2e-real`; the projects CI runs and counts are `config.pwProjects`
  and `config.pwRealProjects` in `package.json`).
- **`build`**: the production bundle, uploaded as an artifact, and a gzip budget for the main script, all scripts and
  all styles (`scripts/bundle/budget.json`).
- **`build-e2e`**: builds with `npm run build:e2e` (a mock API host, so no backend is needed) for the end-to-end job.
- **`e2e-mocked`**: runs the Playwright `desktop`, `mobile` (360 × 740) and `csp` projects in one run (the `csp` project serves the same build behind a strict `script-src 'self'` policy). It fails if `build-e2e` did not succeed, retries a failing test once, and fails a pull request on a test that passed only on retry in a spec file the pull request changed. The suites cover the landing page, login, responsive layout, axe accessibility (WCAG 2 A and AA), XSS, privacy, session expiry, fonts and the audio screens.

## Security highlights

What the code does today (no secrets, no deployment details):

- **Escaped task data.** The conversation label-config generators XML-escape every value they emit (`src/utils/LabelConfig/xmlEscape.js`). Dataset metadata is shown through `SafeJsonTable`, which renders React text nodes instead of raw HTML.
- **Safe URLs.** Links taken from task data open only through `openSafeUrl` (`src/utils/safeUrl.js`), which allows `http` and `https` only. The batch-number field parses digits, commas and ranges instead of calling `new Function`.
- **Unsafe sinks are lint errors.** ESLint rules make `eval`, `new Function`, `javascript:` URLs, `react/no-danger`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` errors, and the CI lint step fails on them (the vendored Label Studio build and test files are excluded). `src/securitySinks.test.js` fails if any of those rules is switched off, if the exclusions widen, or if `react-json-to-html` (which renders raw HTML) is imported again.
- **Tested under a strict Content-Security-Policy.** The production build is exercised under `script-src 'self'` with no `unsafe-inline` and no `unsafe-eval`. `e2e/csp.spec.js` walks the public pages, the main signed-in pages and the Label Studio task screens and fails on any violation, console CSP error or page error. The deployment enforces the base directives, and the script policy is being rolled out. `src/utils/regeneratorGlobal.js` exists so the vendored bundle does not need `eval`.
- **Expired sessions end cleanly.** Any 401 from the API clears the stored session and returns to the landing page with a notice (`src/utils/sessionExpiry.js`); failed sign-ins cannot loop.
- **Privacy guard.** Calls that would send typing sessions, or anything to AI4Bharat's glossary service, are stopped in the browser (`src/utils/privacyGuard.js`).

## Getting started

You need Node 22 and npm. The API is a separate service: point the app at one with `REACT_APP_BASE_URL`, or use the mocked API the tests use.

```bash
git clone https://github.com/sourav-dhar/shoonya-tp-studio.git
cd shoonya-tp-studio
npm ci --legacy-peer-deps            # the lock file was made with --legacy-peer-deps

REACT_APP_BASE_URL=http://localhost:8000 npm start    # dev server on http://localhost:3000
npm run build                                          # production build in build/
```

Put local settings in `.env.local` (git-ignored). `REACT_APP_JOIN_EMAIL`, a bare address with no `mailto:`, controls the contact link in the Join panel; without it the panel says the address is not set up yet.

Tests:

```bash
npm run test:ci                                        # Jest unit and integration tests
npx playwright install chromium                        # first time only
npm run build:e2e && npx playwright test --project=desktop --project=mobile   # as CI does, against a mocked API
npm run e2e:csp                                        # the same build behind a strict script-src policy
```

## Project structure

```text
src/
├── index.js               entry: providers, privacy guard, session-expiry handlers
├── web.route.js           the HashRouter route table
├── config/                API base URL and endpoints, dropdown values, localisation
├── redux/                 store, reducers, actions/api (one class per endpoint)
├── utils/                 LanguageCode, privacyGuard, sessionExpiry, safeUrl, LabelConfig/ …
└── ui/
    ├── Layout.js          shell for the logged-in pages
    ├── theme/             tokens.js (Atlas), theme.js, fonts.js
    └── pages/
        ├── component/     shared pieces: common/, Tabs/, Project/, Workspace/, Organization/ …
        └── container/     Landing/, UserManagement/, Project/, Workspace/, Dataset/, Organization/,
                           Progress/, Admin/, Label-Studio/, CL-Transcription/, Transliteration/, Glossary/
e2e/                       Playwright specs and the mock API (support/)
docs/                      handoff notes, Phase 3 design, README assets
.github/workflows/         ci.yml
```

Other files to read first: `PRODUCT.md` (who it is for), `DESIGN.md` (the design system), `FORK_NOTES.md` (every change from upstream, privacy and security notes).

## Roadmap

Everything here is **planned**; none of it is in the app today.

1. **Phase 3: restyle the logged-in interior** (shell and navigation, profile, projects, workspaces, organisation, admin, datasets, analytics) to the Atlas tokens without changing behaviour. Behaviour is pinned by tests first, then restyled in small stages. The annotation screens follow in Phases 4 and 5. Design: `docs/superpowers/specs/2026-12-18-phase3-design.md`.
2. **Configurable annotation schemas.** Project owners define their own questions per project (single choice, multiple choice, rating, free text, span labels, and ranking where supported) with custom options and codes, so different data kinds get different annotation forms: for example, web-text quality filtering as keep or drop with reasons, or translation as correct or not, how correct, and an edit.
3. **Hugging Face Hub import and export.** Import: pick a Hub dataset, map its columns to fields, import as tasks. Export: publish approved annotations to the Hub with a generated dataset card, private first, triggered by the owner.
4. **`/voice` dictation**, so annotators can speak instead of type, starting with Bengali.
5. **Translation-memory suggestions** while editing, drawn from previously approved translations.
6. **Text-to-speech read-back** so reviewers can listen to a segment.
7. **A read-only MCP server** exposing project and dataset information to assistants, with narrow scopes.
8. **An offline-capable mobile web app (PWA)** for annotating on a phone with a poor connection.
9. **Bengali dialect datasets**: Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh and Dhakaiya, built with native speakers, each mapped from written Bengali.

## Contributing

1. Branch from `master`, one task per branch (`docs/…`, `fix/…`, `feature/…`), and open a pull request. Never push to `master` directly.
2. Tests are required: add or update Jest and Playwright tests with the change, and run `npm run test:ci` and the e2e suites before you push. CI must be green.
3. Commit subjects start with a type: `test:`, `style:`, `fix:`, `ci:`, `docs:` or `chore:`. Stage files by name rather than `git add -A`.
4. When restyling an existing screen, commit tests that pin its current behaviour first and keep them unchanged through the restyle; fix logic bugs in separate `fix:` commits with their own tests. The full procedure is in `docs/handoff/README.md`.
5. This is a fork: when you use the `gh` CLI, pass `--repo sourav-dhar/shoonya-tp-studio` explicitly, because a bare `gh` can resolve to the AI4Bharat upstream.
6. This repository is public. Never commit server addresses or host names, e-mail addresses, keys, tokens or passwords. Test data uses reserved example domains such as `.invalid`.

## Credits and licence

- **AI4Bharat.** This project is a fork of [AI4Bharat/Shoonya-Frontend](https://github.com/AI4Bharat/Shoonya-Frontend), part of [Shoonya](https://github.com/AI4Bharat/Shoonya), an open-source annotation platform by AI4Bharat. The architecture, the task screens and a large part of the code are theirs. Upstream changes are merged in periodically; every difference is listed in `FORK_NOTES.md`.
- **Label Studio.** The task screens embed the Label Studio front end by Heartex (`@heartexlabs/label-studio`, Apache-2.0 in its package metadata).
- **MUI** (MIT) and the other open-source packages listed in `package.json`.
- **Fonts.** Bricolage Grotesque, Anek Bangla, Noto Sans Chakma and Roboto, served by [Fontsource](https://fontsource.org), each under the SIL Open Font License 1.1.
- **The communities.** The languages on the sheet belong to the Kokborok and other communities of Tripura; the datasets are meant to serve them.

**Licence.** MIT, see [`LICENSE`](LICENSE). The file keeps the upstream copyright notice ("Copyright (c) 2021 ULCA (Project Sunbird)"), copied from the umbrella [AI4Bharat/Shoonya](https://github.com/AI4Bharat/Shoonya/blob/master/LICENSE) repository, which includes the front end as a submodule. AI4Bharat's `Shoonya-Frontend` repository itself carries no licence file; `FORK_NOTES.md` records that this fork follows the umbrella's MIT licence.
