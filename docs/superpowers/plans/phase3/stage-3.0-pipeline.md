# Stage 3.0: the pipeline, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Each task is one working session, one branch, one pull request (see `docs/handoff/README.md`).

**Goal:** Build the pipeline every phase-3 task relies on before any screen changes: a hardened CI with required checks, a one-command seeded local preview, role-aware fixtures recorded from the real backend, mocked, visual, accessibility and real-backend Playwright jobs, and a signed release that the server pulls, verifies and can roll back.

**Architecture:** The backend (`sourav-dhar/shoonya-tp-core`) runs in Docker from a compose file kept in this repo (`ops/preview/`), is seeded by a guarded Django-shell script (`scripts/seed/`), and serves three consumers: the owner's preview, a recorder that freezes its responses into `e2e/fixtures/real/` for the fast mocked jobs, and the `e2e-real` CI job that also checks the fixtures still match the live shapes. Releases are built and signed by GitHub Actions (`ssh-keygen -Y sign`) and published as GitHub Releases; a systemd timer on the server (backend repo, `deploy/linode/`) pulls, verifies, smoke-checks and atomically switches a symlink that Caddy serves.

**Tech Stack:** GitHub Actions (ubuntu-latest), Node 22 in CI, CRA 5 (`react-scripts` 5.0.1), Jest + Testing Library, Node's built-in test runner for script tests, Playwright 1.66.0 + `@axe-core/playwright` 4.14.1, ESLint 8.47.0 (`eslint-config-react-app`), Docker Compose v2, the backend's Python 3.7 image, Postgres 11, Redis 7, Mailpit, OpenSSH signatures, systemd, Caddy 2.

**Spec:** `docs/superpowers/specs/2026-12-18-phase3-design.md` (sections "The pipeline", "Definition of done", D8, D10). Facts: `docs/handoff/phase3-inventory.md` (sections 4, 6, 7). Decisions taken while planning: `docs/handoff/DECISIONS.md` (P-1 onwards; owner decisions pending from the review: D13-D19).

## Global Constraints

- Stage 3.0 changes **no file under `src/`**. Every PR proves it: `git diff --stat origin/master...HEAD -- src` prints nothing.
- One branch per task, `phase3/3.0-<n>-<slug>` from `master`. Tasks 3.0-1 to 3.0-7 and 3.0-9 are in `sourav-dhar/shoonya-tp-studio`; 3.0-8 is in `sourav-dhar/shoonya-tp-core`. Every `gh` call passes `--repo`.
- CI installs with `npm ci --legacy-peer-deps` on Node 22; CRA builds run with `CI=false` and `DISABLE_ESLINT_PLUGIN=true` (lint has its own job). Workflow permissions are `contents: read`, except the `sign-publish` job of `release.yml` (`contents: write`, environment `release`).
- Pinned versions (from `package-lock.json`): `@playwright/test` and `playwright-core` 1.66.0, `@axe-core/playwright` 4.14.1, `eslint` 8.47.0, `react-scripts` 5.0.1, `serve` 14.2.8. Playwright container image: `mcr.microsoft.com/playwright:v1.66.0-noble`.
- Test counts only grow. Baseline at `master` `1d7f6acc`: Jest 194 tests in 13 suites; Playwright project `desktop` 59 tests, `mobile` 61 tests.
- Required check names, exactly: `unit`, `lint`, `build`, `e2e-mocked`, `visual`, `e2e-real`.
- Every job has `timeout-minutes`. Playwright `retries: process.env.CI ? 1 : 0`. A test that passed only on retry fails its job on `pull_request` events (flaky gate) and is listed in the job summary.
- Ports: preview API 8010, preview web 3010, Mailpit 8025; Playwright static servers 4173 (mocked bundle `build/`) and 4174 (real bundle `build-real/`).
- Seeded accounts use addresses on `preview.shoonya.invalid` and passwords that exist only in `scripts/seed/accounts.local-ci-only.json`. The seed refuses to run unless `SHOONYA_ALLOW_SEED=1`, (`DEBUG` or `ENV` in `dev`, `test`, `ci`), `PROD_SECURITY` off, and no user outside `@preview.shoonya.invalid` exists.
- Fixed time: the newest seeded timestamp is `2026-12-12T09:00:00Z` (the seed anchor). One constant `FIXED_NOW = "2026-12-15T10:00:00+05:30"` (`e2e/support/clock.js`, 3.0-4a) is applied with `page.clock.setFixedTime(FIXED_NOW)` in `discover.js`, in every page `mockApi` serves in role mode, and in the visual specs: screens build request bodies from `new Date()` (for example `PerformanceAnalytics.jsx:160-205`, `MyProgress.jsx:46`), so strict fixtures recorded on one day would answer 501 on another. Playwright projects use `timezoneId: "Asia/Kolkata"` and `locale: "en-IN"`.
- Backend version (P-12, D14 pending): `ops/ci/core-ref` holds one full backend commit sha. The `e2e-real` job (unless a manual dispatch passes `core_ref`), the preview (built from a separate clone at `../backend-preview` checked out at that sha, never the owner's `backend-repo` checkout) and the fixture recorder all use it. Bumping it is its own small PR that re-records the fixtures.
- Visual and axe roles (D15 pending, default): roles **5 and 1** (the live server has a role-5 superuser owner and no role-6 user); views only role 6 may open use roles 6 and 1. Role 6 stays covered by Jest and mocked e2e. Wherever this plan says "roles 6 and 1" for screenshots or axe, read "roles 5 and 1" until the owner decides.
- Session size: each task, or each half of a split task (3.0-3a/b, 3.0-4a/b, 3.0-6a/b, 3.0-8a/b), is one session and one PR; estimates include about 1.5 hours of fixed overhead (plan check, a CI visual run, preview `--reset`, up to three review rounds, about 20 minutes of CI).
- Releases: tag `frontend-<YYYYMMDD-HHMM, UTC>-<7-char sha>`; assets `<tag>.tar.gz`, `SHA256SUMS`, `SHA256SUMS.sig`; signature namespace `shoonya-frontend-release`, signer principal `frontend-release`.
- No server address, hostname, real email address, SSH key path or secret in any committed file, commit message or PR body. Owner-only values are typed by the owner in their own terminal.

## Review Focus

1. **The seed pointed at a database that is not throwaway** (someone runs it through the live compose wrapper): it must refuse and change nothing. Test: 3.0-3 `test_seed.sh` case `refuses when a non-seed user exists` (plus the `ENV` and `PROD_SECURITY` cases).
2. **A release visible before all its assets are uploaded:** the server must neither alert nor swap; it deploys on a later tick. Tests: 3.0-7 publishes as a draft first; 3.0-8 `test_release_with_missing_assets_waits_quietly`.
3. **Annotators with the old app open during a swap** request lazy chunks that the new build does not contain; they must still load. Test: 3.0-8 `test_previous_static_assets_are_carried_forward`.
4. **Visual baselines written anywhere but CI** (macOS fonts, or the Linux image on the owner's Apple-silicon Mac, which is arm64) would fail every CI run on amd64. Baselines are written only by the CI job `visual-update` (amd64, Playwright image) and downloaded by `scripts/visual-update.sh --update`. Tests: 3.0-6b `visual-update.sh refuses to write baselines outside the container` and `--inside refuses on a machine that is not x86_64` (in `scripts/tests/visual-update.test.sh`).
5. **Dates rendered in a different time zone or locale** on a UTC runner than on the owner's machine. Test: 3.0-6 `the browser clock, time zone and locale are fixed` in `e2e/visual.spec.js`.

## File map

| Task | Creates | Modifies |
|---|---|---|
| 3.0-1 | `scripts/lint/*`, `scripts/ci/*`, `scripts/bundle/*`, `scripts/handoff-check.sh`, `scripts/tests/handoff-check.test.sh`, `docs/handoff/test-baseline.json` | `.github/workflows/ci.yml`, `playwright.config.js`, `package.json`, `.gitignore`, `docs/handoff/TESTING.md` |
| 3.0-2 | `ops/preview/compose.preview.yml`, `ops/preview/preview.env`, `ops/preview/healthcheck.py`, `scripts/preview.sh`, `scripts/tests/preview.test.sh` | `.gitignore`, `docs/handoff/PREVIEW.md` |
| 3.0-3 | `scripts/seed/seed_preview.py`, `scripts/seed/seed_rows.py`, `scripts/seed/accounts.local-ci-only.json`, `scripts/seed/verify_seed.py`, `scripts/seed/run-seed.sh`, `scripts/seed/test_seed.sh` | `scripts/preview.sh`, `scripts/tests/preview.test.sh`, `docs/handoff/PREVIEW.md` |
| 3.0-4 | `e2e/support/{requestKey,shape,session}.js` (+ tests), `e2e/routes.js`, `e2e/support/routes.test.js`, `scripts/fixtures/{discover,record,sanitise}.js` (+ test), `e2e/fixtures/requests.json`, `e2e/fixtures/real/*`, `e2e/roles-smoke.spec.js` | `e2e/support/mockApi.js`, `package.json`, `docs/handoff/TESTING.md` |
| 3.0-5 | `e2e-real/support/{accounts,login}.js`, `e2e-real/{login,projects,contract}.spec.js`, `scripts/e2e-real.sh` | `playwright.config.js`, `.github/workflows/ci.yml`, `package.json`, `.gitignore`, `docs/handoff/TESTING.md`, `docs/handoff/test-baseline.json` |
| 3.0-6 | `e2e/support/{visual,layout,ratchet}.js` (+ ratchet test), `e2e/{visual,a11y-routes,layout-routes}.spec.js`, `e2e/{a11y,layout}-baseline.json`, `e2e/__screenshots__/**`, `scripts/visual-update.sh`, `scripts/tests/visual-update.test.sh`, `scripts/visual/gallery.js` (+ test), `scripts/ci/check-ratchet-growth.js` | `playwright.config.js`, `.github/workflows/ci.yml`, `package.json`, `.gitignore`, `docs/handoff/TESTING.md`, `docs/handoff/test-baseline.json` |
| 3.0-7 | `.github/workflows/release.yml`, `scripts/release/{package,sign,verify}.sh`, `scripts/release/release.test.sh`, `ops/release/allowed_signers`, `docs/handoff/RELEASE.md` | `.github/workflows/ci.yml` (runs the release test), `docs/handoff/DECISIONS.md` |
| 3.0-8 (backend repo) | `deploy/linode/frontend-puller.sh`, `deploy/linode/frontend-puller{,-failed}.service`, `deploy/linode/frontend-puller.timer`, `deploy/linode/frontend-release.allowed_signers`, `deploy/linode/tests/{frontend-puller.test.sh,make-fake-release.sh}`, `.github/workflows/deploy-scripts.yml` | `docker-compose-linode.yml`, `deploy/linode/Caddyfile`, `docs/DEPLOY_LINODE.md`, `FORK_NOTES.md` |
| 3.0-9 | `ops/github/branch-protection-frontend.json`, `ops/github/branch-protection-core.json`, `docs/handoff/sessions/<date>-3.0-9.md` | `docs/handoff/{README,TESTING,PREVIEW,RELEASE,PHASE3-STATUS,DECISIONS,KNOWN-ISSUES}.md` |

Review additions to the map: 3.0-1 also creates `scripts/ci/{coverage,check-coverage,characterization,check-characterization}.js` (+ tests), `docs/handoff/coverage-baseline.json`, and deletes the upstream `.github/workflows/build-release-{demo,develop2,prod}.yaml`; 3.0-2 creates `ops/ci/core-ref`; 3.0-4a creates `e2e/support/clock.js`; 3.0-6b creates `scripts/ci/check-baseline-scope.js` (+ test) and the `visual-update` job in `ci.yml`; 3.0-7 creates `e2e-release/{playwright.config.js,smoke.spec.js}` and `ops/github/release-environment.json`.

## Order, and why it differs from the spec's list

The spec lists (a) seed, (b) preview, (c) fixtures, (d) e2e-real, (e) visual, (f) CI hardening, (g) CD, (h) docs. This plan runs **(f) first** so every job added later inherits the timeouts, caches, check names, flaky gate and test-count ratchet; and **(b) before (a)** because the seed is tested inside the preview stack. Then (c), (d), (e), (g frontend), (g server), (h). Each task leaves CI green on its own.

**Session splits (review of 2026-12-18).** Four tasks are too large for one session and ship as two PRs each, in this order: **3.0-3a** (Steps 1-3, and Step 4 for the organisations, users, workspaces and datasets, with their `verify_seed.py` checks) and **3.0-3b** (Step 4 for projects, tasks, annotations, notifications, bookmarks and scheduled mails, then Steps 5-9); **3.0-4a** (the pure modules: `requestKey`, `shape`, `sanitise`, `clock.js`, `routes.js` with `steps`, `session.js`, and their tests: Steps 1-2) and **3.0-4b** (`discover`, `record`, the recording, `mockApi` role mode, `roles-smoke`: Steps 3-7); **3.0-6a** (axe and layout ratchets: `ratchet.js`, `layout.js`, the two specs, their baselines and the growth check) and **3.0-6b** (visual: `visual.js`, `visual.spec.js`, `visual-update.sh`, the `visual` and `visual-update` jobs, gallery, baselines, scope check); **3.0-8a** (puller script, fake releases, tests, `deploy-scripts` CI: Steps 1-3 and 7) and **3.0-8b** (units, compose and Caddy, runbook, install and drills: Steps 4-6 and 8-10).

**Review amendments.** Items marked "(review)" below were added after an independent review on 2026-12-18; where an amendment and an older step disagree, the amendment wins.

---

### Task 3.0-1: CI hardening, lint baseline, bundle budget, test-count ratchet, handoff check

**Files:**
- Create: `scripts/lint/compare.js`, `scripts/lint/compare.test.js`, `scripts/lint/check-lint-baseline.js`, `scripts/lint/eslint-baseline.json`
- Create: `scripts/ci/flaky.js`, `scripts/ci/flaky.test.js`, `scripts/ci/flaky-report.js`
- Create: `scripts/ci/test-counts.js`, `scripts/ci/test-counts.test.js`, `scripts/ci/check-test-counts.js`, `docs/handoff/test-baseline.json`
- Create: `scripts/bundle/budget.js`, `scripts/bundle/budget.test.js`, `scripts/bundle/check-bundle-size.js`, `scripts/bundle/budget.json`
- Create: `scripts/handoff-check.sh`, `scripts/tests/handoff-check.test.sh`
- Modify: `.github/workflows/ci.yml`, `playwright.config.js`, `package.json`, `.gitignore`, `docs/handoff/TESTING.md`

**Interfaces:**
- Produces: `compareLint(baseline, current) -> { failures: string[], improvements: string[] }` and `baselineGrowth(masterBaseline, branchBaseline) -> string[]` in `scripts/lint/compare.js`; both baselines are `{ files: { [repoRelativePath]: { errors: number, warnings: number } } }`. CLI `node scripts/lint/check-lint-baseline.js [--update] [--against <git-ref>]` (exit 0 ok, 1 regression).
- Produces: `flakyTests(report) -> Array<{ file, title, project }>` in `scripts/ci/flaky.js` (input: Playwright JSON reporter output). CLI `node scripts/ci/flaky-report.js <report.json> [--fail]`.
- Produces: `countRegressions(baseline, actual) -> string[]` in `scripts/ci/test-counts.js`; counts are `{ jest?: number, playwright?: { [project]: number } }`; only keys present in `actual` are compared. CLI `node scripts/ci/check-test-counts.js --baseline <path | git-ref:path> [--jest <jest.json>] [--playwright <list.json>] [--exact docs/handoff/test-baseline.json]`; with `--exact`, it also fails when the branch's committed counts differ from the measured ones for the kinds and Playwright projects present in this run (review M8), so a PR that adds tests must bump the file.
- Produces (review I8): `coverageRegressions(baseline, summary, tolerance = 0.1) -> string[]` in `scripts/ci/coverage.js` (Jest `json-summary` totals `lines`, `statements`, `functions`, `branches` in percent); CLI `node scripts/ci/check-coverage.js --baseline <path | git-ref:path> --summary coverage/coverage-summary.json [--update]`; `docs/handoff/coverage-baseline.json`.
- Produces (review I12): `characterizationFiles(commits) -> string[]` in `scripts/ci/characterization.js` (Jest test files under `src/` added or modified by commits whose subject matches `^test\([^)]+\): pin `); CLI `node scripts/ci/check-characterization.js --base origin/master`: adds a temporary worktree of the base, copies those files into it, links `node_modules`, runs `npx jest --ci <files>` there, and fails unless they pass on the unchanged code. Failing-first tests for `fix:` items are not `pin` commits and are not checked.
- Produces: `checkBudget(sizes, budget) -> string[]` in `scripts/bundle/budget.js`; `sizes = { mainJsGzip, totalJsGzip }` bytes; `budget = { mainJsGzipBytes, totalJsGzipBytes }`. CLI `node scripts/bundle/check-bundle-size.js <buildDir> [--print]`.
- Produces: `scripts/handoff-check.sh [--quick]`; every line starts with `OK `, `WARN ` or `FAIL `; the last line is `handoff-check: READY` (exit 0) or `handoff-check: NOT READY (<n> failures)` (exit 1).
- Produces: npm scripts `test:scripts` (`node --test "scripts/**/*.test.js"`), `lint:check`, `lint:baseline`, `bundle:check`. CI jobs `unit`, `lint`, `build` (artifact `preview-bundle`), `build-e2e` (artifact `e2e-bundle`, helper), `e2e-mocked`.

- [ ] **Step 1: Write the failing lint-comparison tests** in `scripts/lint/compare.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { compareLint, baselineGrowth } = require("./compare");
const f = (files) => ({ files });

test("a new file with any problem fails", () => {
  const r = compareLint(f({}), f({ "src/new.js": { errors: 0, warnings: 1 } }));
  assert.deepEqual(r.failures, ["src/new.js: new file has 0 errors and 1 warnings (new files must be clean)"]);
});
test("an existing file may not gain problems", () => {
  const r = compareLint(f({ "src/a.js": { errors: 1, warnings: 5 } }), f({ "src/a.js": { errors: 1, warnings: 6 } }));
  assert.deepEqual(r.failures, ["src/a.js: warnings 5 -> 6"]);
});
test("fewer problems is an improvement, not a failure", () => {
  const r = compareLint(f({ "src/a.js": { errors: 0, warnings: 5 } }), f({ "src/a.js": { errors: 0, warnings: 3 } }));
  assert.deepEqual(r, { failures: [], improvements: ["src/a.js: warnings 5 -> 3"] });
});
test("a file that is now clean or deleted is an improvement", () => {
  const r = compareLint(f({ "src/a.js": { errors: 0, warnings: 2 } }), f({}));
  assert.deepEqual(r, { failures: [], improvements: ["src/a.js: warnings 2 -> 0"] });
});
test("the committed baseline may not grow against master", () => {
  assert.deepEqual(
    baselineGrowth(f({ "src/a.js": { errors: 0, warnings: 2 } }),
      f({ "src/a.js": { errors: 0, warnings: 3 }, "src/b.js": { errors: 0, warnings: 1 } })),
    ["src/a.js: baseline warnings 2 -> 3", "src/b.js: new baseline entry with 0 errors and 1 warnings"]);
});
```

- [ ] **Step 2: Run it.** `node --test scripts/lint/compare.test.js` → FAIL, `Cannot find module './compare'`.
- [ ] **Step 3: Implement `scripts/lint/compare.js`** (pure functions above) and `scripts/lint/check-lint-baseline.js`: `new ESLint({ cwd: <repo root>, extensions: [".js", ".jsx"] })`, `lintFiles(["src"])`, keep only files with problems, repo-relative paths, keys sorted. `--update` writes `{ "generatedFrom": "<git rev-parse --short HEAD>", "totals": { files, errors, warnings }, "files": {...} }`. `--against <ref>` reads `git show <ref>:scripts/lint/eslint-baseline.json` (missing at that ref means first run: skip) and fails on `baselineGrowth`. Prints `lint: OK (<r> regressions, <i> improvements)`; improvements end with `run npm run lint:baseline to lock them in`.
- [ ] **Step 4: Run** `node --test scripts/lint/compare.test.js` → `# pass 5`, `# fail 0`.
- [ ] **Step 5: Record the baseline.** `node scripts/lint/check-lint-baseline.js --update` → `lint baseline written: 193 files with problems, 4 errors, 1144 warnings` (measured on `1d7f6acc`; if `master` has moved, write the printed numbers into the commit message). Then `node scripts/lint/check-lint-baseline.js` → `lint: OK (0 regressions, 0 improvements)`.
- [ ] **Step 6: Prove the gate, then undo.** `printf 'const unusedProbe = 1;\n' > src/lintProbe.js; node scripts/lint/check-lint-baseline.js; echo "exit=$?"; rm src/lintProbe.js` → prints `src/lintProbe.js: new file has 0 errors and 1 warnings (new files must be clean)` and `exit=1`. `git status --porcelain src` prints nothing.
- [ ] **Step 7: Commit.** `git add scripts/lint package.json && git commit -m "ci(3.0-1): ESLint baseline with a no-new-problems gate"` (scripts `lint:check` = `node scripts/lint/check-lint-baseline.js`, `lint:baseline` = `... --update`, `test:scripts` = `node --test "scripts/**/*.test.js"`).
- [ ] **Step 8: Write the failing flaky and test-count tests.** `scripts/ci/flaky.test.js`:
  - `a test whose status is flaky is listed`: report `{ suites: [{ file: "a.spec.js", specs: [{ title: "t1", tests: [{ projectName: "desktop", status: "flaky" }] }], suites: [] }] }` → `[{ file: "a.spec.js", title: "t1", project: "desktop" }]`.
  - `expected, unexpected and skipped tests are not listed` → `[]`.
  - `nested describe blocks are searched` (spec two levels down) → one entry, `title` joined as `"outer > t2"`.
  `scripts/ci/test-counts.test.js`:
  - `fewer jest tests is a regression`: `countRegressions({ jest: 194 }, { jest: 193 })` → `["jest: 194 -> 193"]`.
  - `a listed project with fewer tests is a regression`: baseline `{ playwright: { desktop: 59, mobile: 61 } }`, actual `{ playwright: { desktop: 58, mobile: 61 } }` → `["playwright desktop: 59 -> 58"]`.
  - `kinds not measured in this job are not compared`: `countRegressions({ jest: 194, playwright: { desktop: 59 } }, { jest: 200 })` → `[]`.
- [ ] **Step 9: Run** `npm run test:scripts` → the new tests FAIL (modules missing). Implement `flaky.js`, `flaky-report.js` (prints a Markdown table `| Project | File | Test |`, appends it to `$GITHUB_STEP_SUMMARY` when set, exits 1 with `--fail` and at least one flaky test), `test-counts.js`, `check-test-counts.js` (Jest JSON field `numTotalTests`; Playwright `--list --reporter=json` output counted per `projectName`, recursively; `--baseline origin/master:docs/handoff/test-baseline.json` reads through `git show`, falling back to the working-tree file when the ref lacks it). Run again → all pass.
- [ ] **Step 10: Create `docs/handoff/test-baseline.json`:** `{ "jest": 194, "playwright": { "desktop": 59, "mobile": 61 } }`. Verify: `mkdir -p reports && npm run test:ci -- --json --outputFile=reports/jest.json && node scripts/ci/check-test-counts.js --baseline docs/handoff/test-baseline.json --jest reports/jest.json` → `test counts: OK`.
- [ ] **Step 11: Write the failing budget tests** in `scripts/bundle/budget.test.js`: `within budget passes` (`checkBudget({ mainJsGzip: 100, totalJsGzip: 500 }, { mainJsGzipBytes: 100, totalJsGzipBytes: 500 })` → `[]`); `main bundle over budget fails` (101 → `["main.js gzip 101 B > budget 100 B"]`); `all js over budget fails` (501 → `["all js gzip 501 B > budget 500 B"]`). Run → FAIL. Implement `budget.js` and `check-bundle-size.js` (gzip level 9 via `zlib.gzipSync` of every `static/js/*.js`; main is `/^main\.[0-9a-f]+\.js$/`; prints both sizes; `--print` prints only). Run → pass.
- [ ] **Step 12: Measure and record the budget.** `CI=false DISABLE_ESLINT_PLUGIN=true GENERATE_SOURCEMAP=false PUBLIC_URL=/ REACT_APP_BASE_URL=http://localhost:8010 npx react-scripts build && node scripts/bundle/check-bundle-size.js build --print` → two lines `main.js gzip: <m> B` and `all js gzip: <t> B` (an older local build measured main at about 942,000 B). Write `scripts/bundle/budget.json` as `{ "mainJsGzipBytes": ceil(m * 1.02), "totalJsGzipBytes": ceil(t * 1.02), "measuredAt": "<short sha>" }`. Rule (into `TESTING.md`): a task that legitimately grows the bundle raises the budget in its PR and adds a line to `DECISIONS.md`. Then `npm run bundle:check` → `bundle: OK`.
- [ ] **Step 13: Commit.** `git add scripts/ci scripts/bundle docs/handoff/test-baseline.json package.json && git commit -m "ci(3.0-1): flaky report, test-count ratchet and bundle budget"`
- [ ] **Step 13a (review I8): Coverage ratchet.** Tests first in `scripts/ci/coverage.test.js`: `a drop beyond the tolerance fails` (`{ lines: 50 }` vs `{ lines: 49.8 }` → `["lines 50% -> 49.8%"]`), `a drop within 0.1 passes`, `a rise is reported as an improvement`. Implement; record the baseline with `npm run test:ci -- --coverage --coverageReporters=json-summary && node scripts/ci/check-coverage.js --summary coverage/coverage-summary.json --update`. Commit `ci(3.0-1): coverage reported with a no-regression rule`.
- [ ] **Step 13b (review I12): Characterization check.** Tests first in `scripts/ci/characterization.test.js`: `only pin commits are collected` (commits `test(3a-1): pin header`, `fix(3a-3): brand link`, `style(3a-3b): bar` → the first commit's `src/**/*.test.jsx` files only), `non-Jest files are ignored` (`e2e/x.spec.js`). Prove the gate: on a scratch branch add a `test(x): pin` commit whose test fails on `master` → the CLI exits 1; undo. Commit `ci(3.0-1): characterization tests must pass on the unchanged code`.
- [ ] **Step 14: Write the failing handoff-check test** `scripts/tests/handoff-check.test.sh` (bash 3.2-compatible; every `git commit` in it passes `-c user.name=handoff-test -c user.email=handoff-test@example.invalid`, because CI runners have no git identity: review M6). It does not depend on how CI checked out this repo: it builds a fixture in a temp dir (a bare `origin.git`, a clone with one commit on `master` containing a copy of `scripts/handoff-check.sh` and a minimal `docs/handoff/PHASE3-STATUS.md` with a `NEXT:` line, and an empty `node_modules/`), runs the copy with `--quick`, and asserts:
  - `clean master is READY`: `scripts/handoff-check.sh --quick` exits 0, last line `handoff-check: READY`, contains `OK on branch master`.
  - `a dirty tree is NOT READY`: after `touch dirty.txt` → exit 1, a line `FAIL working tree has uncommitted changes: dirty.txt`.
  - `a phase3 branch is accepted`: after `git checkout -q -b phase3/x` (and removing `dirty.txt`) → `OK on branch phase3/x`.
  - `master behind origin fails`: push a second commit to `origin.git` from another clone, then in the fixture clone on `master` → `FAIL master is behind origin/master by 1 commit(s): git pull --ff-only origin master`.
  Prints `PASS n/n` or `FAIL <case>`; exit code accordingly. Run it → FAIL (script missing).
- [ ] **Step 15: Implement `scripts/handoff-check.sh`** with checks in this order: repo root; clean tree (list `git status --porcelain` paths); branch (`OK on branch master|phase3/*|docs/*`, otherwise `WARN`); `git fetch origin master --quiet` (`WARN` when offline) and master not behind `origin/master`; Node major `>= 22` (`FAIL` below, `WARN` when not 22: "CI uses Node 22"); `node_modules` present (`FAIL`: `npm ci --legacy-peer-deps`); unless `--quick`: Jest JSON plus `npx playwright test --list --reporter=json --project=desktop --project=mobile` through `check-test-counts.js` against `docs/handoff/test-baseline.json`; `docker info` (`WARN`: "Preview and real-backend tests need Docker Desktop: open -a Docker"); the private file `${SHOONYA_PRIVATE_HANDOFF:-$HOME/Workspace/shoonya/PRIVATE-HANDOFF.md}` exists (`WARN` only, never read); then print the `NEXT:` line of `docs/handoff/PHASE3-STATUS.md` and the newest session note (last by name of `docs/handoff/sessions/20*.md`, so `TEMPLATE.md` is never picked). Run the test → `PASS 4/4`. Run `scripts/handoff-check.sh` (full) on your branch → `handoff-check: READY`.
- [ ] **Step 16: Rewrite `.github/workflows/ci.yml`.** Replace the two existing jobs (their check names "Unit and integration tests" and "End-to-end tests" disappear; no branch protection exists yet, so nothing breaks):

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [master]
  workflow_dispatch:
    inputs:
      core_ref:
        description: Backend (shoonya-tp-core) ref for e2e-real; empty means the sha in ops/ci/core-ref
        default: ""
permissions:
  contents: read
concurrency:
  group: ci-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  unit:
    name: unit
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - run: mkdir -p reports && npm run test:ci -- --json --outputFile=reports/jest.json --coverage --coverageReporters=json-summary
      - run: npm run test:scripts
      - run: bash scripts/tests/handoff-check.test.sh
      - name: Test count may only grow
        run: node scripts/ci/check-test-counts.js --baseline origin/master:docs/handoff/test-baseline.json --jest reports/jest.json --exact docs/handoff/test-baseline.json
      - name: Coverage may not drop
        run: node scripts/ci/check-coverage.js --baseline origin/master:docs/handoff/coverage-baseline.json --summary coverage/coverage-summary.json
      - name: Characterization tests pass on the unchanged code
        if: github.event_name == 'pull_request'
        run: node scripts/ci/check-characterization.js --base origin/master
      - name: Playwright's list parses (it loads no Node unit tests)
        run: npx playwright test --list --reporter=json --project=desktop --project=mobile > reports/pw-list.json && node -e "JSON.parse(require('fs').readFileSync('reports/pw-list.json','utf8'))"

  lint:
    name: lint
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - run: node scripts/lint/check-lint-baseline.js --against origin/master

  build:
    name: build
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/cache@v4   # after npm ci, which deletes node_modules (review M3)
        with:
          path: node_modules/.cache
          key: cra-preview-${{ hashFiles('package-lock.json') }}-${{ github.sha }}
          restore-keys: cra-preview-${{ hashFiles('package-lock.json') }}-
      - name: Production build for previews (API at the preview port)
        run: npx react-scripts build
        env:
          CI: false
          DISABLE_ESLINT_PLUGIN: true
          GENERATE_SOURCEMAP: false
          PUBLIC_URL: /
          REACT_APP_BASE_URL: http://localhost:8010
          NODE_OPTIONS: --max_old_space_size=4096
      - run: node scripts/bundle/check-bundle-size.js build | tee -a "$GITHUB_STEP_SUMMARY"
      - uses: actions/upload-artifact@v4
        with: { name: preview-bundle, path: build, retention-days: 14 }

  build-e2e:
    name: build-e2e
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/cache@v4
        with:
          path: node_modules/.cache
          key: cra-e2e-${{ hashFiles('package-lock.json') }}-${{ github.sha }}
          restore-keys: cra-e2e-${{ hashFiles('package-lock.json') }}-
      - run: npm run build:e2e
        env: { CI: false, DISABLE_ESLINT_PLUGIN: true, NODE_OPTIONS: --max_old_space_size=4096 }
      - uses: actions/upload-artifact@v4
        with: { name: e2e-bundle, path: build, retention-days: 3 }

  e2e-mocked:
    name: e2e-mocked
    needs: build-e2e
    runs-on: ubuntu-latest
    timeout-minutes: 15
    env: { CI: true }
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/download-artifact@v4
        with: { name: e2e-bundle, path: build }
      - id: pw
        run: echo "version=$(node -p "require('./package-lock.json').packages['node_modules/playwright-core'].version")" >> "$GITHUB_OUTPUT"
      - uses: actions/cache@v4
        with: { path: ~/.cache/ms-playwright, key: "playwright-${{ runner.os }}-${{ steps.pw.outputs.version }}" }
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --project=desktop --project=mobile
      - name: Flaky tests
        if: always()
        run: node scripts/ci/flaky-report.js reports/pw-results.json ${{ github.event_name == 'pull_request' && '--fail' || '' }}
      - name: Test count may only grow
        run: |
          npx playwright test --list --reporter=json --project=desktop --project=mobile > reports/pw-list.json
          node scripts/ci/check-test-counts.js --baseline origin/master:docs/handoff/test-baseline.json --playwright reports/pw-list.json
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: e2e-mocked-report, path: playwright-report/, retention-days: 7 }
```

  In `playwright.config.js`: `retries: process.env.CI ? 1 : 0`; CI reporter `[["github"], ["html", { open: "never" }], ["json", { outputFile: "reports/pw-results.json" }]]`; **every project gets `testMatch: /.*\.spec\.js$/`** (review B4: without it Playwright loads the Node unit tests that 3.0-4 and 3.0-6 put under `e2e/support/`, and `--list --reporter=json` stops being valid JSON, which breaks the count ratchet). `.gitignore` adds `reports/`, `build-real/`, `ops/preview/.state/`, `visual-gallery/`, `coverage/`. Delete the upstream `.github/workflows/build-release-{demo,develop2,prod}.yaml` (AI4Bharat's Azure deploys, skipped here by a repository condition; `DECISIONS.md` P-28). `TESTING.md`: a "CI jobs" table (job, what it runs, required yes/no, typical time) and the rules "lint baseline only shrinks", "test counts only grow", "coverage may not drop", "flaky fails a PR" with the two exceptions of review M17 (one re-run allowed for an infrastructure failure, named in the PR; a pre-existing flaky test found by an unrelated task is quarantined with `test.fixme`, a `KNOWN-ISSUES.md` row and an owning card, never silently skipped).
- [ ] **Step 17: Verify on the PR.** Push (controller), then `gh pr checks <n> --repo sourav-dhar/shoonya-tp-studio` → `unit`, `lint`, `build`, `build-e2e`, `e2e-mocked` all `pass`; the `build` job summary shows both bundle sizes. `git diff --stat origin/master...HEAD -- src` prints nothing.
- [ ] **Step 18: Commit.** `git rm .github/workflows/build-release-demo.yaml .github/workflows/build-release-develop2.yaml .github/workflows/build-release-prod.yaml && git add scripts/handoff-check.sh scripts/tests/handoff-check.test.sh .github/workflows/ci.yml playwright.config.js .gitignore docs/handoff/TESTING.md && git commit -m "ci(3.0-1): required job names, timeouts, caches, flaky gate and the handoff check"`

---

### Task 3.0-2: Preview stack (backend in Docker, frontend dev server, one command)

**Files:**
- Create: `ops/preview/compose.preview.yml`, `ops/preview/preview.env`, `ops/preview/healthcheck.py`, `scripts/preview.sh`, `scripts/tests/preview.test.sh`, `ops/ci/core-ref` (review B2: one line, the full sha of the backend commit the whole pipeline uses; initial value: `git -C ../backend-repo rev-parse origin/master` at the time of this task, confirmed with the owner as D14)
- Modify: `.gitignore` (already has `ops/preview/.state/` from 3.0-1), `docs/handoff/PREVIEW.md`

**Interfaces:**
- Produces: `scripts/preview.sh [up|down|status|logs [service]] [--reset] [--build] [--no-frontend] [--bundle <dir>] [--pr <number>] [--ci-env]`. Env: `CORE_DIR` (default `../backend-preview`: a **separate clone** of `sourav-dhar/shoonya-tp-core` that `up` creates with `git clone` on first use, then `git fetch` and `git checkout --detach $(cat ops/ci/core-ref)`; never the owner's `backend-repo` checkout; review B2), `PREVIEW_API_PORT` (8010), `PREVIEW_WEB_PORT` (3010), `PREVIEW_MAIL_PORT` (8025), `PREVIEW_DRY_RUN=1` (print each command, run nothing). `--ci-env` adds `ops/ci/compose.ci.yml` (`ENV=ci`, DEBUG off, as CI runs; used when recording fixtures, review M18). After building, `up` writes the clone's HEAD to `ops/preview/.state/core-sha` and the environment (`dev` or `ci`) to `ops/preview/.state/env`. Exit codes: 0 ok, 2 usage, 3 backend clone cannot be created, 4 Docker not running, 5 a port is taken, 6 health timeout, 7 the backend clone has local changes (`git status --porcelain` not empty).
- Produces: compose project `shoonya-preview`, services `db`, `redis`, `mailpit`, `web`, `celery`; image `shoonya-core:preview`; named volume `pgdata`; `scripts/seed` mounted read-only at `/seed` in `web` and `celery`. State directory `ops/preview/.state/` (`frontend.pid`, `frontend.log`; `manifest.json` from 3.0-3).
- Produces: API health = `GET http://localhost:8010/users/account/me/fetch/` answers `401` when anonymous (the language list is authenticated on this backend, so it is not used).

- [ ] **Step 1: Write the failing dry-run tests** `scripts/tests/preview.test.sh` (no Docker needed; `PREVIEW_DRY_RUN=1`, `CORE_DIR` pointed at a temp dir containing `backend/`):
  - `up --reset prints the full sequence`: output lines, in order, start with `docker compose -p shoonya-preview -f ops/preview/compose.preview.yml down -v --remove-orphans`, `... up -d --wait db redis mailpit`, `... run --rm --no-deps web python manage.py migrate --noinput`, `... up -d --wait web celery`, and a line containing `REACT_APP_BASE_URL=http://localhost:8010 PORT=3010 BROWSER=none npm start`.
  - `down keeps the data`: prints `... down --remove-orphans` and no `-v`.
  - `--bundle serves a build`: `up --bundle /tmp/b` prints `npx serve -s /tmp/b -l 3010` and no `npm start`.
  - `--pr downloads the CI bundle`: `up --pr 12` prints a `gh pr view 12 --repo sourav-dhar/shoonya-tp-studio --json headRefName` line and a `gh run download` line with `-n preview-bundle`.
  - `a missing backend checkout is reported`: `CORE_DIR=/nonexistent` → exit 3, message `backend checkout not found at /nonexistent (set CORE_DIR)`.
  - `up builds the pinned backend` (review B2): with a fake `ops/ci/core-ref` of `abc...`, output contains `git -C <CORE_DIR> checkout --detach abc...` before the first `docker compose ... up`.
  - `a dirty backend clone is refused` (review B2): a `CORE_DIR` fixture with an uncommitted file → exit 7, message names the file.
  - `--pr uses only a successful run` (review M7): the `gh run list` line contains `--status success`.
  - `unknown command prints usage`: `scripts/preview.sh fly` → exit 2.
  Run `bash scripts/tests/preview.test.sh` → FAIL (script missing).
- [ ] **Step 2: Pin the mail catcher.** `docker pull axllent/mailpit:latest && docker inspect --format '{{index .RepoDigests 0}}' axllent/mailpit:latest` → prints `axllent/mailpit@sha256:<digest>`; that string is the `mailpit` image below.
- [ ] **Step 3: Write `ops/preview/compose.preview.yml`.** It is a standalone file, not an override of the backend's `docker-compose-local.yml` (that file uses fixed container names and a bind-mounted database directory holding the owner's local test data; decision P-1). It does not bind-mount backend source: the backend's `load_dotenv()` would read the owner's private `backend/.env` (P-1).

```yaml
# Local preview and CI stack for the frontend. Throwaway data only; every value is a dummy.
# Used by scripts/preview.sh and by the e2e-real CI job (with ops/ci/compose.ci.yml).
name: shoonya-preview
x-backend: &backend
  image: shoonya-core:preview
  build:
    context: ${CORE_DIR:-../../../backend-preview}/backend   # the pinned clone, never the owner's checkout
  env_file: preview.env
  volumes:
    - ../../scripts/seed:/seed:ro
    - ./healthcheck.py:/ops/healthcheck.py:ro
  depends_on:
    db: { condition: service_healthy }
    redis: { condition: service_healthy }
services:
  db:
    image: postgres:11
    environment: { POSTGRES_USER: preview, POSTGRES_PASSWORD: preview-only-password, POSTGRES_DB: main }
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U preview -d main"], interval: 3s, retries: 40 }
  redis:
    image: redis:7-alpine
    healthcheck: { test: ["CMD", "redis-cli", "ping"], interval: 3s, retries: 40 }
  mailpit:
    image: axllent/mailpit@sha256:<digest printed in Step 2>
    ports: ["${PREVIEW_MAIL_PORT:-8025}:8025"]
  web:
    <<: *backend
    command: python manage.py runserver 0.0.0.0:8000
    ports: ["${PREVIEW_API_PORT:-8010}:8000"]
    healthcheck: { test: ["CMD", "python", "/ops/healthcheck.py"], interval: 5s, retries: 60 }
  celery:
    <<: *backend
    command: celery -A shoonya_backend.celery worker -Q default,functions,reports --concurrency=2 --loglevel=info   # reports: seven report-mail tasks (review I2)
volumes:
  pgdata:
```

  `ops/preview/healthcheck.py`: opens `http://127.0.0.1:8000/users/account/me/fetch/` with a 3 s timeout; exit 0 on HTTP 401, 1 otherwise. `ops/preview/preview.env` (header comment "Preview and CI only. Dummy values; never used on a server."): `ENV=dev`, `SECRET_KEY=preview-only-dummy-secret-key-0123456789abcdef`, `SECRET_KEY_RESET_PASSWORD=preview-only-dummy-reset-key-0123456789abcdef`, `DB_HOST=db`, `DB_PORT=5432`, `DB_NAME=main`, `DB_USER=preview`, `DB_PASSWORD=preview-only-password`, `CELERY_BROKER_URL=redis://redis:6379`, `REDIS_HOST=redis`, `REDIS_PORT=6379`, `DEFAULT_CELERY_LOCK_TIMEOUT=60`, `LOGGING=false`, `EXPORT_DIR=/tmp/exports`, `EMAIL_HOST=mailpit`, `EMAIL_PORT=1025`, `EMAIL_USE_TLS=false`, `EMAIL_USE_SSL=false`, `DEFAULT_FROM_EMAIL=preview@preview.shoonya.invalid`, `DOMAIN=localhost:3010`, `API_URL=http://localhost:8010`, `FRONTEND_URL=http://localhost:3010`, `FRONTEND_URL_FOR_RESET_PASSWORD=http://localhost:3010`, `SEED_FRONTEND_URL=http://localhost:3010`, and the throttle overrides `LOGIN_THROTTLE_MINUTE=10000/min`, `LOGIN_THROTTLE_HOUR=100000/hour`, `SIGNUP_THROTTLE_MINUTE=10000/min`, `PASSWORD_CHANGE_THROTTLE_MINUTE=1000/min`, `PASSWORD_CHANGE_THROTTLE_HOUR=10000/hour`, `EMAIL_CHANGE_THROTTLE_MINUTE=1000/min`, `EMAIL_CHANGE_THROTTLE_HOUR=10000/hour` (the backend allows 10 logins per minute per address; every role login in the tests and the recorder counts, and the re-auth dialogs call the same endpoint).
- [ ] **Step 4: Implement `scripts/preview.sh`** (bash 3.2: no associative arrays, no `readlink -f`, no `timeout`). `up`: check `CORE_DIR/backend` (exit 3), `docker info` (exit 4: "start Docker Desktop: open -a Docker"), ports 8010/3010/8025 free unless already ours (`lsof -iTCP:<p> -sTCP:LISTEN`, exit 5 naming the port), `--reset` first runs `down -v`, `--build` adds `--build` to the first `up`; then the sequence from Step 1; waits up to 180 s for the health URL (exit 6, prints `docker compose ... logs --tail 50 web`); frontend: dev server in the background (`nohup env REACT_APP_BASE_URL=... PORT=... BROWSER=none npm start > ops/preview/.state/frontend.log 2>&1 &`, pid to `frontend.pid`), or `npx serve -s <dir> -l 3010` for `--bundle`, or for `--pr <n>`: `gh pr view <n> --repo sourav-dhar/shoonya-tp-studio --json headRefName`, newest successful CI run for that branch (`gh run list --repo ... --workflow CI --branch <ref> --status success --limit 1 --json databaseId`), `gh run download <id> --repo ... -n preview-bundle -D ops/preview/.state/bundle-pr<n>`, then serve it; waits for `http://localhost:3010` (dev server compile can take 60-120 s). Prints the summary block (`Preview ready`, App, API, Mail URLs). `down`: kill the pid if alive, `docker compose ... down --remove-orphans`. `status`: `docker compose ... ps` plus the frontend pid state. `logs`: `docker compose ... logs --tail 200 [service]`.
- [ ] **Step 5: Run** `bash scripts/tests/preview.test.sh` → `PASS 9/9`.
- [ ] **Step 6: Run it for real** (first image build takes several minutes). `scripts/preview.sh up --build` → ends with:

```
Preview ready
  App:  http://localhost:3010
  API:  http://localhost:8010
  Mail: http://localhost:8025
  (no data yet: the seed arrives with task 3.0-3)
```

  Then `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8010/users/account/me/fetch/` → `401`. `docker ps --format '{{.Names}}' | grep -c '^shoonya-preview-'` → `5`. The landing page opens at `http://localhost:3010`.
- [ ] **Step 7: Check stop and reset.** `scripts/preview.sh down` → `docker compose -p shoonya-preview ps -q | wc -l` → `0`, `lsof -iTCP:3010 -sTCP:LISTEN` prints nothing, `docker volume ls -q | grep -c shoonya-preview_pgdata` → `1` (data kept). `scripts/preview.sh up --reset` → the volume is recreated (its `CreatedAt` in `docker volume inspect` is new). The older local stack, if running, is untouched (`docker ps` still lists its containers).
- [ ] **Step 8: Docs and commit.** `PREVIEW.md`: prerequisites (Docker Desktop running, network access for the first clone of the backend into `../backend-preview`, Node), the commands, ports, what `--reset` deletes, how to see mail at `:8025`, troubleshooting (port taken, health timeout, first build time, a dirty backend clone). `git add ops/preview ops/ci/core-ref scripts/preview.sh scripts/tests/preview.test.sh docs/handoff/PREVIEW.md && git commit -m "chore(3.0-2): one-command preview stack for the backend and the frontend"`

---

### Task 3.0-3: The idempotent, guarded seed

**Files:**
- Create: `scripts/seed/seed_preview.py`, `scripts/seed/seed_rows.py`, `scripts/seed/accounts.local-ci-only.json`, `scripts/seed/verify_seed.py`, `scripts/seed/run-seed.sh`, `scripts/seed/test_seed.sh`
- Modify: `scripts/preview.sh` (`up` seeds after migrate unless `--no-seed`; new commands `seed`, `accounts`), `scripts/tests/preview.test.sh`, `docs/handoff/PREVIEW.md`

**Interfaces:**
- Consumes: the preview stack from 3.0-2.
- Produces: `scripts/seed/run-seed.sh <compose-file>...` (env `SEED_MANIFEST_OUT`, default `ops/preview/.state/manifest.json`): runs `docker compose -p shoonya-preview -f <files> exec -T -e SHOONYA_ALLOW_SEED=1 web python manage.py shell -c "import runpy; runpy.run_path('/seed/seed_preview.py', run_name='__main__')"`, echoes the log, writes the `SEED_MANIFEST` JSON to the output file, exits with the seed's code.
- Produces: seed exit codes `0` ok; `3` `SHOONYA_ALLOW_SEED` is not `1`; `4` neither `DEBUG` nor `ENV` in `dev|test|ci`; `5` `PROD_SECURITY` is on; `6` a user outside `@preview.shoonya.invalid` exists; `1` any other error (the whole run is one transaction, rolled back).
- Produces: stdout ends with exactly one line `SEED_MANIFEST <json>`; manifest (seedVersion 1): `{ "seedVersion": 1, "anchor": "2026-12-12T09:00:00Z", "org": { "main", "neighbour" }, "users": { <accountKey>: id }, "workspaces": { <key>: id }, "datasets": { <key>: id }, "projects": { <key>: id }, "counts": { "tasks": { <projectKey>: n }, "annotations": n, "dataItems": { <datasetKey>: n }, "notifications": { <accountKey>: { "total": n, "unread": n } } } }`.
- Produces: `scripts/seed/accounts.local-ci-only.json`: `{ "_warning": "LOCAL AND CI ONLY. Throwaway passwords for the seeded preview and CI databases. Never create these accounts on a live server.", "domain": "preview.shoonya.invalid", "accounts": { <key>: { "email", "password", "role", "first_name", "last_name", "languages": [...] } } }`. Passwords are `Preview-<key>-2026` (throwaway).
- Produces: the entity keys below, used by `e2e/routes.js`, the recorder and `e2e-real` specs.

**Seed content (all names end in "(seed)" so nobody mistakes them for real data; text rows are synthetic except a few plain Bengali sentences):**

| Account key | Role | Languages | Notes |
|---|---|---|---|
| `neighbour_owner` | 5 | English | created first, so the neighbour organisation gets id 1 (exposes the hard-coded org id 1, D6) |
| `annotator` | 1 | Kokborok, Bengali | member of most projects; 5 notifications (3 unread); bookmarks `qa-published` |
| `reviewer` | 2 | Kokborok, English | annotator and reviewer on `qa-published`, reviewer on `translation-review`, `audit-supercheck`; 2 notifications |
| `superchecker` | 3 | Kokborok | super-checker on `audit-supercheck` |
| `manager` | 4 | Bengali | manager of `kok-text`; 1 notification; one daily scheduled mail (workspace level) |
| `owner` | 5 | English, Kokborok | creator of the main organisation; **superuser** (`is_superuser=True`, `is_staff=True`), mirroring the live owner (review I5); 50 notifications (10 unread); bookmarks two projects; one weekly scheduled mail (organisation level); the role-5 account of `signInAs` and of the visual and axe runs |
| `owner_plain` | 5 | English | member of the main organisation, not its creator, **not** a superuser (review I5): shows what a plain role-5 owner sees |
| `admin` | 6 | English | no notifications (empty state) |
| `frozen` | 1 | Kokborok | in `frozen_users` of `kok-text` and `qa-published` |
| `inactive` | 1 | Kokborok | `is_active=False` (login answers "User is inactive.") |
| `unverified` | 1 | Kokborok | pending email change (`unverified_email` set) |
| `nolang` | 1 | none | member of nothing; target of add-member flows |
| `photo` | 1 | Bengali | `profile_photo` = `<SEED_FRONTEND_URL>/logo192.png` (a file in `public/`, served by the frontend in every mode; a Django static URL works only with DEBUG on, review M18) |
| `invited` | 1 | none | `has_accepted_invite=False`, pending `Invite` with code `seedinvite0001` |

Every user: `is_approved=True` (the login refuses unapproved users), `has_accepted_invite=True` unless noted, `invited_by=None` (the model defaults it to user id 1), `organization` = main (neighbour for `neighbour_owner`), `is_superuser=False` and `is_staff=False` except `owner`.

| Workspace key | Name | Notes |
|---|---|---|
| `kok-text` | Kokborok text (seed) | managers: manager; members: annotator, reviewer, superchecker, frozen, photo, manager; frozen: frozen; `public_analytics=True` |
| `bengali-text` | Bengali text (seed) | members: annotator, reviewer |
| `archived` | Archived workspace (seed) | `is_archived=True` |
| `empty` | Empty workspace (seed) | no projects |
| `neighbour` | Neighbour workspace (seed) | neighbour organisation |

| Dataset key | Type | Rows | Notes |
|---|---|---|---|
| `kok-sentences` | SentenceText | 40 | 20 Bengali script, 20 Latin script, marked synthetic |
| `bn-sentences` | SentenceText | 30 | plain Bengali sentences |
| `en-kok-pairs` | TranslationPair | 1,200 | English to Kokborok; enough for 1,000-row pages |
| `kok-qa` | QuestionAnswer | 60 | question, answer, some with context |
| `kok-qa-derived` | QuestionAnswer | 10 | `parent_instance_id` = `kok-qa` |
| `kok-summaries` | Summarization | 20 | |
| `mixed-audit` | TextAudit | 30 | mixed scripts (5 rows in Chakma script, Unicode block U+11100, review I5), digits, a replacement character, one 2,000-character row, one duplicate pair |
| `empty-sentences` | SentenceText | 0 | empty state |
| `speech` | SpeechConversation | 5 | audio URLs on `https://media.preview.shoonya.invalid/` (never fetched in tests) |
| `ocr-docs` | OCRDocument | 5 | image URLs on the same placeholder host |
| `neighbour-sentences` | SentenceText | 5 | neighbour organisation |

| Project key | Title | Type (mode) | Workspace, dataset | Stage, state | Members |
|---|---|---|---|---|---|
| `qa-published` | Kokborok QA review (seed) | QuestionAnswerEditing | kok-text, kok-qa | 1, published | annotators: annotator, reviewer, frozen; reviewers: reviewer |
| `translation-review` | English to Kokborok translation (seed) | TranslationEditing | kok-text, en-kok-pairs (batch 1 of 200) | 2, published | annotators: annotator; reviewers: reviewer |
| `audit-supercheck` | Text audit with super-check (seed) | TextAuditing | kok-text, mixed-audit | 3, published | annotators: annotator; reviewers: reviewer; super-checkers: superchecker |
| `summaries-draft` | Kokborok summaries, draft (seed) | SummarizationEditing | kok-text, kok-summaries | 1, not published | none |
| `bn-mono-translation` | Bengali to Kokborok (seed) | MonolingualTranslation | bengali-text, bn-sentences | 1, published | annotators: annotator |
| `contextual` | Contextual translation (seed) | ContextualTranslationEditing | bengali-text, en-kok-pairs (batch 2 of 60) | 1, published | annotators: reviewer |
| `collection` | Kokborok sentence collection (seed) | MonolingualCollection (Collection) | kok-text, none | 1, published | annotators: annotator |
| `archived` | Archived project (seed) | QuestionAnswerEditing | kok-text, kok-qa-derived | 1, archived | annotators: annotator |
| `no-unassigned` | Fully assigned project (seed) | TranslationEditing | kok-text, en-kok-pairs (batch 3 of 10) | 1, published, all 10 tasks assigned | annotators: annotator |
| `acoustic` | Audio transcription (seed) | AcousticNormalisedTranscriptionEditing | kok-text, speech | 1, published | annotators: annotator |
| `ocr` | OCR transcription (seed) | OCRTranscriptionEditing | bengali-text, ocr-docs | 1, published | annotators: annotator |
| `neighbour` | Neighbour project (seed) | MonolingualTranslation | neighbour, neighbour-sentences | 1, published | annotators: neighbour_owner |

Annotations (anchor-dated, spread over 2026-08-15 to 2026-12-12): `qa-published` tasks 1-20 `labeled` (task `annotated`), 21-25 `draft`, 26-28 `skipped`, 29-35 assigned without annotation, the rest unassigned; `translation-review` 60 labeled, of which reviewer annotations are `accepted` 20, `accepted_with_minor_changes` 10, `accepted_with_major_changes` 5, `to_be_revised` 5 (task `reviewed` where accepted); `audit-supercheck` 30 labeled, 30 reviewed `accepted`, super-check `validated` 10, `validated_with_changes` 5, `rejected` 5 (task `super_checked` where validated). Every reviewed and super-checked task gets `correct_annotation` set the way the review and super-check views set it (`projects/views.py:3897-3936`; review I5). Notifications as in the account table, titles `"<project id>-<text>"`, `on_click` `<SEED_FRONTEND_URL>/#/projects/<id>`, read ones with `seen_json = { "<user id>": true }`. Bookmarks: annotator→`qa-published`, owner→`qa-published` and `translation-review`.

- [ ] **Step 1: Write the accounts file** exactly as specified (14 keys). Add it to `PREVIEW.md` by reference only (the doc prints emails and roles, and says "passwords: see `scripts/seed/accounts.local-ci-only.json`").
- [ ] **Step 2: Write the failing seed test** `scripts/seed/test_seed.sh` (needs `scripts/preview.sh up --reset --no-frontend --no-seed`; `C="docker compose -p shoonya-preview -f ops/preview/compose.preview.yml"`; `RUN='python manage.py shell -c "import runpy; runpy.run_path(\"/seed/seed_preview.py\", run_name=\"__main__\")"'`):
  - `refuses without SHOONYA_ALLOW_SEED`: `$C exec -T web sh -c "$RUN"` → exit 3, output contains `refusing to seed: SHOONYA_ALLOW_SEED is not 1`.
  - `refuses outside dev, test or ci`: `$C exec -T -e SHOONYA_ALLOW_SEED=1 -e ENV=prod web ...` → exit 4, `refusing to seed: not a dev, test or ci environment`.
  - `refuses with PROD_SECURITY on`: `-e SHOONYA_ALLOW_SEED=1 -e PROD_SECURITY=true` → exit 5.
  - `refuses when a non-seed user exists`: create `outsider@example.invalid` in the shell, run the seed with `SHOONYA_ALLOW_SEED=1` → exit 6, message `refusing to seed: 1 user(s) outside @preview.shoonya.invalid exist`; the user count before and after is equal; then delete the outsider.
  - `seeds and verifies`: `scripts/seed/run-seed.sh ops/preview/compose.preview.yml` → exit 0; `$C exec -T web python manage.py shell -c "import runpy; runpy.run_path('/seed/verify_seed.py', run_name='__main__')"` → last line `verify: OK (<n> checks)`.
  - `a second run is idempotent`: copy the manifest, run again → exit 0, `diff` of the two manifests is empty, verify still OK.
  Run `bash scripts/seed/test_seed.sh` → FAIL (no seed).
- [ ] **Step 3: Implement the guard** at the top of `seed_preview.py` (before any write; codes and messages as in Interfaces; the `ENV` check reads `os.environ["ENV"]`, the `DEBUG` check `django.conf.settings.DEBUG`, `PROD_SECURITY` from `settings.PROD_SECURITY`; exit with `sys.exit(code)`, which ends `manage.py shell` with that code). Run the test → the four refusal cases pass.
- [ ] **Step 4: Implement the data** in `seed_preview.py` with rows from `seed_rows.py`. Decisions the implementer cannot guess:
  - Order: `neighbour_owner` user and the neighbour organisation first, then the main organisation "Shoonya TP preview (seed)" owned by `owner`, then the other users.
  - Everything runs inside one `transaction.atomic()`. Every object is found or created by its natural key (email, organisation title, workspace name, `instance_name`, project title); children (rows, tasks, annotations) are created only when their parent was created in this run, so a second run changes nothing.
  - Before creating a project, assert that the registry's input dataset type for the project type matches the dataset's `dataset_type` (`projects.registry_helper.ProjectRegistry.get_instance()`); abort with a clear message otherwise.
  - Tasks: create the `Project` row with the same fields the view's `create` sets (`projects/views.py` `ProjectViewSet.create`), add `dataset_id`, then call `projects.tasks.create_parameters_for_task_creation(project_type=..., dataset_instance_ids=[id], filter_string="", sampling_mode=<"f" or "b">, sampling_parameters=<None or {"batch_size": n, "batch_number": [k]}>, variable_parameters={}, project_id=p.id, automatic_annotation_creation_mode=None)` directly, not `.delay()`: it runs in-process, so no Celery worker or broker is needed. Collection-mode projects get no call (as in the view).
  - Annotation `result`: built from the project's `label_config` after task creation: for every `<TextArea name="X" toName="Y">` an item `{ "id": "seed-<n>", "type": "textarea", "from_name": "X", "to_name": "Y", "value": { "text": [<row text>] } }`; for every `<Choices name="X" toName="Y">` an item with `"type": "choices"` and `"value": { "choices": [<first Choice value>] }`. Reviewer annotations use `annotation_type=2` and `parent_annotation` = the annotator's; super-check ones `annotation_type=3`.
  - Time: no `now()`. After creating rows, set `created_at`, `updated_at`, `annotated_at`, `date_joined`, `published_at`, notification `created_at` and `bookmarked_at` with `QuerySet.update()` (it bypasses `auto_now` and `auto_now_add`); the day offset for item `i` is `(i * 7) % 120` days before the anchor.
  - Scheduled mails: create them through the real view, `rest_framework.test.APIClient` with `force_authenticate(user)`, `POST /users/<id>/schedule_mail/` with the body the view reads (`report_level`, `id`, `project_type`, `schedule`, `schedule_day`; read `users/views.py` `schedule_mail`): owner weekly at organisation level, manager daily at workspace level.
  - The manifest is printed last, keys sorted (`json.dumps(..., sort_keys=True)`).
- [ ] **Step 5: Implement `verify_seed.py`** with one named check per line of the tables above (counts per entity, account flags, frozen membership, archived states, `en-kok-pairs` has at least 1,000 rows, annotations span at least 3 calendar months, no seeded timestamp later than anchor + 1 day, notification totals and unread counts, bookmarks 3, scheduled mails 2, pending invites 1). Output `verify: OK (<n> checks)` or each failure and exit 1.
- [ ] **Step 6: Run** `bash scripts/seed/test_seed.sh` → `PASS 6/6`.
- [ ] **Step 7: Wire it into the preview.** `scripts/preview.sh up` runs `scripts/seed/run-seed.sh ops/preview/compose.preview.yml` after `up -d --wait web celery` (skip with `--no-seed`), then prints the accounts table; `scripts/preview.sh seed` reruns it; `scripts/preview.sh accounts` prints it (read with `node -e`, columns role, key, email, password). Update the dry-run tests (`up --reset` now shows `scripts/seed/run-seed.sh`; add `seed exit 6 explains itself`: the message says a user outside `@preview.shoonya.invalid` exists, often from an invite sent during a preview, and to run `scripts/preview.sh up --reset`) → `PASS 11/11`.
- [ ] **Step 8: Walk it.** `scripts/preview.sh up --reset` → the summary ends with the 14 accounts. Log in at `http://localhost:3010` as `owner`: the project list shows the 10 non-archived main-organisation projects, never "Neighbour project (seed)"; as `annotator`: "Kokborok QA review (seed)" is listed first (bookmarked); the notifications bell shows unread items. Open `/#/projects/<qa-published id>` as owner, then the Reports and Analytics tabs, and Admin > Annotation Details for one labelled task: none answers 500 (`scripts/preview.sh logs web | grep -c " 500 "` → `0`). Any page that fails goes to `KNOWN-ISSUES.md` with the traceback's last line.
- [ ] **Step 9: Commit.** `git add scripts/seed scripts/preview.sh scripts/tests/preview.test.sh docs/handoff/PREVIEW.md && git commit -m "chore(3.0-3): guarded, idempotent preview seed with one account per role"`

---

### Task 3.0-4: Role-aware fixtures recorded from the real backend

**Files:**
- Create: `e2e/support/requestKey.js`, `e2e/support/requestKey.test.js`, `e2e/support/shape.js`, `e2e/support/shape.test.js`, `e2e/support/session.js`, `e2e/routes.js`, `e2e/support/routes.test.js`
- Create: `scripts/fixtures/discover.js`, `scripts/fixtures/record.js`, `scripts/fixtures/sanitise.js`, `scripts/fixtures/sanitise.test.js`
- Create: `e2e/fixtures/requests.json`, `e2e/fixtures/real/role-1.json` to `role-6.json`, `e2e/fixtures/real/manifest.json`, `e2e/fixtures/real/meta.json`, `e2e/roles-smoke.spec.js`
- Create (review): `e2e/support/clock.js` (`FIXED_NOW`, `fixClock(page)`), `ops/ci/compose.ci.yml` (moved here from 3.0-5 so fixtures are recorded with `ENV=ci`, DEBUG off, as CI runs: review M18)
- Modify: `e2e/support/mockApi.js`, `package.json` (`test:scripts` also runs `e2e/support/**/*.test.js`; `fixtures:discover`, `fixtures:record`), `docs/handoff/TESTING.md`

**Interfaces:**
- Consumes: the seeded preview (3.0-3), `scripts/seed/accounts.local-ci-only.json`, `ops/preview/.state/manifest.json`, `ops/preview/.state/{core-sha,env}` and `ops/ci/core-ref` (3.0-2).
- Produces (review I4): `FIXED_NOW = "2026-12-15T10:00:00+05:30"` and `fixClock(page)` (`page.clock.setFixedTime(new Date(FIXED_NOW))`) in `e2e/support/clock.js`; `discover.js`, `mockApi` in role mode and the visual specs call it before the first navigation.
- Produces: `requestKey({ method, url, body }) -> string` = `"<METHOD> <pathname>"` + (`"?" + query params sorted by name then value`, when any) + (`" #" + first 10 hex of sha1(canonical JSON body)`, when a JSON body exists); host ignored. Canonical JSON = keys sorted recursively.
- Produces: `shapeOf(value) -> Shape` and `diffShapes(expected, actual, path = "$") -> string[]` in `e2e/support/shape.js`. Shapes: `"string" | "number" | "boolean" | "null" | { array: Shape | null } | { object: { [key]: Shape } } | { union: Shape[] }`; an array's element shape merges all elements (objects: union of keys; differing primitives: a sorted `union`).
- Produces: `mockApi(page, opts) -> Promise<MockHandle>` in `e2e/support/mockApi.js`. `opts = { login?: "ok"|"fail"|"noMessage"|"networkError", session?: "valid"|"expired", role?: 1|2|3|4|5|6, strict?: boolean (default true when role is set), overrides?: { [key]: { status?, body?, delayMs? } | (req) => ({ status, body }) } }`. Without `role` the behaviour is byte-for-byte today's (role 5 `ME`, `[]` for GET, `{}` otherwise), so existing specs do not change; with `role` it calls `fixClock(page)` first (review I4). Override lookup: exact `requestKey`, then `"<METHOD> <pathname>"` ignoring query and body, then keys ending in `*` as prefixes. `MockHandle = { calls: Array<{ method, key, url, body }>, unmatched: string[], expectNoUnmatched(): void }`; an unmatched request in strict mode answers `501 { "mockApi": "no fixture", "key": <key> }`.
- Produces: `signInAs(page, role, { route = "/projects" } = {})` in `e2e/support/session.js`: plants `shoonya_access_token`, `shoonya_refresh_token` and `email_id` (the role's seed email) once per tab (same `sessionStorage` guard as `e2e/session.spec.js`), then `page.goto("/#" + route)`. Role-to-account map: 1 `annotator`, 2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner`, 6 `admin`.
- Produces: `e2e/routes.js` exporting `ROUTES`, `resolvePath(route, manifest, role) -> string` and `runSteps(page, route) -> Promise<void>`. Entry: `{ id, path, roles = [5, 1] (D15 default; `[6, 1]` for views only role 6 may open: `datasets-automate`, `create-dataset-and-project`), widths?: Array<1440 | 390> (default both), tab?: string, steps?: Step[], ready?: { role?, name?, text? }, dense?: boolean, visual?: { maxDiffPixels?, mask?: string[], reason: string } }`; `path` placeholders `{projects.qa-published}` (manifest dot path) and `{self}` (the role's own user id). Review I10, interaction states: `Step = { click: { role, name } } | { fill: { label, value } } | { press: string } | { waitFor: { role?, name?, text? } }`; `tab: "X"` is shorthand for a first step `{ click: { role: "tab", name: "X" } }`, run before any `steps`. `runSteps` performs them after the first `waitForStable`, then waits again; `discover.js` and the 3.0-6 specs call it, so a view can be an open menu, popover, dialog, snackbar or panel.
- Produces: fixture files. `role-N.json` = `{ "<requestKey>": { "status": number, "body": any } }`, keys sorted, two-space JSON; `manifest.json` = the seed manifest; `meta.json` = `{ "coreRef": "<the sha in ops/ci/core-ref>", "seedVersion": 1 }` (no timestamps, so re-recording is byte-identical). `requests.json` = sorted array of `{ key, method, path, body?, roles: number[], readOnly: boolean, note? }`.
- Produces: CLIs `node scripts/fixtures/discover.js [--api http://localhost:8010] [--web http://localhost:3010]` and `node scripts/fixtures/record.js [--api http://localhost:8010]`.

The 24 base views in `e2e/routes.js` (ids are permanent; tab and interaction-state views are added by the cards that restyle them):

| id | path | id | path |
|---|---|---|---|
| `profile-self` | `/profile/{self}` | `workspaces` | `/workspaces` |
| `profile-other` | `/profile/{users.reviewer}` | `workspace-details` | `/workspaces/{workspaces.kok-text}` |
| `edit-profile` | `/edit-profile` | `workspace-settings` | `/workspaces/{workspaces.kok-text}/workspacesetting` |
| `change-password` | `/Change-Password` | `my-organization` | `/my-organization/{org.main}` |
| `progress-self` | `/progress/{self}` | `admin` | `/admin` |
| `progress-other` | `/progress/{users.reviewer}` | `datasets` | `/datasets` |
| `projects` | `/projects` | `dataset-details` | `/datasets/{datasets.kok-qa}` |
| `project-details` | `/projects/{projects.qa-published}` | `dataset-settings` | `/datasets/{datasets.kok-qa}/datasetsetting` |
| `project-settings` | `/projects/{projects.qa-published}/projectsetting` | `create-dataset-instance` | `/create-Dataset-Instance-Button` |
| `create-annotation-project` | `/create-annotation-project/{workspaces.kok-text}` | `datasets-automate` | `/datasets/automate` |
| `create-collection-project` | `/create-collection-project/{workspaces.kok-text}` | `create-dataset-and-project` | `/datasets/create-dataset-and-project` |
| `analytics` | `/analytics` | `transliteration` | `/transliteration/` |

`dense: true` on `projects`, `project-details`, `workspace-details`, `my-organization`, `admin`, `datasets`, `dataset-details` and `analytics` (the large-text checks of 3.0-6 run on these).

- [ ] **Step 1: Write the failing unit tests** (Node test runner):
  - `e2e/support/requestKey.test.js`: `query parameters are sorted` (`GET http://api.test/projects/projects_list/optimized/?project_type=A&archived_projects=false` → `GET /projects/projects_list/optimized/?archived_projects=false&project_type=A`); `the host is ignored` (same key for `http://localhost:8010/...`); `a JSON body adds a stable hash` (`{b:1,a:2}` and `{a:2,b:1}` give the same key, and the key ends in ` #` plus 10 hex characters); `no body, no hash`.
  - `e2e/support/shape.test.js`: `identical shapes have no diff`; `a missing key is reported` (`{a:1}` vs `{}` → `["$.a: expected number, live missing"]`); `a type change is reported` (`{a:1}` vs `{a:"1"}` → `["$.a: expected number, live string"]`); `array elements are merged` (`[{a:1},{b:"x"}]` → `{ array: { object: { a: "number", b: "string" } } }`); `an empty array is compatible with any array`.
  - `scripts/fixtures/sanitise.test.js`: `the API origin becomes http://api.test`; `the seed frontend origin becomes root-relative` (`http://localhost:3010/logo192.png` → `/logo192.png`, `http://localhost:3010/#/projects/7` → `/#/projects/7`, so the photo and notification links work on any port); `JWT strings are masked` (`"eyJa.eyJb.c"` → `"<jwt>"`); `a timestamp after the anchor plus one day becomes the anchor and is reported`.
  - `e2e/support/routes.test.js`: `ids are unique`; `every placeholder resolves against e2e/fixtures/real/manifest.json` (skipped with a message until the manifest exists; it exists after Step 5); `{self} resolves to the role's own id`; `tab expands to one click step`; `every step has exactly one action`; `widths only take 1440 and 390`; `tab runs before steps when both are set`.
  Run `npm run test:scripts` → these FAIL.
- [ ] **Step 2: Implement** `requestKey.js`, `shape.js`, `sanitise.js` (`sanitise(body, { apiOrigin, anchor }) -> { body, warnings: string[] }`) and `routes.js` (`resolvePath`). Run → pass.
- [ ] **Step 3: Implement `discover.js`.** Playwright `chromium.launch()`; for roles 1-6: log in through `POST <api>/users/auth/jwt/create` with the role's account, plant the tokens with `addInitScript`, call `fixClock(page)`, visit every `ROUTES` entry resolved for that role, wait for `networkidle` plus 1 s, run its steps (`runSteps`), wait again, collect every request to the API origin (method, URL, `postData`). Merge into `requests.json`: union of roles per key; `readOnly` defaults to `method === "GET"`, and to `true` for POSTs whose path contains one of `get_analytics`, `user_analytics`, `cumulative_tasks_count`, `periodical_tasks_count`, `performance_analytics_data`, `get_data_items`, `project_analytics`, `quality_reports`; other mutations get `readOnly: false` and `note: "mutation: not recorded; tests give an override"`. Never flip an existing entry's `readOnly`.
- [ ] **Step 4: Implement `record.js`.** First it refuses (exit 1, message naming the problem) unless `ops/preview/.state/core-sha` equals `ops/ci/core-ref`, `git -C <CORE_DIR> status --porcelain` is empty and `ops/preview/.state/env` is `ci` (review B2, M18). Then for roles 1-6: log in, replay every `readOnly` request listed for that role with `Authorization: JWT <access>`, store `{ status, body }` after `sanitise`; skip non-JSON with a warning; write the six role files, copy the seed manifest, write `meta.json` (`coreRef` = the pin).
- [ ] **Step 5: Record against a fresh seed.** `scripts/preview.sh up --reset --ci-env && npm run fixtures:discover && npm run fixtures:record` → prints per role `recorded <n> responses`; no warnings about timestamps (if any appear, fix the seed so it sets that timestamp, then rerun). Run `npm run fixtures:record` again → `git status --porcelain e2e/fixtures` prints nothing (deterministic).
- [ ] **Step 6: Extend `mockApi`.** Keep the legacy path untouched; add the role mode as specified. Write `e2e/roles-smoke.spec.js` first:

```js
const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { signInAs } = require("./support/session");

// Roles that belong to (or administer) the QA project see it on the first page.
const SEES_QA = new Set([1, 2, 5, 6]);
for (const role of [1, 2, 3, 4, 5, 6]) {
  test(`role ${role} sees the project list from recorded fixtures`, async ({ page }) => {
    const api = await mockApi(page, { role });
    await signInAs(page, role, { route: "/projects" });
    if (SEES_QA.has(role)) await expect(page.getByText("Kokborok QA review (seed)")).toBeVisible();
    await page.waitForLoadState("networkidle");
    api.expectNoUnmatched();
  });
}
test("the legacy mode still answers role 5 and empty lists", async ({ page }) => {
  const api = await mockApi(page);
  await signInAs(page, 5, { route: "/projects" });
  await page.waitForLoadState("networkidle");
  expect(api.calls.some((c) => c.key === "GET /users/account/me/fetch/")).toBe(true);
});
```

  Run before implementing (`npm run build:e2e && npx playwright test e2e/roles-smoke.spec.js --project=desktop`) → FAIL (`mockApi` ignores `role`); implement; run → `7 passed`. Then the whole mocked suite `npx playwright test --project=desktop --project=mobile` → all pass (legacy specs unchanged).
- [ ] **Step 7: Document and commit.** `TESTING.md`, section "Fixtures": what is recorded, when to re-record (a card that adds a view or changes the requests a screen makes; a contract failure), the exact refresh sequence (`scripts/preview.sh up --reset`, `npm run fixtures:discover`, `npm run fixtures:record`, review `git diff e2e/fixtures`), and the rule that mutation responses are written in each test as `overrides`. Bump `docs/handoff/test-baseline.json` (`desktop` +7, `mobile` +7). `git add e2e/support e2e/routes.js e2e/fixtures e2e/roles-smoke.spec.js scripts/fixtures ops/ci/compose.ci.yml package.json docs/handoff && git commit -m "test(3.0-4): role-aware fixtures recorded from the seeded backend"`

---

### Task 3.0-5: The `e2e-real` job and the contract test

**Files:**
- Create: `e2e-real/support/accounts.js`, `e2e-real/support/login.js`, `e2e-real/login.spec.js`, `e2e-real/projects.spec.js`, `e2e-real/contract.spec.js`, `scripts/e2e-real.sh`
- Modify: `playwright.config.js`, `.github/workflows/ci.yml`, `package.json` (`e2e:real`), `docs/handoff/TESTING.md`, `docs/handoff/test-baseline.json`

**Interfaces:**
- Consumes: `requestKey`, `shapeOf`, `diffShapes` (3.0-4), `run-seed.sh` and the accounts file (3.0-3), the `preview-bundle` artifact (3.0-1).
- Produces: `E2E_REAL=1` switches `playwright.config.js` to webServer `npx serve -s build-real -l 4174`, baseURL `http://localhost:4174`, `workers: 1`, `trace: "retain-on-failure"`, `timezoneId: "Asia/Kolkata"`, `locale: "en-IN"`, and two projects: `contract` (`testDir: "e2e-real"`, `testMatch: /contract\.spec\.js/`) and `real` (`testDir: "e2e-real"`, `testIgnore: /contract\.spec\.js/`, `dependencies: ["contract"]`). Without `E2E_REAL` nothing changes.
- Produces: `account(key) -> { email, password, role }` and `manifest() -> object` (path `process.env.SEED_MANIFEST || "ops/preview/.state/manifest.json"`) in `e2e-real/support/accounts.js`; `loginViaUi(page, key)` and `apiToken(request, key) -> Promise<string>` in `e2e-real/support/login.js`.
- Produces: `scripts/e2e-real.sh [--rebuild] [playwright args]`: builds `build-real` (`BUILD_PATH=build-real REACT_APP_BASE_URL=http://localhost:${PREVIEW_API_PORT:-8010}`, plus the CI build env of 3.0-1) when missing or with `--rebuild`, checks the API health (`401` from `/users/account/me/fetch/`; otherwise "start the preview: scripts/preview.sh up"), runs `E2E_REAL=1 npx playwright test "$@"`.
- Produces: CI job `e2e-real`; workflow input `core_ref` (default empty: the sha in `ops/ci/core-ref`; review B2).

- [ ] **Step 1: Write the specs first** (they pin today's behaviour on the seeded backend):
  - `e2e-real/login.spec.js`: for each of `annotator` 1, `reviewer` 2, `superchecker` 3, `manager` 4, `owner` 5, `admin` 6: `"<key> (role <n>) logs in and lands on the project list"` → `loginViaUi`, `await expect(page).toHaveURL(/#\/projects$/)`, and for annotator, reviewer and owner `await expect(page.getByText("Kokborok QA review (seed)")).toBeVisible()`. Plus `an inactive account is refused with the server's message` (`inactive` → `getByText("User is inactive.")` visible, URL still `#/`) and `a wrong password shows the server's message` (`Incorrect email or password.`).
  - `e2e-real/projects.spec.js`: `the owner sees no project of another organisation` (list contains "Kokborok QA review (seed)", never "Neighbour project (seed)"); `an annotator sees a published project they belong to` ("Kokborok QA review (seed)" visible).
  - `e2e-real/contract.spec.js`, first (review B2): `fixtures come from the pinned backend and this seed`: `e2e/fixtures/real/meta.json` `coreRef` equals `ops/ci/core-ref`, and the live seed manifest (`SEED_MANIFEST`) deep-equals `e2e/fixtures/real/manifest.json` (ids shift after any rolled-back seed run, because Postgres sequences are not transactional, so a mismatch means "re-record", not "flaky"). Then one test per role, `"role <n> fixtures match the live response shapes"`: log in with `apiToken`, replay every key in `e2e/fixtures/real/role-<n>.json` (method and path from the key, body from `e2e/fixtures/requests.json`), collect `"<key>: status <a> -> <b>"` and `diffShapes(shapeOf(fixture.body), shapeOf(live), key + " $")`, then `expect(diffs).toEqual([])`.
- [ ] **Step 2: Run them locally** against the preview: `scripts/preview.sh up --reset && scripts/e2e-real.sh` → FAIL before the config switch exists (`No tests found` or webServer error); implement the config switch, `accounts.js`, `login.js`, `scripts/e2e-real.sh`; run → `contract` 7 passed, `real` 10 passed.
- [ ] **Step 3: Prove the contract catches drift, then undo.** Delete one key from the first object of any `role-6.json` body, rerun `scripts/e2e-real.sh --project=contract` → FAIL with `$...<key>: expected missing, live <type>`; `git checkout e2e/fixtures` → pass.
- [ ] **Step 4: Check `ops/ci/compose.ci.yml`** (created in 3.0-4b; override): for `web` and `celery`, `pull_policy: never` and `environment: { ENV: ci, ALLOWED_HOSTS: "localhost,127.0.0.1,web,testserver" }` (with `ENV=ci` Django runs with `DEBUG` off, like the server; the seed guard accepts `ci`).
- [ ] **Step 5: Add the job to `ci.yml`.** Migrations run in the background while Node and the browser install, to stay near 12 minutes of job time (about 17 minutes wall time from push including `build`; the first run with a cold image cache takes longer):

```yaml
  e2e-real:
    name: e2e-real
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 25
    env:
      CI: true
      CORE_REF: ${{ inputs.core_ref }}   # empty: read ops/ci/core-ref below (review B2)
      CORE_DIR: ${{ github.workspace }}/core
      SEED_MANIFEST: ${{ github.workspace }}/ops/preview/.state/manifest.json
      DC: docker compose -p shoonya-preview -f ops/preview/compose.preview.yml -f ops/ci/compose.ci.yml
    steps:
      - uses: actions/checkout@v4
      - name: Backend version
        run: echo "CORE_REF=${CORE_REF:-$(cat ops/ci/core-ref)}" >> "$GITHUB_ENV"
      - uses: actions/checkout@v4
        with: { repository: sourav-dhar/shoonya-tp-core, ref: "${{ env.CORE_REF }}", path: core }
      - run: echo "Backend ${CORE_REF} = $(git -C core rev-parse HEAD)" | tee -a "$GITHUB_STEP_SUMMARY"
      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v6
        with:
          context: core/backend
          tags: shoonya-core:preview
          load: true
          cache-from: type=gha,scope=shoonya-core
          cache-to: type=gha,scope=shoonya-core,mode=max
      - run: $DC up -d --no-build --wait db redis mailpit
      - name: Migrate (background)
        run: nohup sh -c "$DC run --rm --no-deps web python manage.py migrate --noinput > migrate.log 2>&1; echo \$? > migrate.exit" >/dev/null 2>&1 &
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/download-artifact@v4
        with: { name: preview-bundle, path: build-real }
      - id: pw
        run: echo "version=$(node -p "require('./package-lock.json').packages['node_modules/playwright-core'].version")" >> "$GITHUB_OUTPUT"
      - uses: actions/cache@v4
        with: { path: ~/.cache/ms-playwright, key: "playwright-${{ runner.os }}-${{ steps.pw.outputs.version }}" }
      - run: npx playwright install --with-deps chromium
      - name: Wait for migrations
        run: |
          for i in $(seq 1 120); do [ -f migrate.exit ] && break; sleep 2; done
          cat migrate.log; test "$(cat migrate.exit)" = 0
      - run: $DC up -d --no-build --wait web celery
      - run: scripts/seed/run-seed.sh ops/preview/compose.preview.yml ops/ci/compose.ci.yml
      - run: npx playwright test
        env: { E2E_REAL: "1" }
      - if: always()
        run: node scripts/ci/flaky-report.js reports/pw-results.json ${{ github.event_name == 'pull_request' && '--fail' || '' }}
      - if: failure()
        run: $DC logs --no-color --timestamps > backend-logs.txt
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: e2e-real-report, path: "playwright-report/\ntest-results/\nbackend-logs.txt\nmigrate.log", retention-days: 7 }
      - if: always()
        run: $DC down -v
```

  (`scripts/seed/run-seed.sh` must pass every compose file it gets with `-f`; its `-p shoonya-preview` matches `DC`.) Bump `docs/handoff/test-baseline.json` with `"contract": 7, "real": 10`, and add a count check to the job (`--playwright` from `E2E_REAL=1 npx playwright test --list --reporter=json`).
- [ ] **Step 6: Verify on the PR.** `gh pr checks <n> --repo sourav-dhar/shoonya-tp-studio` → `e2e-real` passes; `gh run view <run-id> --repo sourav-dhar/shoonya-tp-studio --json jobs --jq '.jobs[] | select(.name=="e2e-real") | [.startedAt,.completedAt]'` shows at most about 12 minutes with a warm cache. Re-run the workflow with `gh workflow run CI --repo sourav-dhar/shoonya-tp-studio --ref <branch> -f core_ref=<backend sha>` → the summary names that sha.
- [ ] **Step 7: Commit.** `git add ops/ci e2e-real scripts/e2e-real.sh playwright.config.js .github/workflows/ci.yml package.json docs/handoff && git commit -m "test(3.0-5): real-backend CI job, login per role and the fixture contract"`

---

### Task 3.0-6: Visual baselines, axe on every route, 360 px and large-text checks

**Files:**
- Create: `e2e/support/visual.js`, `e2e/support/layout.js`, `e2e/support/ratchet.js`, `e2e/support/ratchet.test.js`, `e2e/visual.spec.js`, `e2e/a11y-routes.spec.js`, `e2e/layout-routes.spec.js`, `e2e/a11y-baseline.json`, `e2e/layout-baseline.json`, `e2e/__screenshots__/visual-1440/*.png`, `e2e/__screenshots__/visual-390/*.png`
- Create: `scripts/visual-update.sh`, `scripts/tests/visual-update.test.sh`, `scripts/visual/gallery.js`, `scripts/visual/gallery.test.js`, `scripts/ci/check-ratchet-growth.js`, `scripts/ci/check-baseline-scope.js`, `scripts/ci/check-baseline-scope.test.js`
- Modify: `playwright.config.js`, `.github/workflows/ci.yml` (jobs `visual` and `visual-update`, input `visual_update`; `lint` also runs the ratchet-growth check), `package.json` (`e2e:visual`), `docs/handoff/TESTING.md`, `docs/handoff/test-baseline.json`

**Interfaces:**
- Consumes: `ROUTES`, `resolvePath`, `runSteps`, `fixClock`, `mockApi` role mode, `signInAs` (3.0-4).
- Produces: `preparePage(page)` in `e2e/support/visual.js`: `fixClock(page)` (`FIXED_NOW`, 3.0-4a), `page.emulateMedia({ reducedMotion: "reduce" })`, and after navigation a style tag `*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}`. `waitForStable(page, route)`: the route's `ready` locator when given, `document.fonts.ready`, `networkidle`, and `.MuiCircularProgress-root` count 0; then `runSteps(page, route)` and the same waits again.
- Produces: `horizontalOverflow(page, width) -> number` (the existing calculation from `e2e/responsive.spec.js`, moved here), `setRootFontSize(page, px)`, `expectInViewport(locator, width)` in `e2e/support/layout.js`.
- Produces (review I12): `ratchet(baseline, key, actual) -> { added: string[], fixed: string[] }` in `e2e/support/ratchet.js`, where `actual` is `{ [ruleId]: count }` (axe: nodes per rule; layout: `{ overflow: 1 }`); `added` lists `"<rule>: <before> -> <after>"` for every rule whose count grew (so a second instance of an existing violation fails), `fixed` every rule whose count dropped. Baseline files `e2e/a11y-baseline.json` and `e2e/layout-baseline.json`, both `{ "<routeId>|role<r>[|<check>]": { "<rule id>": count } }`. `RATCHET_WRITE=1` makes the two specs write the current results instead of asserting (used here once, and by a task to remove entries it fixed).
- Produces: `node scripts/ci/check-ratchet-growth.js <file>... --against <ref>` (fails when any key's rule count grows compared with `<ref>`; a new key with any count is growth).
- Produces: Playwright projects `visual-1440` (Desktop Chrome, viewport 1440×900, `deviceScaleFactor: 1`) and `visual-390` (viewport 390×844, `deviceScaleFactor: 1`, `isMobile: true`, `hasTouch: true`), both `testMatch: /visual\.spec\.js/`, `timezoneId: "Asia/Kolkata"`, `locale: "en-IN"`; `desktop` and `mobile` gain `testIgnore` for `visual.spec.js`; config `snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}"` and `expect.toHaveScreenshot: { maxDiffPixels: 0, threshold: 0.1, animations: "disabled", caret: "hide", scale: "css" }`. Screenshot name `<routeId>--role<r>.png`; a view with `widths` is shot only at those widths.
- Produces (review B1): baselines are written **only in CI on amd64**. `ci.yml`'s `workflow_dispatch` gains the input `visual_update` (a `-g` pattern, or `all`); the job `visual-update` runs only when it is set, in `mcr.microsoft.com/playwright:v1.66.0-noble` on `ubuntu-latest` (amd64), runs `npx playwright test --project=visual-1440 --project=visual-390 --update-snapshots` (with `-g <pattern>` unless `all`) and uploads the changed and new PNGs (`git status --porcelain e2e/__screenshots__`) as artifact `visual-baselines`. `scripts/visual-update.sh [--check [--platform linux/amd64] | --update <pattern> | --update-all]`: `--update`/`--update-all` require a pushed branch with no unpushed commits, run `gh workflow run CI --repo sourav-dhar/shoonya-tp-studio --ref <branch> -f visual_update=<pattern|all>`, wait with `gh run watch`, then `gh run download <id> --repo ... -n visual-baselines` into `e2e/__screenshots__/` and print the changed files; `--check` (debugging only; CI is the authority) re-executes itself as `bash scripts/visual-update.sh --inside check` in the same image with `docker run --platform linux/amd64 --rm --ipc=host -v "$PWD":/work -v /work/node_modules -w /work ...` (emulated, slow on Apple silicon). `--update` without a pattern is refused (exit 2); `--inside` refuses unless `/.dockerenv` exists (exit 3) and unless `uname -m` is `x86_64` (exit 4; `VISUAL_UNAME_M` overrides it for the test), so no baseline is ever rendered on arm64 or macOS.
- Produces (review I12): `node scripts/ci/check-baseline-scope.js --body <file> --changed <file>`: the PR body declares `Visual-views: <id>, <id>` (or `none`, or `all` for the theme-level cards 3a-2b and 3a-6); the check fails when a changed or new PNG's view id (the part before `--role`) is not declared. The `visual` job runs it on `pull_request` with `github.event.pull_request.body`.
- Produces: `node scripts/visual/gallery.js --results reports/pw-results.json --changed <file listing changed PNGs> --out visual-gallery` → `visual-gallery/index.html` (expected, actual and diff side by side for every failed screenshot; the new image of every changed baseline) and `visual-gallery/COMMENT.md` (`| View | Role | Width | Status |`, status `changed` or `failed`).
- Produces: CI jobs `visual` and `visual-update`.

- [ ] **Step 1: Write the failing tests.** `e2e/support/ratchet.test.js`: `a new rule is added` (`ratchet({"a|role1": {"x": 1}}, "a|role1", {"x": 1, "y": 2})` → `{ added: ["y: 0 -> 2"], fixed: [] }`); `a second instance of an existing rule is added` (`{"x": 1}` → `{"x": 2}` → `added: ["x: 1 -> 2"]`); `a fixed violation is reported` (`{"x": 1}` baseline, `{}` actual → `fixed: ["x: 1 -> 0"]`); `a key missing from the baseline means none allowed`. `scripts/visual/gallery.test.js`: `a failed screenshot appears with its three images` (results JSON with one unexpected test and attachments `expected`, `actual`, `diff`) and `a changed baseline appears as changed` (from the changed-files list). `scripts/ci/check-baseline-scope.test.js`: `an undeclared view fails` (body `Visual-views: projects`, changed `admin--role5.png` → exit 1 naming `admin`), `declared views pass`, `none with a changed PNG fails`, `all passes`. `scripts/tests/visual-update.test.sh`: `--update without a pattern is refused` (exit 2); `visual-update.sh refuses to write baselines outside the container` (`bash scripts/visual-update.sh --inside --update projects` on the host → exit 3, message `visual baselines are written only inside the Playwright Linux image`); `--inside refuses on a machine that is not x86_64` (`/.dockerenv` faked with `VISUAL_DOCKERENV=<tmp file>`, `VISUAL_UNAME_M=aarch64` → exit 4); `--update dispatches the CI job` (with `VISUAL_DRY_RUN=1`, `--update projects` prints a `gh workflow run CI` line containing `-f visual_update=projects` and a `gh run download` line containing `-n visual-baselines`); `--check runs amd64` (dry run prints a `docker run` line containing `--platform linux/amd64`, `mcr.microsoft.com/playwright:v1.66.0-noble` and `-v /work/node_modules`). Run → FAIL. Implement `ratchet.js`, `gallery.js`, `check-baseline-scope.js`, `visual-update.sh`; run → pass.
- [ ] **Step 2: Write `e2e/visual.spec.js`** with first test `the browser clock, time zone and locale are fixed` (after `preparePage` and `page.goto("/#/")`: `page.evaluate(() => [new Date().toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language])` equals `["2026-12-15T04:30:00.000Z", "Asia/Kolkata", "en-IN"]`), then one test per `ROUTES` entry, role and width, named `"<id> as role <r>"`: `test.skip(process.platform !== "linux" || process.arch !== "x64", "visual baselines are rendered on linux/amd64 only: scripts/visual-update.sh")`, `mockApi(page, { role })`, `preparePage`, `signInAs`, `waitForStable` (which runs the steps), `await expect(page).toHaveScreenshot(\`${route.id}--role${role}.png\`, { fullPage: true, ...route.visual })`, then `api.expectNoUnmatched()`.
- [ ] **Step 3: Write the axe and layout specs** (3.0-6a). `e2e/a11y-routes.spec.js` (desktop project): per route and each of its roles (default 5 and 1, D15), after `waitForStable` (steps included), `"<id> as role <r> has no new axe violations"`: analyse with tags `wcag2a`, `wcag2aa`; build `{ ruleId: nodes.length }`; `const { added, fixed } = ratchet(baseline, key, counts)`; `expect(added, "new violations").toEqual([])`; `expect(fixed, "fixed: remove them from e2e/a11y-baseline.json").toEqual([])`. `e2e/layout-routes.spec.js`: in the `mobile` project (360 px) `"<id> as role <r> fits 360px"` with key `<id>|role<r>|360` and `{ overflow: 1 }` when `horizontalOverflow(page, 360) > 0`; in the `desktop` project, for routes with `dense: true`, `"<id> as role <r> survives a 20px and a 32px root"` with keys `|root20` and `|root32`. Both ratcheted the same way.
- [ ] **Step 4: Record the starting baselines** (3.0-6a). `npm run build:e2e && RATCHET_WRITE=1 npx playwright test e2e/a11y-routes.spec.js e2e/layout-routes.spec.js --project=desktop --project=mobile` → writes both files; print a summary for the PR body (`node -e` count of keys with violations and the five most frequent rule ids). Then without `RATCHET_WRITE` → all pass.
- [ ] **Step 5: Record the visual baselines in CI** (3.0-6b). The controller pushes the branch; then `scripts/visual-update.sh --update-all` → the `visual-update` run writes 96 PNGs (24 views × 2 roles × 2 widths) and the script copies them into `e2e/__screenshots__/`. Check `du -sh e2e/__screenshots__`: if above 25 MB, switch the default to `fullPage: false` with a 2,400 px tall `clip` and record that in `DECISIONS.md`. Commit, push, and the PR's `visual` job passes twice in a row (re-run it once), proving the screenshots are stable on CI.
- [ ] **Step 6: Add the `visual` job and the ratchet check.**

```yaml
  visual:
    name: visual
    needs: build-e2e
    runs-on: ubuntu-latest
    container: { image: "mcr.microsoft.com/playwright:v1.66.0-noble", options: --ipc=host }
    timeout-minutes: 15
    env: { CI: true }
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - run: git config --global --add safe.directory "$GITHUB_WORKSPACE"
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/download-artifact@v4
        with: { name: e2e-bundle, path: build }
      - run: npx playwright test --project=visual-1440 --project=visual-390
      - name: Gallery
        if: always()
        shell: bash
        run: |
          git diff --name-only origin/master...HEAD -- e2e/__screenshots__ > reports/changed-baselines.txt || true
          node scripts/visual/gallery.js --results reports/pw-results.json --changed reports/changed-baselines.txt --out visual-gallery
          cat visual-gallery/COMMENT.md >> "$GITHUB_STEP_SUMMARY"
      - name: Only the declared views changed (review I12)
        if: github.event_name == 'pull_request'
        shell: bash
        env: { PR_BODY: "${{ github.event.pull_request.body }}" }
        run: |
          printf '%s' "$PR_BODY" > reports/pr-body.txt
          node scripts/ci/check-baseline-scope.js --body reports/pr-body.txt --changed reports/changed-baselines.txt
      - if: always()
        run: node scripts/ci/flaky-report.js reports/pw-results.json ${{ github.event_name == 'pull_request' && '--fail' || '' }}
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: visual-gallery, path: "visual-gallery/\nplaywright-report/", retention-days: 14 }

  visual-update:            # review B1: the only place baselines are written (amd64)
    name: visual-update
    if: github.event_name == 'workflow_dispatch' && inputs.visual_update != ''
    needs: build-e2e
    runs-on: ubuntu-latest
    container: { image: "mcr.microsoft.com/playwright:v1.66.0-noble", options: --ipc=host }
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - run: git config --global --add safe.directory "$GITHUB_WORKSPACE"
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - uses: actions/download-artifact@v4
        with: { name: e2e-bundle, path: build }
      - shell: bash
        env: { PATTERN: "${{ inputs.visual_update }}" }
        run: |
          if [ "$PATTERN" = all ]; then G=(); else G=(-g "$PATTERN"); fi
          npx playwright test --project=visual-1440 --project=visual-390 --update-snapshots "${G[@]}"
          git status --porcelain --untracked-files=all e2e/__screenshots__ | awk '{print $2}' > changed.txt
          test -s changed.txt && tar -cf visual-baselines.tar -T changed.txt   # repo-relative paths
      - uses: actions/upload-artifact@v4
        with: { name: visual-baselines, path: visual-baselines.tar, retention-days: 3 }
```

  `ci.yml`'s `workflow_dispatch` gains the input `visual_update: { description: "-g pattern or all: write visual baselines", default: "" }`. `scripts/visual-update.sh` unpacks `visual-baselines.tar` at the repository root.

  In `lint`, add `node scripts/ci/check-ratchet-growth.js e2e/a11y-baseline.json e2e/layout-baseline.json --against origin/master`. In `e2e-mocked`, the new a11y, layout and roles specs already run (they are in the `desktop` and `mobile` projects). Bump `test-baseline.json` with the new `desktop`, `mobile`, `visual-1440` and `visual-390` counts printed by `--list`.
- [ ] **Step 7: Prove the visual gate in CI, then undo.** On a throwaway branch `phase3/3.0-6b-gate-probe` (pushed by the controller, deleted after), append `body{letter-spacing:.01em}` to `src/index.css` → the `visual` job reports 96 failures and `visual-gallery/COMMENT.md` lists 96 `failed` rows; delete the branch. On this task's branch `git status --porcelain src` prints nothing. Document in `TESTING.md` "Visual baselines": baselines are written only by the `visual-update` CI job (amd64), `scripts/visual-update.sh --update '<ids>'` for the views the card names, `--update-all` only in theme-level tasks (3a-2b, 3a-6), `--check --platform linux/amd64` locally for debugging only, the `Visual-views:` line every PR body carries, how to read the gallery, and that the PR's file view shows changed PNGs side by side for review.
- [ ] **Step 8: Commit.** `git add e2e scripts/visual-update.sh scripts/tests/visual-update.test.sh scripts/visual scripts/ci/check-ratchet-growth.js scripts/ci/check-baseline-scope.js scripts/ci/check-baseline-scope.test.js playwright.config.js .github/workflows/ci.yml package.json docs/handoff && git commit -m "test(3.0-6): visual baselines, axe on every route, 360px and large-text checks"`

---

### Task 3.0-7: Release workflow (build, smoke-test, package; sign and publish behind an environment)

**Files:**
- Create: `.github/workflows/release.yml`, `scripts/release/package.sh`, `scripts/release/sign.sh`, `scripts/release/verify.sh`, `scripts/release/release.test.sh`, `ops/release/allowed_signers`, `ops/github/release-environment.json`, `e2e-release/playwright.config.js`, `e2e-release/smoke.spec.js`, `docs/handoff/RELEASE.md`
- Modify: `.github/workflows/ci.yml` (`unit` runs `bash scripts/release/release.test.sh` inside `ubuntu:24.04` when not already on Ubuntu), `docs/handoff/DECISIONS.md`

**Review amendments built into this task (2026-12-18):** B3 (push access must not equal a production deploy: the signing key lives in a GitHub environment `release` that only `master` can use, and the job that holds it never runs `npm`); I1 (releases are cut **once per stage**, plus urgent fixes, by a manual dispatch from `master` after the stage-close checklist, not on every merge: D13 pending); I8 (the shipped bundle is smoke-tested before packaging); I13 (the two build values are repository **secrets**, masked in logs: D17 pending); M1, M2, M5.

**Interfaces:**
- Produces: `scripts/release/package.sh <build-dir> <tag> <out-dir>` → `<out-dir>/<tag>.tar.gz` (the build directory's contents at the archive root as `./...`, `--owner=0 --group=0 --numeric-owner --sort=name --mtime='2026-01-01 00:00Z'`; GNU tar: on macOS the test runs in `ubuntu:24.04`, review M1) and `<out-dir>/SHA256SUMS` (one line `<sha256>  <tag>.tar.gz`).
- Produces: `scripts/release/sign.sh <out-dir>`: reads the private key only from env `RELEASE_SIGNING_KEY`, writes it to a `umask 077` temp file removed on exit, runs `ssh-keygen -Y sign -f <tmp> -n shoonya-frontend-release <out-dir>/SHA256SUMS` → `<out-dir>/SHA256SUMS.sig`.
- Produces: `scripts/release/verify.sh <out-dir> <allowed_signers>`: `ssh-keygen -Y verify -f <allowed_signers> -I frontend-release -n shoonya-frontend-release -s SHA256SUMS.sig < SHA256SUMS`, then the checksum (`sha256sum -c`, or `shasum -a 256 -c` on macOS); prints `verify: OK` and exits 0 only when both pass. The server puller (3.0-8) performs the same two checks.
- Produces: `ops/release/allowed_signers`, one line: `frontend-release namespaces="shoonya-frontend-release" ssh-ed25519 <public key> shoonya-frontend-release`.
- Produces: `e2e-release/smoke.spec.js` (own config, webServer `npx serve -s build -l 4175`): `the shipped bundle loads the landing page without the network`: `page.route("**/*")` lets only `localhost:4175` through and fulfils every other request (the live API origin included) with a stub `503`, then `page.goto("/#/")` shows the landing page's `h1` and no request left the machine.
- Produces: GitHub Releases tagged `frontend-<YYYYMMDD-HHMM>-<sha7>` with the three assets, created as a draft, then published as latest; never a prerelease. Releases come only from `master`, by `workflow_dispatch` with `dry_run=false`, after the stage-close checklist (README) or for an urgent fix.
- Consumes (owner-provided): the environment `release` (deployment branches: `master` only; optionally the owner as required reviewer) holding the secret `RELEASE_SIGNING_KEY`; repository secrets `REACT_APP_BASE_URL`, `REACT_APP_JOIN_EMAIL` (secrets, not variables, so Actions logs mask them; both still end up inside the public bundle, which every visitor downloads: D17).

Why `ssh-keygen -Y` and not minisign (decision P-2): OpenSSH is already on the GitHub runner, the Ubuntu server and the owner's Mac, so nothing is downloaded or installed anywhere; ed25519 keys and the SSHSIG format are stable and documented; a namespace (`-n`) stops the key from being usable for anything but these releases.

- [ ] **Step 1: Write the failing test** `scripts/release/release.test.sh` (bash; on macOS it re-runs itself in `docker run --rm -v "$PWD":/w -w /w ubuntu:24.04` because BSD tar has no `--sort=name`): in a temp dir, generate two throwaway keys (`ssh-keygen -q -t ed25519 -N "" -f "$T/k1"`, same for `k2`) and an allowed_signers line for `k1`; build a fake `build/` (`index.html` containing `<div id="root">`, `static/js/main.abc1234.js`). Cases: `package, sign and verify succeed`; `a tampered archive fails`; `a signature by another key fails`; `an edited SHA256SUMS fails`; `the archive holds only ./ paths`; `the key never appears on disk after signing` (no file under `$TMPDIR` contains the key's **last base64 line** before the `END` line, which is unique per key; the first lines are the same for every OpenSSH key: review M2). Prints `PASS 6/6`. Run → FAIL.
- [ ] **Step 2: Implement** the three scripts; run → `PASS 6/6`. Add the test to the `unit` job.
- [ ] **Step 3: Write the smoke test first** (`e2e-release/smoke.spec.js` as above) and run it against a local production build (`CI=false DISABLE_ESLINT_PLUGIN=true REACT_APP_BASE_URL=https://api.example.invalid npx react-scripts build && npx playwright test --config e2e-release/playwright.config.js`) → passes; with the route stub removed it would try `api.example.invalid` (proves the stub is needed).
- [ ] **Step 4: Owner step (blocking, in the owner's own terminal; nothing is pasted in chat except the public key).** `ops/github/release-environment.json` = `{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }` (the owner may add `"reviewers": [{ "type": "User", "id": <their user id> }]`). Give the owner exactly:

```bash
gh api -X PUT repos/sourav-dhar/shoonya-tp-studio/environments/release --input ops/github/release-environment.json
gh api -X POST repos/sourav-dhar/shoonya-tp-studio/environments/release/deployment-branch-policies -f name=master -f type=branch
KEYDIR="$(mktemp -d)" && chmod 700 "$KEYDIR"
ssh-keygen -t ed25519 -N "" -C "shoonya-frontend-release" -f "$KEYDIR/release_key"
gh secret set RELEASE_SIGNING_KEY --env release --repo sourav-dhar/shoonya-tp-studio < "$KEYDIR/release_key"
cat "$KEYDIR/release_key.pub"          # PUBLIC part: safe to share; give this line to the session
rm -f "$KEYDIR/release_key" && rm -rf "$KEYDIR"   # nothing else needs the private key; rotation = repeat these steps
gh secret set REACT_APP_BASE_URL --repo sourav-dhar/shoonya-tp-studio     # prompts: type the live API URL (https://...)
gh secret set REACT_APP_JOIN_EMAIL --repo sourav-dhar/shoonya-tp-studio   # prompts: type the bare project mailbox address
```

  Verify without revealing values: `gh api repos/sourav-dhar/shoonya-tp-studio/environments/release/deployment-branch-policies --jq '[.branch_policies[].name]'` → `["master"]`; `gh secret list --env release --repo ...` lists `RELEASE_SIGNING_KEY`; `gh secret list --repo ...` lists the two build values. Commit the public line into `ops/release/allowed_signers`.
- [ ] **Step 5: Write `.github/workflows/release.yml`.**

```yaml
name: Release
on:
  workflow_dispatch:          # once per stage (D13 default), or for an urgent fix; never on every merge
    inputs:
      dry_run: { description: "Build, sign and verify; publish nothing", type: boolean, default: true }
permissions:
  contents: read
concurrency: { group: release, cancel-in-progress: false }
jobs:
  build:                      # no signing key here
    name: build
    runs-on: ubuntu-latest
    timeout-minutes: 25
    outputs: { tag: "${{ steps.tag.outputs.tag }}" }
    steps:
      - name: Only master can publish
        if: ${{ !inputs.dry_run && github.ref != 'refs/heads/master' }}
        run: echo "::error::dry_run=false is allowed only on master" && exit 1
      - uses: actions/checkout@v4
      - name: Every required CI check passed on this commit
        env: { GH_TOKEN: "${{ github.token }}" }
        run: |
          ok=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs" --paginate \
            --jq '[.check_runs[] | select(.name | IN("unit","lint","build","e2e-mocked","visual","e2e-real")) | select(.conclusion == "success") | .name] | unique | length')
          test "$ok" = 6 || { echo "::error::CI is not green on $GITHUB_SHA"; exit 1; }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci --legacy-peer-deps
      - name: Production build
        run: npx react-scripts build
        env:
          CI: false
          DISABLE_ESLINT_PLUGIN: true
          GENERATE_SOURCEMAP: false
          PUBLIC_URL: /
          NODE_OPTIONS: --max_old_space_size=4096
          REACT_APP_BASE_URL: ${{ secrets.REACT_APP_BASE_URL }}
          REACT_APP_JOIN_EMAIL: ${{ secrets.REACT_APP_JOIN_EMAIL }}
      - name: Smoke-test the shipped bundle (no network)
        run: npx playwright install --with-deps chromium && npx playwright test --config e2e-release/playwright.config.js
      - id: tag
        run: echo "tag=frontend-$(date -u +%Y%m%d-%H%M)-${GITHUB_SHA::7}" >> "$GITHUB_OUTPUT"
      - run: scripts/release/package.sh build "${{ steps.tag.outputs.tag }}" dist
      - uses: actions/upload-artifact@v4
        with: { name: release-unsigned, path: dist, retention-days: 7 }

  sign-publish:               # holds the key; never runs npm or repository code other than scripts/release
    name: sign-publish
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment: release      # deployment branches: master only
    permissions: { contents: write }
    env: { TAG: "${{ needs.build.outputs.tag }}" }
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: "scripts/release\nops/release" }
      - uses: actions/download-artifact@v4
        with: { name: release-unsigned, path: dist }
      - name: Sign
        env: { RELEASE_SIGNING_KEY: "${{ secrets.RELEASE_SIGNING_KEY }}" }
        run: scripts/release/sign.sh dist
      - name: Verify with the committed public key
        run: scripts/release/verify.sh dist ops/release/allowed_signers
      - if: inputs.dry_run
        uses: actions/upload-artifact@v4
        with: { name: release-dry-run, path: dist, retention-days: 7 }
      - name: Publish (draft first, then latest)
        if: ${{ !inputs.dry_run }}
        env: { GH_TOKEN: "${{ github.token }}" }
        run: |
          gh release create "$TAG" --repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "$TAG" --draft \
            --notes "Frontend build of $GITHUB_SHA. Assets: archive, SHA256SUMS, SHA256SUMS.sig (ssh-keygen -Y, namespace shoonya-frontend-release)."
          gh release upload "$TAG" "dist/$TAG.tar.gz" dist/SHA256SUMS dist/SHA256SUMS.sig --repo "$GITHUB_REPOSITORY"
          gh release edit "$TAG" --repo "$GITHUB_REPOSITORY" --draft=false --latest
```

  (Check `gh release edit --help` on the runner's `gh` for `--latest`; if absent, drop it.) The release notes never contain the API URL; the bundle does, which is unavoidable (D17). If the owner ever chooses per-merge releases (D13 alternative), a `workflow_run` trigger returns with two guards: the run's `head_sha` must satisfy `git merge-base --is-ancestor <sha> origin/master`, and the puller must keep stage-boundary releases (`keep-<tag>` markers that retention never prunes).
- [ ] **Step 6: Dry run (review M5).** `workflow_dispatch` works only once `release.yml` exists on the default branch, so merge this task first (nothing can publish: the environment and secrets may not exist yet, and `dry_run` defaults to true). Then `gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref master -f dry_run=true`, `gh run download <id> --repo sourav-dhar/shoonya-tp-studio -n release-dry-run -D <tmp> && scripts/release/verify.sh <tmp> ops/release/allowed_signers` → `verify: OK`. Dispatching with `dry_run=false` from any other branch fails in the first step; the environment rejects it as well.
- [ ] **Step 7: `docs/handoff/RELEASE.md`:** what a release contains; that releases are cut once per stage from `master` by the controller after the owner's go (README "Closing a stage") or for an urgent fix; the owner setup above (environment, secrets; parked item P7 now means "create the `release` environment and its key"); key rotation (repeat Step 4, then update `ops/release/allowed_signers` here and the server copy in the same hour); and that nothing in the notes may name the server.
- [ ] **Step 8: Commit.** `git add .github/workflows/release.yml .github/workflows/ci.yml scripts/release ops/release ops/github/release-environment.json e2e-release docs/handoff && git commit -m "ci(3.0-7): signed frontend releases from master, key held in a protected environment"`

---

### Task 3.0-8: Server pulls, verifies and switches releases (backend repo)

Repository `sourav-dhar/shoonya-tp-core`, branch `phase3/3.0-8-frontend-puller` from `master`. Coding needs nothing else; **installing on the server needs** backend PR #3 merged and deployed (it provides `deploy/linode/backup-alert.sh`, the existing mail path), task 3.0-7 merged with a published release, and the owner's go.

**Files (backend repo):**
- Create: `deploy/linode/frontend-puller.sh`, `deploy/linode/frontend-puller.service`, `deploy/linode/frontend-puller-failed.service`, `deploy/linode/frontend-puller.timer`, `deploy/linode/frontend-release.allowed_signers` (same line as the frontend's `ops/release/allowed_signers`), `deploy/linode/tests/frontend-puller.test.sh`, `deploy/linode/tests/make-fake-release.sh`, `.github/workflows/deploy-scripts.yml`
- Modify: `docker-compose-linode.yml` (Caddy mounts the releases directory), `deploy/linode/Caddyfile` (`root * /srv/frontend-releases/current`), `docs/DEPLOY_LINODE.md` (section "Frontend releases"), `FORK_NOTES.md`

**Review amendments built into this task (2026-12-18, I9, M4):** directory moves use `mv -T`; the symlink temp name is unique; transient download failures retry quietly; tags older than `current` are refused outside `rollback`; only the previous build's own chunks are carried forward; crash and fetch alerts are rate-limited; `rollback` and `unskip` take the lock; incoming directories are cleaned and free disk is checked; the script and the allowed-signers file are installed to root-owned paths; Caddy restarts with `--no-deps`. Shellcheck runs with `-S warning` (backend `master` has an info-level SC2012 in `restore-test.sh:12`). Ships as 3.0-8a (Steps 1-3, 7) and 3.0-8b (Steps 4-6, 8-10).

**Interfaces:**
- Produces: `frontend-puller.sh [pull [--dry-run] | status | list | rollback [<tag>] | unskip <tag> | crash-alert]` (default `pull`). `pull`, `rollback` and `unskip` all hold `flock` on `puller.lock`.
- Produces: layout `FRONTEND_RELEASES_DIR` (default `/opt/shoonya/frontend-releases`) with `releases/<tag>/` and a relative symlink `current -> releases/<tag>`; `FRONTEND_STATE_DIR` (default `/opt/shoonya/frontend-state`) with `history` (one tag per line, oldest first), `skip-<tag>`, `failures-<tag>` (consecutive transient failures), `alerted-<tag>-<reason>`, `alerted-<reason>-<YYYYMMDD>` (daily rate limit), `last-success` (time of the last successful check), `puller.lock`, `last-run-start`, `last-run-alerted`.
- Produces: installed paths (root-owned, written at install time from a reviewed commit, never run from the git checkout that `git pull` updates): `/usr/local/lib/shoonya/frontend-puller.sh` (0755) and `/etc/shoonya/frontend-release.allowed_signers` (0644). The units point there.
- Produces: env overrides for tests: `FRONTEND_PULLER_API` (default `https://api.github.com/repos/sourav-dhar/shoonya-tp-studio/releases/latest`; tests use `file://`), `FRONTEND_ALLOWED_SIGNERS` (default `/etc/shoonya/frontend-release.allowed_signers`), `FRONTEND_API_HOST` and `FRONTEND_APP_HOST` (default: the `API_HOST=` and `APP_HOST=` lines of the server's env file, as the backend runbook names it), `FRONTEND_ALERT_CMD` (default the backend's `backup-alert.sh`), `FRONTEND_HTTP_CHECK` (`1`; tests `0` or a fake command in `FRONTEND_HTTP_CHECK_CMD`), `FRONTEND_KEEP` (`5`), `FRONTEND_MAX_FAILURES` (`6`, about 30 minutes), `FRONTEND_STALE_HOURS` (`24`), `FRONTEND_MIN_FREE_MB` (`200`).
- Produces: exit codes `0` deployed or nothing to do; `10` verification failed (bad signature, bad listing, or checksum still wrong after `FRONTEND_MAX_FAILURES` tries: alerted, tag skipped); `11` smoke check failed (alerted, skipped); `12` post-swap check failed, rolled back (alerted, skipped); `13` another run holds the lock (quiet); `14` release incomplete (quiet, retried next tick); `15` transient download or checksum failure (quiet, retried next tick); `16` not enough free disk (alerted once a day); `17` the latest tag is older than `current` (logged, alerted once per tag, nothing deployed); `2` usage.
- Produces: journal lines tagged `frontend-puller`.

**The pull, in order (the algorithm the tests pin):**
1. `flock -n` on `puller.lock`; busy → exit 13. Write `last-run-start`. Remove stale `current.new.*` links and `releases/.incoming-*` directories; set a trap that removes this run's temporary files on any exit.
2. Fetch the release JSON (`curl -fsSL --max-time 30`), parse with `python3` (tag, draft, prerelease, asset names and URLs). A fetch failure is quiet (exit 15) unless `last-success` is older than `FRONTEND_STALE_HOURS`, then alert once a day. Draft or prerelease → log and exit 0. On success touch `last-success`.
3. Tag must match `^frontend-[0-9]{8}-[0-9]{4}-[0-9a-f]{7}$` → otherwise alert, exit 10.
4. `skip-<tag>` exists → exit 0. `current` already points at `releases/<tag>` → log `up to date`, exit 0. The tag's date-time is older than `current`'s → exit 17 (a downgrade or replay is possible only through `rollback`).
5. All three assets present (`<tag>.tar.gz`, `SHA256SUMS`, `SHA256SUMS.sig`) → otherwise exit 14 without alert.
6. Free space in `FRONTEND_RELEASES_DIR` at least three times the archive size plus `FRONTEND_MIN_FREE_MB` → otherwise exit 16. Download into a fresh `$FRONTEND_STATE_DIR/incoming.<pid>/` (`curl -fsSL --retry 3 --max-time 300`). A download failure increments `failures-<tag>` and exits 15 quietly.
7. Signature (`ssh-keygen -Y verify`, principal `frontend-release`, namespace `shoonya-frontend-release`) → fail: alert, `skip-<tag>`, exit 10 (a bad signature is never transient).
8. `SHA256SUMS` has exactly one line, naming `<tag>.tar.gz`; `sha256sum -c` → fail: increment `failures-<tag>`, exit 15 quietly (a truncated download); at `FRONTEND_MAX_FAILURES` alert, skip, exit 10.
9. Archive listing (`tar -tvzf`): every entry is a regular file or directory, starts with `./`, has no `..` component → otherwise alert, skip, exit 10.
10. Extract into `releases/.incoming-<tag>` with `--no-same-owner --no-same-permissions`; `chmod -R u=rwX,go=rX`.
11. Smoke: `index.html` at least 500 bytes, contains `<div id="root">` and `<title>Shoonya TP Studio</title>`, references `/static/js/main.` and that file exists; `asset-manifest.json` exists; total size between 1 MB and 200 MB; when the API host is known, some `static/js/*.js` contains `https://<API_HOST>` → fail: alert, skip, exit 11.
12. Carry forward only the live release's **own** chunks: the files listed in `releases/<current>/asset-manifest.json` (not everything under its `static/`, so chunks do not pile up across releases), hard-linked with `cp -a -l -n` into `releases/.incoming-<tag>/`, never overwriting.
13. If `releases/<tag>` exists (a leftover, not `current`), delete it; `mv -T releases/.incoming-<tag> releases/<tag>` (with `-T` a leftover can never make `mv` nest the new build inside a served directory); swap: `ln -s releases/<tag> current.new.<pid> && mv -T current.new.<pid> current` (one `rename(2)`, atomic); append the tag to `history`; remove `failures-<tag>`.
14. Post-swap check (when enabled): `curl -fsS --max-time 15 --resolve "<APP_HOST>:443:127.0.0.1" "https://<APP_HOST>/"`; its SHA-256 must equal that of `releases/<tag>/index.html` → otherwise swap back to the previous tag, skip, alert, exit 12.
15. Retention: keep the newest `FRONTEND_KEEP` tags of `history` plus `current` plus any tag with a `keep-<tag>` marker; delete other directories in `releases/`.
16. Log `deployed <tag>`, exit 0. `--dry-run` stops after step 11 in a temporary directory and prints `would deploy <tag>`.

Alerts: `printf '%s\n' "<details>" | "$FRONTEND_ALERT_CMD" "Shoonya frontend deploy FAILED: <reason>"`, once per tag and reason (`alerted-<tag>-<reason>`), and for reasons without a tag (fetch stale, disk, crash) at most once per reason per day (`alerted-<reason>-<YYYYMMDD>`); `last-run-alerted` is touched. An alert that cannot be sent is logged and does not change the exit code. `rollback [<tag>]` (under the lock) swaps to the previous tag in `history` (or the named one, which must exist), writes `skip-<tag it rolled back from>`, and sends an informational alert; a newer release deploys normally. `unskip <tag>` (under the lock) removes the marker. `crash-alert` (run by `frontend-puller-failed.service`) alerts "the puller crashed" unless `last-run-alerted` is newer than `last-run-start`, at most once a day.

- [ ] **Step 1: Write the fake-release maker** `deploy/linode/tests/make-fake-release.sh <dir> <tag> [--key <private key>] [--api-host <host>] [--no-marker] [--prerelease] [--draft] [--missing-sig] [--traversal] [--tamper] [--truncate] [--chunks <n>]` → a fake build (markers, `static/js/main.<hash>.js` containing `https://<api host>`, `<n>` lazy chunks listed in `asset-manifest.json`), the three assets signed with the given key, and `<dir>/latest.json` in the GitHub API shape with `file://` asset URLs.
- [ ] **Step 2: Write the failing test** `deploy/linode/tests/frontend-puller.test.sh` (each case a function in a fresh temp root; a throwaway signing key and its allowed_signers line are generated per run; `FRONTEND_ALERT_CMD` appends to `$T/alerts.log`; `FRONTEND_HTTP_CHECK=0` except where noted). Cases:
  1. `test_first_deploy_switches_current` → exit 0, `current` → `releases/<tag>`, `history` has the tag.
  2. `test_second_run_is_noop` → exit 0, output `up to date`, no new directory.
  3. `test_bad_checksum_retries_then_skips_and_alerts_once` (`--tamper`; `FRONTEND_MAX_FAILURES=2`, run three times) → exit 15, then 10, then 0 (skipped); `current` unchanged; exactly one line in `alerts.log`.
  4. `test_bad_signature_never_swaps` (signed by another key) → exit 10 on the first run, skipped, alerted.
  5. `test_truncated_download_retries_quietly` (`--truncate`, then the full asset) → exit 15 and no alert and no `skip-`; the next run deploys.
  6. `test_smoke_failure_never_swaps` (`--no-marker`) → exit 11, unchanged, no `releases/.incoming-*` left.
  7. `test_wrong_api_host_never_swaps` (`--api-host other.invalid`, puller expects `api.example.invalid`) → exit 11.
  8. `test_prerelease_and_draft_are_ignored` → exit 0, nothing downloaded.
  9. `test_release_with_missing_assets_waits_quietly` (`--missing-sig`) → exit 14, no alert; after the signature appears, the next run deploys.
  10. `test_path_traversal_archive_is_rejected` (`--traversal`) → exit 10, nothing extracted outside `releases/`.
  11. `test_lock_held_exits_quietly` (hold `flock` in the background) → exit 13; `rollback` and `unskip` also exit 13 while it is held.
  12. `test_rollback_switches_to_previous_and_skips_bad_tag` → `current` → previous tag, `skip-<bad>` exists, a later `pull` of the same latest exits 0 without swapping.
  13. `test_newer_release_after_rollback_deploys`.
  14. `test_retention_keeps_five` (deploy seven releases) → five tag directories plus none extra; a `keep-<tag>` marker survives pruning.
  15. `test_only_previous_manifest_chunks_are_carried_forward` (three releases with different chunks) → the third holds its own chunks and the second's (hard links, same inode), never the first's.
  16. `test_post_swap_http_failure_rolls_back` (`FRONTEND_HTTP_CHECK=1`, `FRONTEND_HTTP_CHECK_CMD` a script that prints a different body) → exit 12, `current` back on the previous tag.
  17. `test_stale_current_new_does_not_block` (a leftover `current.new.123` link) → deploys.
  18. `test_leftover_release_dir_is_replaced_not_nested` (a leftover `releases/<tag>/`) → `releases/<tag>/.incoming-<tag>` never exists; `current` serves the new build.
  19. `test_older_tag_is_refused` (latest tag dated before `current`) → exit 17, unchanged, one alert.
  20. `test_low_disk_refuses` (`FRONTEND_MIN_FREE_MB` above the free space) → exit 16, nothing extracted.
  21. `test_fetch_failure_is_quiet_until_stale` (unreachable API: first run exit 15 without alert; with `last-success` 25 hours old, one alert per day).
  22. `test_incoming_is_cleaned_on_failure` (a smoke failure leaves no `releases/.incoming-*` and no `incoming.*`).
  Prints `PASS 22/22`. Run it in the server's OS: `docker run --rm -v "$PWD":/w -w /w ubuntu:24.04 bash -c 'apt-get update -qq && apt-get install -y -qq openssh-client curl python3 util-linux >/dev/null && bash deploy/linode/tests/frontend-puller.test.sh'` → FAIL (script missing).
- [ ] **Step 3: Implement `frontend-puller.sh`** to the algorithm above (`set -euo pipefail`, GNU tools as on Ubuntu 24.04). Run the Docker command → `PASS 22/22`. `shellcheck -S warning deploy/linode/frontend-puller.sh deploy/linode/tests/*.sh` → no findings.
- [ ] **Step 4: Prove the Caddy symlink swap in a container** (the live Caddy bind-mounts a directory; a symlink swap is only visible inside the container when the mount is the parent directory, decision P-3). On Linux (on a Mac replace `mv -T` with `mv -h -f`):

```bash
T=$(mktemp -d); mkdir -p $T/r/releases/a $T/r/releases/b
echo A > $T/r/releases/a/index.html; echo B > $T/r/releases/b/index.html; ln -s releases/a $T/r/current
docker run -d --name caddy-swap -p 18080:80 -v $T/r:/srv/frontend-releases:ro caddy:2-alpine \
  caddy file-server --root /srv/frontend-releases/current --listen :80
sleep 2; curl -s localhost:18080/
ln -s releases/b $T/r/current.new.$$ && mv -T $T/r/current.new.$$ $T/r/current
curl -s localhost:18080/; docker rm -f caddy-swap
```

  Expected output: `A`, then `B`.
- [ ] **Step 5: Units.** `frontend-puller.service`: `Type=oneshot`, `User=shoonya`, `Group=shoonya`, `ExecStart=/usr/local/lib/shoonya/frontend-puller.sh pull`, `Environment=FRONTEND_ALLOWED_SIGNERS=/etc/shoonya/frontend-release.allowed_signers`, `SuccessExitStatus=13 14 15 17`, `OnFailure=frontend-puller-failed.service`, `Nice=10`, `ProtectSystem=full`, `PrivateTmp=yes`, `NoNewPrivileges=yes`. `frontend-puller-failed.service`: oneshot `ExecStart=/usr/local/lib/shoonya/frontend-puller.sh crash-alert`. `frontend-puller.timer`: `OnBootSec=3min`, `OnUnitActiveSec=5min`, `RandomizedDelaySec=30`, `AccuracySec=30s`, `WantedBy=timers.target`. `systemd-analyze verify deploy/linode/frontend-puller*.service deploy/linode/frontend-puller.timer` (in an Ubuntu container) → no errors.
- [ ] **Step 6: Compose and Caddy.** In `docker-compose-linode.yml`, replace the Caddy mount `${FRONTEND_DIR:-../frontend}:/srv/frontend:ro` with `${FRONTEND_RELEASES_DIR:-../frontend-releases}:/srv/frontend-releases:ro`; in the `Caddyfile`, `root * /srv/frontend` becomes `root * /srv/frontend-releases/current`. `docker run --rm -v "$PWD/deploy/linode/Caddyfile:/etc/caddy/Caddyfile:ro" -e APP_HOST=app.example.invalid -e API_HOST=api.example.invalid caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile` → `Valid configuration`.
- [ ] **Step 7: CI for the scripts.** `.github/workflows/deploy-scripts.yml`: on `pull_request` and `push` to `master` with `paths: ["deploy/**", ".github/workflows/deploy-scripts.yml"]`, job `deploy-scripts` (`ubuntu-latest`, `timeout-minutes: 10`): `sudo apt-get install -y shellcheck`, `shellcheck -S warning deploy/linode/*.sh deploy/linode/tests/*.sh`, `bash deploy/linode/tests/frontend-puller.test.sh`.
- [ ] **Step 8: Runbook.** `docs/DEPLOY_LINODE.md`, section "Frontend releases (pulled)": how it works, the layout, the root-owned installed copies (and that upgrading the puller means re-running the install lines below from a reviewed commit), `status`, `list`, `rollback`, `unskip`, reading `journalctl -u frontend-puller.service`, what each alert and exit code means, the one-time migration below, and "the backend keeps its scripted deploy". Placeholders only (`<app host>`, `<server>`); no address, user or key path. `FORK_NOTES.md`: one line.
- [ ] **Step 9: Commit** (backend repo): `git add deploy/linode/frontend-puller* deploy/linode/frontend-release.allowed_signers deploy/linode/tests .github/workflows/deploy-scripts.yml docker-compose-linode.yml deploy/linode/Caddyfile docs/DEPLOY_LINODE.md FORK_NOTES.md && git commit -m "Frontend releases: verified pull, atomic switch and rollback on the server"`
- [ ] **Step 10: Install on the server (only after the owner's go; the controller runs it over SSH from the owner's machine, with the private facts from `PRIVATE-HANDOFF.md`).** Prerequisites checked first: backend PR #3 and this PR merged and pulled into the backend checkout on the server; `backup-alert.sh` exists; at least one published release. Then, as the deploy user (paths as in the backend runbook):

```bash
cd /opt/shoonya
mkdir -p frontend-releases/releases frontend-state
cp -a frontend frontend-releases/releases/frontend-00000000-0000-0000000   # the build that is live today
ln -s releases/frontend-00000000-0000-0000000 frontend-releases/current
echo frontend-00000000-0000-0000000 > frontend-state/history
sudo install -o root -g root -m 0755 -D backend/deploy/linode/frontend-puller.sh /usr/local/lib/shoonya/frontend-puller.sh
sudo install -o root -g root -m 0644 -D backend/deploy/linode/frontend-release.allowed_signers /etc/shoonya/frontend-release.allowed_signers
cd backend && deploy/linode/compose.sh up -d --no-deps caddy               # only Caddy: never recreate web or celery here
curl -fsS -o /dev/null -w '%{http_code}\n' "https://<app host>/"           # expect 200: same site as before
/usr/local/lib/shoonya/frontend-puller.sh pull --dry-run                   # expect: would deploy frontend-...
sudo cp deploy/linode/frontend-puller.service deploy/linode/frontend-puller-failed.service deploy/linode/frontend-puller.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now frontend-puller.timer
sleep 240; journalctl -u frontend-puller.service -n 30 --no-pager           # expect: deployed frontend-...
```

  Then the drills, each with expected output: `/usr/local/lib/shoonya/frontend-puller.sh rollback` (site serves the previous build; `status` shows `skip-<tag>`), `... unskip <tag>` (next tick redeploys), a test alert through `backup-alert.sh` (the owner confirms the mail arrived). From then on a release reaches the server within about five minutes of the controller dispatching it (once per stage, D13).

---

### Task 3.0-9: Close the stage: branch protection (D8), final handoff docs

**Files:**
- Create: `ops/github/branch-protection-frontend.json`, `ops/github/branch-protection-core.json`, `docs/handoff/sessions/<date>-3.0-9.md`
- Modify: `docs/handoff/README.md`, `TESTING.md`, `PREVIEW.md`, `RELEASE.md`, `PHASE3-STATUS.md`, `DECISIONS.md`, `KNOWN-ISSUES.md`

**Interfaces:**
- Consumes: the six required check names on the frontend (3.0-1, 3.0-5, 3.0-6) and the backend's own check names.
- Produces: protected `master` on both forks (after the owner's go).

- [ ] **Step 1: Confirm the check names on `master`.** `gh api repos/sourav-dhar/shoonya-tp-studio/commits/master/check-runs --jq '[.check_runs[].name] | unique'` → contains `unit`, `lint`, `build`, `e2e-mocked`, `visual`, `e2e-real` (plus `build-e2e`). For the backend: `gh api repos/sourav-dhar/shoonya-tp-core/commits/master/check-runs --jq '[.check_runs[] | {name, conclusion}]'`; require only checks that are green on `master` (a red one goes to `KNOWN-ISSUES.md` and is not required until fixed).
- [ ] **Step 2: Write the payloads.** `ops/github/branch-protection-frontend.json`:

```json
{
  "required_status_checks": { "strict": true, "checks": [
    { "context": "unit" }, { "context": "lint" }, { "context": "build" },
    { "context": "e2e-mocked" }, { "context": "visual" }, { "context": "e2e-real" } ] },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
```

  `ops/github/branch-protection-core.json`: same shape, `checks` = the green backend checks from Step 1 plus `deploy-scripts`. `required_approving_review_count: 0` keeps "a pull request is required" without needing a second human; `enforce_admins: true` means the owner's account (which agents use through `gh`) cannot bypass the checks either. To merge in an emergency the owner temporarily runs `gh api -X DELETE repos/<repo>/branches/master/protection/enforce_admins`.
- [ ] **Step 3: Apply D8** (asked at the start of stage 3.0, before 3.0-1, review M12; applied only now because the six checks must exist first). If the owner said no, skip this step and record it. Show the owner the two files and their consequence again ("every change to master needs a PR with these checks green; nobody, including your account, can push to master directly"). Only after "yes":

```bash
gh api -X PUT repos/sourav-dhar/shoonya-tp-studio/branches/master/protection -H "Accept: application/vnd.github+json" --input ops/github/branch-protection-frontend.json
gh api -X PUT repos/sourav-dhar/shoonya-tp-core/branches/master/protection -H "Accept: application/vnd.github+json" --input ops/github/branch-protection-core.json
gh api repos/sourav-dhar/shoonya-tp-studio/branches/master/protection --jq '[.required_status_checks.checks[].context, .enforce_admins.enabled]'
```

  Expected last output: `["unit","lint","build","e2e-mocked","visual","e2e-real",true]`.
- [ ] **Step 4: Finalise the handoff files** for what the pipeline now delivers: `TESTING.md` (every layer, its command, baselines and ratchets, fixtures refresh, visual update, real-backend rules: mutation tests create their own uniquely named entities or use the seed entities reserved for them and never assume order), `PREVIEW.md` (accounts, what each seeded state shows, `--pr`), `README.md` (remove "arrives with" notes), `PHASE3-STATUS.md` (3.0 rows `merged`, `NEXT: 3a-1`), `DECISIONS.md` (D8 and D10 outcomes), `KNOWN-ISSUES.md` (anything found during 3.0), and the session note. Run `scripts/handoff-check.sh` → `handoff-check: READY`.
- [ ] **Step 5: Commit.** `git add ops/github docs/handoff && git commit -m "docs(3.0-9): stage 3.0 closed: branch protection and final handoff"`

---

## Owner actions and decisions for stage 3.0

Pending decisions are asked one at a time; the default applies until the owner answers (`DECISIONS.md`).

| What | When | Default or command |
|---|---|---|
| D8: branch protection on both forks | asked before 3.0-1 starts; applied in 3.0-9 Step 3 | yes, with the payloads in `ops/github/` |
| D14: backend version for preview, recorder and `e2e-real` | before 3.0-2 merges | pin a full sha in `ops/ci/core-ref`; bump it by a small PR that re-records fixtures |
| D15: roles for screenshots and axe | before 3.0-4b merges | roles 5 and 1 (6 and 1 for the two role-6-only views); role 6 covered by Jest and mocked e2e |
| D10: commit screenshot baselines (PNG, two roles, 1440 and 390 px, 96 files to start, about 185 by the end of 3d) | before 3.0-6b merges | yes |
| D13: release cadence | before 3.0-7 merges | once per stage (plus urgent fixes), dispatched from `master` after the stage-close checklist |
| D17: the API hostname and project mailbox in public release assets and logs | before 3.0-7 merges | accept (every visitor receives both in the bundle), stored as repository secrets so logs mask them; revisit with the custom domain (parked item P4) |
| Create the `release` environment, the signing key and the two build secrets | 3.0-7 Step 4 | the exact commands in that step, in the owner's terminal (parked item P7) |
| Merge backend PR #3 (backups and the alert mail path) | before 3.0-8 Step 10 | owner's call |
| Approve the server change (Caddy mount, puller units, root-owned script) and the one-time migration | 3.0-8 Step 10 | a short window; the site stays up except for a Caddy restart of a few seconds |
| D16: the `reports` Celery queue on the live server | before 3c-4a | add `reports` to the live default worker (`-Q default,reports`) in a small backend PR |
