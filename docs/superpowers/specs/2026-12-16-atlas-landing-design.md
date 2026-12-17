# Atlas landing page and design foundation (phases 1 and 2)

Status: approved by the project owner on 2026-12-16. Scope here is phases 1 and 2 of the whole-app redesign; phases 3 to 6 are separate designs.

## Intent and why

Shoonya TP Studio is a self-hosted annotation platform for Kokborok and the other Tripura languages. Its first page today is a plain login form. Three audiences reach it: invited annotators (log in fast), contributors and community (understand the mission, ask to join a language), and researchers and funders (see what the platform does). The redesign gives the product a distinct identity, the **Language Atlas**: one survey sheet of Tripura's languages in which every language is a territory that fills in as people annotate it. See `PRODUCT.md` and `.impeccable/surfaces/src-ui-pages-container-usermanagement-login-jsx.md` (the direction contract) for product truth and the chosen world.

## Goals

1. A design-token layer in `src/ui/theme/theme.js` (colour, type, radii, spacing, focus, motion) that every later phase builds on, applied to both MUI 5 and the legacy MUI 4 components.
2. Self-hosted fonts (no Google Fonts requests) that render Bengali and Latin correctly.
3. A new landing page at `/` (hash route): masthead with Log in, headline over contour rings, the 14-language plot field with Kokborok filled from real counts, "Join a language", and numbered onboarding steps.
4. Login, forgot-password, confirm-password and sign-up pages restyled to the same system; their behaviour and API calls unchanged.
5. A test and CI safety net: unit, integration and end-to-end tests, a CI workflow that must be green before merge, and the existing regression tests kept green.

## Non-goals

- Navigation shell, profile, project, workspace, dataset and annotation screens (phases 3 to 5).
- Any backend change. No new API calls; no fetched language counts.
- A new product name or logo. "Shoonya" stays.
- A self-signup flow. Sign-up remains invite-only.

## Anti-goals

- A generic headline-over-screenshot SaaS hero.
- Decoration that hurts reading speed or contrast, on the landing page or later in task screens.
- Invented testimonials, partners or numbers. Only the real Kokborok figures (2,514 question-answer items, 4,210 word pairs) are shown as data, labelled as the current dataset.
- Breaking login: the same credentials flow, redirects and snackbars as today.

## Constraints

- Stack fixed: React 18 (create-react-app), MUI 5 plus legacy `@material-ui/core`, `@mui/styles`, Redux, HashRouter. Node 26 locally.
- `package-lock.json` is tracked in git (the earlier note that it was gitignored was wrong). It is regenerated with `npm install --legacy-peer-deps`, and CI installs with `npm ci --legacy-peer-deps` on Node 22 so it matches what was validated.
- The app is a hash-router SPA; the landing page is the `/` route inside the hash.
- Accessibility: WCAG AA contrast, visible focus, keyboard-operable plots, `prefers-reduced-motion` respected, usable at 360 px wide.
- Existing deploy workflows target AI4Bharat's Azure and cannot run on the fork.

## Approaches considered

1. **Token layer plus global overrides (chosen).** Define tokens once in the MUI theme and a small global stylesheet, then restyle pages on top. Later phases inherit it with little per-file work. Trade-off: legacy MUI 4 components need a parallel theme.
2. **Restyle each page individually.** Fastest for one page, but about 200 files make it inconsistent and expensive to maintain.
3. **Replace MUI with a new component library.** Cleanest result, but a rewrite of the whole app; far out of scope.

The owner picked the Language Atlas direction from a seven-way decision page (alternatives: Handloom Weave, Massin Stage Page, Oscilloscope Signal Bench, and the category-standard SaaS landing).

## Decisions

- Working surfaces light and calm; deep green for the landing sheet and (later) navigation chrome; ochre and vermilion for status and territory fill. Exact hex values are resolved in the build and recorded in `DESIGN.md` at the end.
- Language labels set in their own script (Bengali script for Kokborok-in-Bengali and Bangla; Latin where that is the written form). Fontsource ships Noto Sans Chakma and Noto Sans Meetei Mayek, so Chakma can be shown in its own script; native names are used only where the owner can verify them (Kokborok, Bishnupriya, Chakma) and every other language shows its Latin name.
- Landing content is static data in one module (`landingData`), not fetched. Kokborok's counts come from the current dataset and are labelled as such. The other 13 languages show as empty plots, worded as open for their first annotators.
- "Join a language" opens an email link. The address is configured through `REACT_APP_JOIN_EMAIL`; when unset, the button opens a panel explaining that sign-up is by invitation and shows the contact line as unconfigured. (Owner to supply the address; default to env-driven so no address is hard-coded.)
- Pressing a plot lifts a detail panel for that language and fills the territory (keyboard: Enter or Space).
- Plot shapes are abstract cartographic forms, not real borders, so no geographic claim is made.
- Motion: one orchestrated entrance of the sheet and the plot fill; all of it disabled under reduced motion; content visible without animation.

## Changes made after the whole-branch reviews (final fix wave)

Recorded so the spec matches what shipped:
- Chakma has its own web font (Noto Sans Chakma, self-hosted), so its native name is set in Chakma script.
- One sheet: the onboarding, a new researcher and funder section ("What the platform does", confirmed task types and
  the real Kokborok counts only) and the footer stay on the forest sheet; the warm cream is retired and `paper` is a
  cool pale-water light used for working surfaces only.
- The plate sits beside the headline from 1024px (3 plot columns, smaller plots), so a filled territory is in the
  first viewport at 1024x768 and up; stacked below 1024px. The bordered deep-forest panel and the paper tag cards are
  gone: names are lettering on the sheet, native-script names larger.
- Pressing a plot lifts its sheet (translate, scale, a shadow with offset and blur) and fills the territory (an
  empty plot fills ochre); an instant state change under reduced motion.
- Log in and Join a language are map-key buttons (swatch and label in a key frame); hard block shadows are replaced
  by offset-and-blur shadows.
- Empty languages are shown as an invitation ("Be the first"; accessible name "<Language>, open for the first
  annotators"), not as "No data yet".
- With no `REACT_APP_JOIN_EMAIL` the Join panel says to ask whoever invited the visitor or the project owner, and that
  the contact address is not set up yet (no link). The panel no longer inherits the 360px dialog minimum width.
- Confirm-password fields on the auth pages are real password fields sharing the one show/hide toggle; auth error and
  label copy is sentence case and names the problem and the fix (logic, API calls and navigation unchanged).
- CI runs on Node 22 with `npm ci --legacy-peer-deps` and the committed lockfile.

## Testing and CI (hard requirement from the owner)

Every feature passes unit, integration and end-to-end tests before merge, and the regression suite stays green.

- **Unit:** Jest and Testing Library for `landingData`, plot components and token helpers.
- **Integration:** Jest and Testing Library render `Login` (and the landing page) with the real Redux store and router, and verify the login flow: fields, submit calls the login endpoint with the lowercased email, error snackbar, redirect to `/projects` when a token exists. API is mocked at the `fetch` boundary.
- **End to end:** Playwright against the production build served statically, with the backend mocked through route interception so CI needs no server. Covers landing renders, Log in navigates and logs in with a mocked 200, a mocked 401 shows an error, plot press shows the detail panel, mobile width has no horizontal scroll.
- **Regression:** the existing two Jest tests keep running in the same `npm test` command.
- **CI:** a new `ci.yml` workflow on pull requests and pushes to `master`: install, unit and integration tests, build, Playwright e2e. The workflow must be green before merge. The AI4Bharat Azure deploy workflows are guarded so they run only on the upstream repository.
- Visual checks of the landing page at desktop and phone widths before the finish review.

## Left to the builder

Exact tokens and fonts, contour and plot drawing (SVG), component structure, copy beyond the headline given in the direction contract, and the Playwright fixtures.

## Builder-check note

This design was not sent to an independent reader, because the owner approved the plan directly and asked to proceed. Calls made without the owner: the env-driven join email, static (not fetched) counts, hash-route placement, and guarding the upstream deploy workflows.
