# Phase 3 testing guide

How to run each test layer, what each CI job checks, and the rules that keep tests honest. Stage 3.0 builds most of
this; every row says which task delivers it (`exists` = on `master` today). Stage 3.0 tasks extend this file as they
land (3.0-1 CI jobs, 3.0-4 fixtures, 3.0-5 real backend, 3.0-6 visual, 3.0-9 final pass). Baseline on `master` at
`1d7f6acc`: Jest 194 tests in 13 suites; Playwright `desktop` 59, `mobile` 61. Pending owner decisions that shape this
file: D14 (backend pin) and D15 (screenshot and axe roles, default 5 and 1); see `DECISIONS.md`.

## Layers and commands

| Layer | Command | What it proves | Arrives with |
|---|---|---|---|
| Unit and integration (Jest + Testing Library) | `npm run test:ci` (CI adds `--coverage`) | components, hooks, request bodies, role matrices | exists; kit 3a-1 |
| Script tests (Node test runner) | `npm run test:scripts` | CI helpers, fixture tools, ratchets, the Node tests under `e2e/support/` | 3.0-1 |
| Lint against the baseline | `npm run lint:check` (`npm run lint:baseline` locks in improvements) | no new ESLint problems; new files clean | 3.0-1 |
| Mocked e2e (Playwright `desktop`, `mobile`) | `npm run build:e2e && npx playwright test --project=desktop --project=mobile` | flows against recorded fixtures, axe and layout ratchets | exists; role fixtures 3.0-4b, ratchets 3.0-6a |
| Visual | the CI job `visual` (authoritative); locally only `scripts/visual-update.sh --check --platform linux/amd64` for debugging | screenshots equal the committed baselines | 3.0-6b |
| Real backend | `scripts/preview.sh up && scripts/e2e-real.sh` | login per role, critical flows, fixture contract | 3.0-5 |
| Bundle budget | `npm run build && npm run bundle:check` | main and total gzip within `scripts/bundle/budget.json` | 3.0-1 |
| Release smoke | `npx playwright test --config e2e-release/playwright.config.js` (after a production build) | the shipped bundle loads with no network | 3.0-7 |
| Repository state | `scripts/handoff-check.sh` (`--quick` skips the counts) | clean tree, branch, Node, counts, `NEXT:` line | 3.0-1 |

Playwright loads only `*.spec.js` (every project has `testMatch: /.*\.spec\.js$/`); Node unit tests that live under
`e2e/support/` run with `npm run test:scripts` (P-31).

## CI jobs (`.github/workflows/ci.yml`)

| Job | Runs | Required check |
|---|---|---|
| `unit` | Jest with coverage, script tests, handoff-check test, test-count and coverage ratchets, the characterization check (PRs), "Playwright's list parses", release script test (3.0-7) | yes |
| `lint` | lint baseline against `origin/master`; axe and layout ratchet growth (3.0-6a) | yes |
| `build` | production bundle with `REACT_APP_BASE_URL=http://localhost:8010`, bundle size, artifact `preview-bundle` | yes |
| `build-e2e` | the mocked-e2e bundle, artifact `e2e-bundle` | no (helper) |
| `e2e-mocked` | `desktop` and `mobile` projects, flaky report, count ratchet | yes |
| `visual` | `visual-1440` and `visual-390` in the Playwright image on amd64, gallery artifact `visual-gallery`, baseline scope check (PRs) | yes (3.0-6b) |
| `visual-update` | only on `workflow_dispatch` with `visual_update=<pattern or all>`: writes baselines on amd64, artifact `visual-baselines` | no (tool) |
| `e2e-real` | backend at the sha in `ops/ci/core-ref` (a dispatch input `core_ref` may override), migrate, seed, `contract` then `real` projects | yes (3.0-5) |

Every job has `timeout-minutes`. `e2e-real` takes about 12 minutes with a warm cache (3.0-5).

## Rules

- **Test counts only grow.** `docs/handoff/test-baseline.json` holds the counts; CI compares against `origin/master`'s
  copy **and** checks the branch's copy equals the measured counts, so a PR that adds tests bumps the file.
- **Coverage may not drop.** Jest's total lines, statements, functions and branches may not fall more than 0.1 point
  below `docs/handoff/coverage-baseline.json` on `origin/master`.
- **The lint baseline only shrinks.** New files must be lint-clean. After fixing warnings run `npm run lint:baseline`.
- **Flaky fails a pull request.** Playwright retries once in CI; a test that passed only on retry fails the job on
  `pull_request` and is listed in the job summary. Fix it in the same task. Two exceptions (review M17): one manual
  re-run is allowed for an infrastructure failure (runner, network, image pull), named in the PR; a flaky test that
  existed before and belongs to another screen is quarantined with `test.fixme`, a `KNOWN-ISSUES.md` row and an
  owning card, never silently skipped.
- **Ratchets only shrink.** `e2e/a11y-baseline.json` and `e2e/layout-baseline.json` hold, per
  `<view>|role<r>[|check]`, a count per rule id. A rule whose count grows fails (a second instance of an existing
  violation counts); a fixed one makes the spec fail until its entry is lowered
  (`RATCHET_WRITE=1 npx playwright test e2e/a11y-routes.spec.js e2e/layout-routes.spec.js --project=desktop
  --project=mobile`, then review the diff: only decreases). A new view must have no entry.
- **Bundle budget.** A task that legitimately grows the bundle raises `scripts/bundle/budget.json` in its PR and adds
  a line to `DECISIONS.md`.
- **No skipped or loosened test without a written reason** in the commit body and the PR.

## Characterization tests (P1)

- Written first, committed as `test(<id>): pin <screen> behaviour`, green on the unchanged code. CI proves it: the
  Jest files of every `test(<id>): pin` commit are run against `origin/master`'s `src/` (`check-characterization.js`).
  Playwright pins are checked by the reviewer.
- Restyle (`style:`) commits never edit them. A deliberate change (a decision such as D4, D9, D11, D18) carries the
  trailer `Characterization-change: <reason>` in that commit.
- A `fix:` commit has its own failing-then-passing test (the failing state shown in the commit body, or a preceding
  commit `test(<id>): failing ...`, which the characterization check does not run).
- Assert behaviour: roles, request method, path, query and exact body, navigation, stored keys, visible text. Do not
  assert class names or colours unless the card says so.

## Jest kit (3a-1)

| Helper | File | Use |
|---|---|---|
| `renderWithProviders(ui, { route, path, role, user, preloadedState })` | `src/test-utils/renderWithProviders.js` | fresh store per call; `role` 1-6 seeds the signed-in user |
| `userForRole(role)` | `src/test-utils/users.js` | the recorded `me` body of that role |
| `mockHttp(routes, { unmatched })` | `src/test-utils/http.js` | answers `fetch` and the axios transport; `calls` records `{ via, method, key, url, body }` |
| `setViewportWidth(px)`, `resetViewport()` | `src/test-utils/viewport.js` | makes `useMediaQuery` follow a width |

Role matrices use `test.each([1, 2, 3, 4, 5, 6])`. Charts are tested by mocking `react-chartjs-2` or `recharts` and
asserting the data passed in, never pixels. Nothing in the app persists redux state (K-44).

## Mocked e2e

`mockApi(page, { role, strict, overrides })` (3.0-4b) answers from `e2e/fixtures/real/role-<n>.json`; in strict mode an
unknown request answers 501 and `api.expectNoUnmatched()` fails the test. In role mode it first fixes the page clock
at `FIXED_NOW` (`2026-12-15T10:00:00+05:30`, `e2e/support/clock.js`), because screens build request bodies from
`new Date()`. Mutations are answered per test with `overrides` keyed by `requestKey`
(`"<METHOD> <path>?<sorted query> #<body hash>"`, or `"<METHOD> <path>"`, or a prefix ending in `*`).
`signInAs(page, role, { route })` plants the tokens and opens the route. Roles map to accounts: 1 `annotator`,
2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner` (a superuser, like the live owner), 6 `admin`.

## Fixtures (3.0-4b)

Recorded from the backend at the pinned sha (`ops/ci/core-ref`), with `ENV=ci` (DEBUG off, as CI), from a fresh seed.
Re-record when a card adds a view or changes the requests a screen makes, when the pin is bumped, or when the contract
test fails:

```bash
scripts/preview.sh up --reset --ci-env
npm run fixtures:discover
npm run fixtures:record        # refuses another backend sha, a dirty backend clone or a non-CI environment
git diff e2e/fixtures          # review: only the expected keys change
```

Recording twice gives identical files. Mutation responses are never recorded. Bumping the backend pin is its own
small PR: change `ops/ci/core-ref`, re-record, review the diff.

## Views, visual baselines, axe and layout (3.0-6a, 3.0-6b)

`e2e/routes.js` lists the views: `id`, `path` (with `{manifest.keys}` and `{self}`), `roles` (default 5 and 1 under
D15; 6 and 1 for the views only role 6 may open), `widths` (default 1440 and 390), `tab` or `steps` (clicks, fills,
key presses, waits that open a tab, menu, popover, dialog or snackbar), `ready`, `dense`, `visual`. Ids are permanent.
Screenshot name `<id>--role<r>.png` under `e2e/__screenshots__/visual-1440/` and `visual-390/`.

- **Baselines are written only in CI on amd64** (P-11). `scripts/visual-update.sh --update '<id pattern>'` (or
  `--update-all`, only in the theme-level tasks 3a-2b and 3a-6) needs the branch pushed (the controller pushes),
  dispatches the CI job `visual-update`, waits, downloads `visual-baselines` and unpacks it; commit the PNGs.
- Every PR body carries a line `Visual-views: <id>, <id>` (or `none`, or `all` for 3a-2b and 3a-6); the `visual` job
  fails when a changed or new PNG belongs to a view not on that line.
- The PR's file view shows changed PNGs side by side; the `visual-gallery` artifact shows expected, actual and diff
  for failures. Look at every changed PNG (P6).
- **Adding a view:** add the entry; re-record fixtures; run the axe and layout specs (the new keys must be empty);
  write its baselines with `--update '<id>'`; bump `test-baseline.json` with the new `--list` counts; name it on the
  `Visual-views:` line.
- Axe runs `wcag2a` and `wcag2aa` per view and role; layout checks 360 px overflow on every view and 20 px and 32 px
  root font on `dense` views.

## Real backend (3.0-5)

`scripts/e2e-real.sh [--rebuild] [playwright args]` builds `build-real` against the preview API, checks the API
answers, then runs `E2E_REAL=1 npx playwright test` (projects `contract` then `real`, one worker). The first contract
test asserts that the fixtures were recorded from the pinned backend and that the live seed manifest equals the
recorded one (if not: re-record, it is not flaky). Accounts come from `scripts/seed/accounts.local-ci-only.json`
through `e2e-real/support/accounts.js`; the seed manifest gives ids.

Rules (P-24): a mutation test creates its own uniquely named entities through the API (names end in
`(e2e <run id>)`) or uses an entity reserved below, restores what it changes, and never assumes test order. Invites in
tests and previews use `@preview.shoonya.invalid` addresses only (K-48).

| Reserved seed entity | Reserved for | Restore |
|---|---|---|
| project `bn-mono-translation` | 3b-3b pull then de-allocate | de-allocate in the same test |
| user `nolang` | 3b-6 project member, 3c-2 workspace member, 3c-6 admin edit | remove or restore in the same test |
| project `summaries-draft` | 3b-6 add and remove a member | remove in the same test |
| workspace `empty` | 3c-2 add and remove a member | remove in the same test |

Read-only specs may use any seeded entity; they must not depend on counts another test changes.
