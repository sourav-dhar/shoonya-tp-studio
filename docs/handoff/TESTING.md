# Phase 3 testing guide

How to run each test layer, what each CI job checks, and the rules that keep tests honest. Stage 3.0 builds most of
this; every row says which task delivers it (`exists` = on `master` today). Stage 3.0 tasks extend this file as they
land (3.0-1 CI jobs, 3.0-4 fixtures, 3.0-5 real backend, 3.0-6 visual, 3.0-9 final pass). Baseline on `master` at
`1d7f6acc`: Jest 194 tests in 13 suites; Playwright `desktop` 59, `mobile` 61.

## Layers and commands

| Layer | Command | What it proves | Arrives with |
|---|---|---|---|
| Unit and integration (Jest + Testing Library) | `npm run test:ci` | components, hooks, request bodies, role matrices | exists; kit 3a-1 |
| Script tests (Node test runner) | `npm run test:scripts` | CI helpers, fixture tools, ratchets | 3.0-1 |
| Lint against the baseline | `npm run lint:check` (`npm run lint:baseline` locks in improvements) | no new ESLint problems; new files clean | 3.0-1 |
| Mocked e2e (Playwright `desktop`, `mobile`) | `npm run build:e2e && npx playwright test --project=desktop --project=mobile` | flows against recorded fixtures, axe and layout ratchets | exists; role fixtures 3.0-4, ratchets 3.0-6 |
| Visual (Linux container only) | `scripts/visual-update.sh --check` | screenshots equal the committed baselines | 3.0-6 |
| Real backend | `scripts/preview.sh up && scripts/e2e-real.sh` | login per role, critical flows, fixture contract | 3.0-5 |
| Bundle budget | `npm run build && npm run bundle:check` | main and total gzip within `scripts/bundle/budget.json` | 3.0-1 |
| Repository state | `scripts/handoff-check.sh` (`--quick` skips the counts) | clean tree, branch, Node, counts, `NEXT:` line | 3.0-1 |

## CI jobs (`.github/workflows/ci.yml`)

| Job | Runs | Required check |
|---|---|---|
| `unit` | Jest with JSON report, script tests, handoff-check test, test-count ratchet (release script test from 3.0-7) | yes |
| `lint` | lint baseline against `origin/master`; axe and layout ratchet growth (3.0-6) | yes |
| `build` | production bundle with `REACT_APP_BASE_URL=http://localhost:8010`, bundle size, artifact `preview-bundle` | yes |
| `build-e2e` | the mocked-e2e bundle, artifact `e2e-bundle` | no (helper) |
| `e2e-mocked` | `desktop` and `mobile` projects, flaky report, count ratchet | yes |
| `visual` | `visual-1440` and `visual-390` in the Playwright image, gallery artifact `visual-gallery` | yes (3.0-6) |
| `e2e-real` | backend from `sourav-dhar/shoonya-tp-core` (input `core_ref`, default `master`), migrate, seed, `contract` then `real` projects | yes (3.0-5) |

Every job has `timeout-minutes`. `e2e-real` takes about 12 minutes with a warm cache (3.0-5).

## Rules

- **Test counts only grow.** `docs/handoff/test-baseline.json` holds the counts; a PR that adds tests bumps it. CI
  compares against `origin/master`'s copy.
- **The lint baseline only shrinks.** New files must be lint-clean. After fixing warnings run `npm run lint:baseline`.
- **Flaky fails a pull request.** Playwright retries once in CI; a test that passed only on retry fails the job on
  `pull_request` and is listed in the job summary. Fix it in the same task.
- **Ratchets only shrink.** `e2e/a11y-baseline.json` and `e2e/layout-baseline.json` list today's violations per
  `<view>|role<r>[|check]`. A fixed violation makes the spec fail until its entry is removed
  (`RATCHET_WRITE=1 npx playwright test e2e/a11y-routes.spec.js e2e/layout-routes.spec.js --project=desktop
  --project=mobile`, then review the diff: only removals). A new key must be empty.
- **Bundle budget.** A task that legitimately grows the bundle raises `scripts/bundle/budget.json` in its PR and adds
  a line to `DECISIONS.md`.
- **No skipped or loosened test without a written reason** in the commit body and the PR.

## Characterization tests (P1)

- Written first, committed as `test(<id>): pin <screen> behaviour`, green on the unchanged code.
- Restyle (`style:`) commits never edit them. A deliberate change (a decision such as D4, D9, D11) carries the trailer
  `Characterization-change: <reason>` in that commit.
- A `fix:` commit has its own failing-then-passing test (failing state shown in the commit body or in a preceding
  `test:` commit).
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
asserting the data passed in, never pixels.

## Mocked e2e

`mockApi(page, { role, strict, overrides })` (3.0-4) answers from `e2e/fixtures/real/role-<n>.json`; in strict mode an
unknown request answers 501 and `api.expectNoUnmatched()` fails the test. Mutations are answered per test with
`overrides` keyed by `requestKey` (`"<METHOD> <path>?<sorted query> #<body hash>"`, or `"<METHOD> <path>"`, or a
prefix ending in `*`). `signInAs(page, role, { route })` plants the tokens and opens the route. Roles map to accounts:
1 `annotator`, 2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner`, 6 `admin`.

## Fixtures (3.0-4)

Re-record when a card adds a view or changes the requests a screen makes, or when the contract test fails:

```bash
scripts/preview.sh up --reset
npm run fixtures:discover
npm run fixtures:record
git diff e2e/fixtures          # review: only the expected keys change
```

Recording twice gives identical files. Mutation responses are never recorded.

## Views, visual baselines, axe and layout (3.0-6)

`e2e/routes.js` lists the views (`id`, `path` with `{manifest.keys}` and `{self}`, `roles` default `[6, 1]`, `ready`,
`dense`, `visual`, and from 3b-2 `tab`). Ids are permanent. Screenshot name `<id>--role<r>.png` under
`e2e/__screenshots__/visual-1440/` and `visual-390/`.

- Baselines are written only in the Playwright Linux image: `scripts/visual-update.sh --update '<id pattern>'` for
  the views the card names; `--update-all` only in theme-level tasks (3a-2b, 3a-6).
- Run `scripts/visual-update.sh --check` before pushing. The PR's file view shows changed PNGs side by side; the
  `visual-gallery` artifact shows expected, actual and diff for failures.
- **Adding a view:** add the entry; re-record fixtures; run the axe and layout specs (the new keys must be empty);
  write its baselines with `--update '<id>'`; bump `test-baseline.json` with the new `--list` counts.
- Axe runs `wcag2a` and `wcag2aa` per view for roles 1 and 6; layout checks 360 px overflow on every view and 20 px
  and 32 px root font on `dense` views.

## Real backend (3.0-5)

`scripts/e2e-real.sh [--rebuild] [playwright args]` builds `build-real` against the preview API, checks the API
answers, then runs `E2E_REAL=1 npx playwright test` (projects `contract` then `real`, one worker). Accounts come from
`scripts/seed/accounts.local-ci-only.json` through `e2e-real/support/accounts.js`; the seed manifest gives ids.

Rules (P-24): a mutation test creates its own uniquely named entities through the API (names end in
`(e2e <run id>)`) or uses an entity reserved below, restores what it changes, and never assumes test order.

| Reserved seed entity | Reserved for | Restore |
|---|---|---|
| project `bn-mono-translation` | 3b-3b pull then de-allocate | de-allocate in the same test |
| user `nolang` | 3b-6 project member, 3c-2 workspace member, 3c-6 admin edit | remove or restore in the same test |
| project `summaries-draft` | 3b-6 add and remove a member | remove in the same test |
| workspace `empty` | 3c-2 add and remove a member | remove in the same test |

Read-only specs may use any seeded entity; they must not depend on counts another test changes.
