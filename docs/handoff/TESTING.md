# Phase 3 testing guide

How to run each test layer, what each CI job checks, and the rules that keep tests honest. Stage 3.0 builds most of
this; every row says which task delivers it (`exists` = on `master` today). Stage 3.0 tasks extend this file as they
land (3.0-1 CI jobs, 3.0-4 fixtures, 3.0-5 real backend, 3.0-6 visual, 3.0-9 final pass). Baseline on `master` at
`ed68ff7b`: Jest 530 tests in 33 suites (0 skipped); Playwright `desktop` 82, `mobile` 61, `csp` 30, of which 31 skip at run time (`desktop` 1, `mobile` 30: conditional `test.skip` in `landing.spec.js`); ESLint over `src/` 204 files with problems, 30 errors, 1,151 warnings, 8 suppressions of a security rule. Pending owner decisions that shape this
file: D15 (screenshot and axe roles, default 5 and 1); see `DECISIONS.md`.

## Layers and commands

| Layer | Command | What it proves | Arrives with |
|---|---|---|---|
| Unit and integration (Jest + Testing Library) | `npm run test:ci` (CI adds `--coverage`) | components, hooks, request bodies, role matrices | exists; kit 3a-1 |
| Script tests (Node test runner) | `npm run test:scripts` | CI helpers, fixture tools, ratchets, the Node tests under `e2e/support/` and `e2e-real/support/` | 3.0-1a |
| Lint against the baseline | `npm run lint:check` (`npm run lint:baseline` locks in improvements) | no new ESLint problem in any file, per rule; no new `eslint-disable` of a security rule; new files clean | 3.0-1a |
| Test counts | `npm run counts:show` (Jest total and skipped, Playwright totals per project: printed, nothing to commit) | in CI, no total below and no skipped count above what the base commit's `master` run measured | 3.0-1a, 3.0-10c |
| Mocked e2e (Playwright `desktop`, `mobile`, `csp`) | `npm run build:e2e && npx playwright test --project=desktop --project=mobile --project=csp` | flows against recorded fixtures, axe and layout ratchets | exists; role fixtures 3.0-4b2, ratchets 3.0-6a |
| Visual | the CI job `visual` (authoritative); locally only `scripts/visual-update.sh --check --platform linux/amd64` for debugging | screenshots equal the committed baselines | 3.0-6b |
| Real backend | `scripts/preview.sh up --reset --ci-env --no-frontend && npm run e2e:real` (CI job `e2e-real`) | the recorded fixtures against the live answers (`contract`, 7 tests), then logins, the project list and the route guard through the real UI (`real`, 14 tests), then the release gate of custom forms (`forms`, about 6 minutes) | 3.0-5b |
| Bundle budget | `npm run build:preview && npm run bundle:check` (advisory on a laptop: CI's Node 22 decides; `npm run bundle:update -- <sizes.json>` records the budget from the `bundle-sizes` artifact of a CI `build` run) | gzip of the main script, all scripts and all styles within `scripts/bundle/budget.json` | 3.0-1b |
| Coverage | check: `npm run test:ci -- --coverage --coverageReporters=json-summary && node scripts/ci/check-coverage.js --summary coverage/coverage-summary.json`; write the floor: `npm run coverage:update` (Jest with coverage, about 10 s) | lines, statements, functions and branches at or above `docs/handoff/coverage-baseline.json` | 3.0-1b |
| Release scripts | `npm run test:release` (`bash scripts/release/release.test.sh && bash scripts/release/setup-release-env.test.sh`; throwaway keys generated in its own temporary directories, no network, no Docker; needs bash, python3, jq, ssh-keygen and sha256sum or shasum; about 1 min; `RELEASE_TEST_ONLY=<regex of case function names>` runs only those cases, for mutation checks) | `scripts/release/{package,sign,verify,check-build}.sh`: reproducible archive, tamper, wrong key, other namespace, replay of an old release, stale `.sig`, a signer that exits 0 without signing, unsafe archive members (traversal, absolute paths, links, devices, modes, duplicates), size and zip-bomb limits, the key never on disk or in output, the build checks; since 3.0-7b also `ci-green.sh` (newest run per required check, the GitHub Actions app only, only `ci.yml` runs of `push` or `pull_request` on that commit, a gh that fails is never green; fixtures in `scripts/release/fixtures/ci-green/`), `publish.sh` against a fake gh (`fixtures/fake-gh-publish.sh`: draft, read back, public; never deletes a public release) and `setup-release-env.sh` against a fake gh (`fixtures/fake-gh-setup.sh`: nothing before a typed yes, the key never printed or left on disk, one namespace-restricted public line, idempotent re-run, rotation, refusals) | 3.0-7a, 3.0-7b |
| Release smoke | after a production build with the live build values (`CI=false DISABLE_ESLINT_PLUGIN=true GENERATE_SOURCEMAP=false PUBLIC_URL=/ REACT_APP_BASE_URL=https://<host> npx react-scripts build`), `scripts/release/check-build.sh build https://<host>` then `npx playwright test --config e2e-release/playwright.config.js` (port 4176; `RELEASE_BUILD_DIR` names another build directory; `e2e-release/` is not part of the main config, so the Playwright count ratchet does not see it) | the shipped bundle loads the landing page with no network under the enforced CSP (a request to any other origin is answered 503; a page error or a policy violation fails), and every lazy chunk the manifest lists loads under the policy (K-99) | 3.0-7a; run in the release workflow by 3.0-7b |
| Release workflow | `docs/handoff/RELEASE.md` (the dry run after the 3.0-7b pull request is merged: `gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref master -f dry_run=true`, download `release-dry-run`, `RELEASE_MODE=1 scripts/release/verify.sh <dir> ops/release/allowed_signers <tag>`) | the three jobs `release-gate`, `release-build`, `release-sign` end to end with the real key: only the owner and the controller can run it, never CI | 3.0-7b (after merge and the owner's setup) |
| Preview script | `npm run test:preview` (stubbed Docker, git, curl and npm; no Docker, no network; the `PREVIEW_DRY_RUN=1` printout) | `scripts/preview.sh`: the command sequence, the pin and clone rules, the stale-image and wrong-migration guards, the port and Docker checks, the project-name and stale-pid safety rules, the dev server's API variables, the private throwaway login, that no preview file names anything real, and (through `scripts/tests/preview-bootstrap.test.py`, fake Django modules) every guard of `ops/preview/bootstrap.py` refusing before any write; since 3.0-3a also the seed's wiring (`up` seeds, `--no-seed`, the refused-seed message, private stable logins, `seed`) and, through `seed-guards.test.py` and `seed-rows.test.py` (fake Django, pure Python), every guard of `scripts/seed/seed_preview.py` refusing before any write and the seed's data tables (the account catalogue's own tests are in `npm run test:scripts`); since 3.0-3b also `seed-work-rows.test.py` (the project, script, expected-state and date tables; 3.0-3b2: the edge-audit project, the owner's 50 notifications and their titles, the unread plan, the three schedules) and, in `seed-rows.test.py`, the eight edge rows (right to left, 300-character word, exactly 5,000 characters, joiners, the one named markup cell) and a scan of every python file of the seed and its tests for zero-width and bidirectional characters (U+200B-U+200F, U+202A-U+202E, U+2060-U+2064, U+2066-U+2069, U+FEFF, U+061C: escapes only), `seed-calls.test.py` (Celery inline by whitelist, no `send_task`, name lookups and socket connections limited to `db`, `redis` and localhost, the mail outbox must stay empty, a refusal that was swallowed still fails the run through `Guard.finish()`, an unexpected view status refuses the run: fake classes, no Django) and the work's own refusals in `seed-guards.test.py` (thirty-five kinds of bad work, inbox and edge-case table refused with exit 7 before any write, no refusal reaches `seed_work`, structure: it sits behind the guards, the guards wire `no_network`, `no_mail` and `inline_celery(app_class=celery.Celery)` with a whitelist of exactly two tasks, the transaction opens only inside the guards, and the dates are the last write) | 3.0-2a, 3.0-3a, 3.0-3b, 3.0-3b2 |
| Seed against Docker | `npm run test:seed-real` (locally, and in CI as the job `seed-real`; needs Docker and the ports 8010 and 8025; starts with `scripts/preview.sh up --reset --no-frontend --no-seed`, leaves the stack running) | the seed against the real backend: each guard refuses in a real container and writes nothing, the seed verifies, a second run changes nothing (manifest, row counts, password hashes, dates), no mail is sent, every login answers as designed, each role sees what it should (workspaces, organisation users, pending users, dataset lists and items), no password reaches a log, `verify_seed.py` names drift (882 checks incl. the datasets, the work and the inbox), a refused seed writes no dataset and a rerun restores a deleted one, the upload task's duplicate-file guard refuses a seeded file, a deleted parent dataset is followed by its derived child, an upload that raises rolls the whole run back; since 3.0-3b also: the work (14 projects, 319 tasks, 333 annotations, 4 bookmarks) is in the manifest and verified, a rerun leaves the work and its dates unchanged (snapshot with md5 of the task, annotation, project and notification columns), Mailpit is empty and the Celery worker log shows no received task (with a control task, so the check cannot be vacuous), `verify` names a task sent back by hand, a notification of another type and a notification read by hand, a seed that raises after the whole work (a mutated copy, case 20) writes no project, task, annotation, notification or bookmark and a clean rerun builds them, every account lists the projects of the plan's table, the annotator's draft and labeled tasks, bookmarks and analytics for 1 Aug-12 Dec 2026, and the seed stays under 60 s (first) and 30 s (rerun); cases 16 and 17 delete the projects that sample from a dataset before deleting it (its tasks would cascade); since 3.0-3b2 also (case 10, before any case deletes a project) the bell through the API: `GET /notifications/` 50 / 28 / 23 / 12 / 3 / 2 / 2 / 1 / 0 / 0 items and `?seen=False` 10 / 3 / 1 / 2 / 3 / 2 / 0 / 1 / 0 / 0 for owner, annotator, manager, reviewer, frozen, neighbour_owner, superchecker, photo, admin, nolang, all six types for the owner with the views' titles and relative links, the schedules' own list (owner 2 with one Disabled, manager 1, 401 for the annotator), `enable_mail`, the eight edge rows (5,000 characters, four languages) and the annotator's edge tasks (2 labeled, the Urdu row first, 6 unlabeled); case 21 repeats the bell's counts after the loops of cases 12-20 over the notifications of the projects that exist (a deleted project leaves its notifications behind) and checks no schedule was made twice and Mailpit is empty; `PASS 21/21`. Two layers are Docker-only and are proved by mutants run by hand, not by a `seed-real` case: the run-time guards for the inbox code and `verify_seed.py`'s read-state check. `scripts/tests/seed-docker-mutants.py` (needs the stack from `scripts/preview.sh up --reset --no-frontend`) runs eight mutants of `seed_work.py` in the container (a mail while scheduling, the same swallowed, `send_task`, `send_task` swallowed, `.delay` of the report task, a lookup of `mailpit`, a handler that fails inside, schedules made again on a rerun): each must exit 1 with the database unchanged; a ninth, the read state dropped, must pass the seed and fail verify. `scripts/tests/seed-mutants.py` (no Docker, about 2 minutes) runs 37 mutants of the tables, `validate_inbox` and the guard checks against the four no-Docker test files; 2 are equivalent and named in the script | 3.0-3a, 3.0-3a2, 3.0-3b, 3.0-3b2; CI 3.0-5a |
| Repository state | `scripts/handoff-check.sh` (`--quick` skips the counts); its own test: `npm run test:handoff` | clean tree, branch, up to date with `origin/master`, Node, counts, Docker, the decision, issue and status files (and writes `docs/handoff/generated/`), the computed `NEXT:` line, newest session note | 3.0-1b |

Playwright loads only `*.spec.js` (every project has `testMatch: /.*\.spec\.js$/`); Node unit tests that live under
`e2e/support/` run with `npm run test:scripts` (P-31).

## CI jobs (`.github/workflows/ci.yml`)

| Job | Runs | Required check | Typical time |
|---|---|---|---|
| `unit` | Jest (`--json`, with coverage), script tests (`npm run test:scripts`), the coverage floor, the characterization check (PRs), the handoff files check (`node scripts/handoff/index.js --check --against "$BASE_REF"`: decision, issue and status files valid, no tracked file under `docs/handoff/generated/`, `DECISIONS.md`, `KNOWN-ISSUES.md`, `PHASE3-STATUS.md` and `OWNER-SUMMARY.md` unchanged without a `Handoff-legacy-edit:` commit line; the CLI's tests run in `npm run test:scripts`), the handoff-check test (`npm run test:handoff`), the preview script test (`npm run test:preview`), "Playwright's list parses"; the release script test (`npm run test:release`, since 3.0-7a; 3.0-7b adds the gate, publish and setup tests) and, through `npm run test:scripts`, `scripts/ci/release-workflow.test.js` (structure of `release.yml`: triggers, permissions per job, pinned shas, no expression in a script, the key visible to one step, step order, K-55(b)); last, the Jest test-count ratchet (`.github/actions/test-counts`) | yes | about 1 to 1.5 min (1 m 12 s with the new gates) |
| `lint` | `eslint --quiet` (security rules, no errors outside tests), then the lint ratchet against `origin/master`, then the axe and layout baseline growth check (3.0-6a1) | yes | about 35 s to 1 min |
| `build` | production bundle (`npm run build:preview`: API at `http://localhost:8010`), artifact `preview-bundle`, the gzip bundle budget, artifact `bundle-sizes` | yes | about 2 min (1 m 52 s with the budget) |
| `build-e2e` | the mocked-e2e bundle (`npm run build:e2e`), artifact `e2e-bundle` | no (helper) | about 1.5 to 2 min |
| `e2e-mocked` | `needs: build-e2e` and fails itself when that job did not succeed; Playwright `desktop`, `mobile` and `csp`, one retry, the flaky report, the Playwright count ratchet | yes | about 4 min |
| `visual` | `visual-1440` and `visual-390` in the Playwright image on amd64, gallery artifact `visual-gallery`, baseline scope check (PRs) | yes (3.0-6b) |
| `visual-update` | only on `workflow_dispatch` with `visual_update=<pattern or all>`: writes baselines on amd64, artifact `visual-baselines` | no (tool) |
| `seed-real` | the backend and service images from the Actions cache (action `.github/actions/core-images`, one zstd tarball keyed by the backend sha; a miss builds and saves it), then `bash scripts/tests/seed-real.test.sh` (the `test:seed-real` script) with every password masked; on failure the compose logs, the seed log and the output, redacted, as artifact `seed-real-logs`; a dispatch input `core_ref` may override the sha | no until 3.0-9 (P-71) | cold (cache miss, image build and save) 6 m 26 s, warm (cache hit) 3 m 16 s; PR #32, 2026-12-19 |
| `e2e-real` | the images of `seed-real`'s action, `scripts/preview.sh up --ci-env --no-frontend` (backend at the pin, migrate, seed) while `build-real` is built, then Playwright with `E2E_REAL=1`: `contract`, then `real`; the flaky report and the count ratchet; on failure redacted text and zipped traces as artifact `e2e-real-report`; `core_ref` as for `seed-real` | yes (3.0-5b; listed in `ops/release/required-checks.json`, branch protection arrives with 3.0-9) | warm (images, npm, webpack and browser caches hit) 3 m 42 s: images 33 s, `npm ci` 25 s, backend start and bundle 88 s, Playwright 45 s; PR #48, 2026-12-22. A cold image build (new pin) was not measured for this job (`seed-real`'s action: 2 m 55 s cold, 25 s warm) |

Every job has `timeout-minutes` and runs on `ubuntu-26.04` with Node 22 (pinned, P-37). Times are from CI on the PR that introduced the jobs (2026-12-18; a range is cold cache to warm cache); local runs are rough (Node 26, shared CPU). 

## Rules

- **Test counts only grow, and skipped tests may not.** Nothing is committed (3.0-10c): the base of a pull request is
  what its base commit's own `master` run measured, kept in the Actions cache (`test-counts-jest.<sha>-<run>.<attempt>`
  and `test-counts-pw.<sha>-...`: Jest's total and skipped counts and, per Playwright project, total and skipped; the real-backend projects
  `contract` and `real` are `test-counts-pw-real.<sha>-...`). The action `.github/actions/test-counts` does it, as the
  last step of `unit`, `e2e-mocked` and `e2e-real`:
  - *Pull request.* It waits up to 15 minutes for the entry of `HEAD^1` (that `master` run is often still running),
    restores it and compares. Without a base it **fails**: `no test counts measured on <sha> yet ...: re-run this job
    once master's CI for <sha> has saved them`. The summary table shows `base` beside `measured`. Only a base commit from
    before 3.0-10c is compared with its committed `docs/handoff/test-baseline.json` (read with `git show`, never from the
    branch). A counts file the branch wrote or committed is never a base, and an entry on the pull request's own cache
    ref (only `master` may write them) fails the job: delete it with `gh cache delete`. A pull request into another
    branch is compared with the newest `master` commit it contains.
  - *Run on `master`* (a push, or a dispatch). It compares with the previous tip of `master` (a dispatch: `HEAD^1`) and
    saves a floor: the measurement, except that a fall or a new skip which no trailer of the new commits acknowledges
    keeps the previous value (the job goes red: this happens when a pull request was checked against an older base).
    A Playwright project that is no longer listed stays in the floor until a `Test-count-decrease:` trailer. When the
    tests did not succeed, the previous floor is carried forward (raised if more tests were listed; lowered only for a
    fall or skip a trailer acknowledges, and never from a Jest run in which a suite could not load), so a red `master`
    never blocks the pull request that fixes it. Such a run does not measure
    skips: a skipped count the floor did not have yet is saved as unknown (`null`) and set by the next successful run. When the previous commit has no entry, the newest `master`
    entry of the same name is the floor; only when there is none at all does a measurement start one (a `::warning::`).
  - *Recovery from "no test counts measured".* Wait for `master`'s CI, then re-run the failed job. A re-run replays the
    same merge commit, so **if `master` has moved on since, update the pull request's branch** ("Update branch", or push
    a commit): only a new run is compared with the new tip. If `master`'s run is done and there is still no entry (cancelled, runner failure, `[skip ci]` in the merge title, or evicted after 7 days
    without use), run CI on `master`: `gh workflow run ci.yml --repo sourav-dhar/shoonya-tp-studio --ref master`, wait,
    then re-run the pull request's job (or update its branch, as above). The newest entry of a commit wins.
  - *Escape hatches* are commit trailers in the pull request's own commits (`<base>..HEAD` without merge commits),
    visible in the PR: `Test-count-decrease: <reason>` (a total falls), `Test-skip: <reason>` (a skipped count rises);
    with the trailer the finding becomes a `::warning::`.
  - The Playwright projects CI runs and counts are named lists in `package.json` `config`: `pwProjects` (mocked) and
    `pwRealProjects` (real backend), one list for the run, the `--list` and the count check
    (`pw-projects.js flags|csv [mocked|real]`, `check-test-counts.js --project-list <config key>`); adding a project
    means adding it to its list. Dropping a project the base runs needs `Test-count-decrease:`; `PW_PROJECTS` is
    ignored in Actions. A new job that counts adds a step `uses:
    ./.github/actions/test-counts` with its own `name` (no `.` in it), `list-key` and a timeout that covers the wait.
    **Such a job cannot pass on its own pull request** when the base already runs its list (or it is a second Jest job),
    because no `master` run has saved its name yet; the same holds after renaming `scripts/ci/wait-base-cache.js` or
    changing the key format. Do not make it a required check before `master` has saved an entry (K-3.0-10c-4).
- **Floors are raised in ratchet-tighten pull requests.** Feature pull requests do not run `npm run coverage:update`
  (lint lock-ins of the files they changed stay fine). The coverage floor and other lint lock-ins are raised in a pull
  request `phase3/ratchet-tighten-<YYYY-MM-DD>` at each stage close, or when the `unit` summary's notice asks for it
  (`npm run coverage:update`, `npm run lint:baseline`). A `Coverage-drop:` pull request still commits its lower floor.
- **The lint baseline only shrinks.** `scripts/lint/eslint-baseline.json` holds, per file under `src/` and per ESLint
  rule, the errors, the warnings and the `eslint-disable` suppressions of the security rules (`no-eval`,
  `no-implied-eval`, `no-new-func`, `no-script-url`, `react/no-danger`, `no-restricted-properties`). `npm run
  lint:check` fails when any file gains a problem of any rule (a file may not lose one rule's warnings and gain
  another's), when a security suppression is added, and, in CI, when the committed baseline grew against
  `origin/master` (a renamed file keeps its entry). New files must be lint-clean. After fixing problems run `npm run
  lint:baseline` and commit. `Lint-baseline-growth: <reason>` in a commit allows an intended baseline growth. The
  `lint` job also keeps the absolute step `eslint --quiet` (no error-level problem outside tests: the security rules),
  because the CI builds run without the CRA ESLint plugin. `e2e/` and `scripts/` are not linted by the ratchet:
  `react-app/jest` rules misfire on Playwright specs.
- **Flaky tests: owned or foreign.** Playwright retries once in CI (`retries: process.env.CI ? 1 : 0`); a test that
  passed only on retry is listed in the `e2e-mocked` or `e2e-real` summary and as an annotation. It fails the job on a
  `pull_request` only when the PR changed that test's spec file (`scripts/ci/flaky-report.js --fail`); a flaky test in
  a spec the PR did not touch only warns (never block an unrelated PR). Whoever sees a foreign flake opens a
  `KNOWN-ISSUES.md` row with an owning card and quarantines the test with `test.fixme` and the row id, never silently. A `test.fixme` raises the skipped count, so that PR also carries a `Test-skip: <K-row id>` trailer.
  One manual re-run is allowed for an infrastructure failure (runner, network, image pull), named in the PR.
- **A required job that `needs` another must not pass when it is skipped** (P-39). `e2e-mocked` runs with
  `if: ${{ !cancelled() }}` and its first step fails when `build-e2e` did not succeed; a job skipped by a failed
  `needs` would otherwise count as passing under branch protection. `visual` and `e2e-real` copy the guard.
- **Older PRs after the ratchets land.** A branch cut before 3.0-1a merged has no `scripts/` ratchets: after
  rebasing run `npm run lint:check` and fix any new problem in its new files. A branch that still edits
  `docs/handoff/test-baseline.json` deletes it when it merges `master` (`git rm`): the file is gone since 3.0-10c.
- **Coverage stays above the floor.** `docs/handoff/coverage-baseline.json` holds, for lines, statements, functions and
  branches, the measured percentage and the floor: measured minus 0.2 points (about 39 uncovered lines today). Jest's
  coverage excludes the vendored Label Studio build (`jest.collectCoverageFrom` in `package.json`; instrumenting its
  5.8 MB script hung Jest). A metric below its floor fails the `unit` job, unless the base commit's own measured
  value (saved by its master run in the Actions cache `coverage-summary-<sha>`) is equally low or lower: then the PR
  only warns, because it does not lower coverage. A cache miss means the floor alone decides. The floor is only
  raised by `npm run coverage:update` (a rise of 0.2 points or more is reported as a notice, never forced); lowering it
  against `origin/master`, or being under it, needs a `Coverage-drop: <reason>` trailer in a commit of the PR. A
  `Coverage-drop:` PR also runs `npm run coverage:update` and commits the new floor: otherwise the trailer only
  silences the PR, and the `unit` job of the master push (no trailer there) goes red.
- **Ratchets only shrink.** `e2e/a11y-baseline.json` and `e2e/layout-baseline.json` hold, per
  `<view>|role<r>[|check]`, a count per rule id (canonical JSON: keys sorted at both levels, two-space indent, trailing
  newline, no zero count, no empty entry). A rule whose count grows fails (a second instance of an existing violation
  counts); a fixed one makes the spec fail until its entry is lowered; a new view must have no entry. The engine is
  `e2e/support/ratchet.js` (`ratchet(baseline, key, actual)` returns the rules that were `added` and `fixed`; malformed
  input throws), tested by `npm run test:scripts`. **The measurement comes from CI, not from a laptop** (PD-6a.1):
  `e2e-mocked` publishes the artifact `ratchet-actual` (3.0-6a2), and a card that fixed violations downloads it
  (`gh run download <run id> --repo sourav-dhar/shoonya-tp-studio -n ratchet-actual -D reports/ratchet-actual`) and runs
  `npm run ratchet:apply -- --actual reports/ratchet-actual`, which lowers counts and removes zeros but refuses any
  growth (exit 1, nothing written). `--prune` also removes keys that were not measured (a removed view); `--init` fills
  empty baselines (only once); `--allow-growth` takes higher counts and needs the trailer below.
  `RATCHET_WRITE=1` writes a key of the local run into the baseline for exploration only: never commit its output.
  The `lint` job runs `node scripts/ci/check-ratchet-growth.js e2e/a11y-baseline.json e2e/layout-baseline.json --against
  "$BASE_REF"`: a count that is higher than on the base commit, a rule that is new in a key, a new key with counts, or a
  file that is not canonical fails; a base without the file is a first run (notice). The only escape is a commit trailer
  `Ratchet-growth: <reason>` in the PR's own commits (growth then prints `::warning::` and is reviewed in the PR). Use
  it for a dependency upgrade that adds axe rules or counts no screen change caused, or for a decision recorded in
  `DECISIONS.md` (for example D15 changing the roles of the keys); never for a restyle.
  The reason needs at least 8 characters, which is a hint that it says something, not a control (the reviewer reads
  it); a trailer with only blanks never counts, for any of the escape-hatch trailers (`trailerValues` drops it).
  **The first baselines** (3.0-6a2, `npm run ratchet:apply -- --actual <dir> --init`) are growth against a base of `{}`:
  that commit carries `Ratchet-growth: starting baselines measured in CI (3.0-6a2)`, and so does any later `--allow-growth`
  commit (for example `Ratchet-growth: D15 changes the roles of the keys`).
  `--collect` refuses a measurement directory that lacks the `a11y/` or the `layout/` directory (that kind was not
  measured, so `--prune` must not wipe its baseline), records of different commits, and keys that are empty, `__proto__`
  or hold a control character; `--actual` writes both baselines all or nothing. `RATCHET_WRITE=1` is refused when `CI`
  is set. Like its siblings, the growth check runs from the pull request's own checkout, so a PR that edits it is judged by
  its own edit: 3.0-9 puts the check, the engine and the baselines under CODEOWNERS (K-54).
- **Bundle budget.** `scripts/bundle/budget.json` holds the budget (measured plus 2 %, rounded up) of the gzip size
  (level 9) of the main script, of all scripts and of all styles, recorded from the `build` job's own bytes
  (Node 22): `gh run download <run id> --repo sourav-dhar/shoonya-tp-studio -n bundle-sizes` then `npm run
  bundle:update -- bundle-sizes.json` (it refuses sizes measured with another Node major). Over budget fails the
  `build` job, unless the base commit's measured sizes (cache `bundle-sizes-<sha>`) are equally big or bigger (then
  a warning: the PR does not grow it). A PR that legitimately grows the bundle raises the budget with
  `npm run bundle:update`, carries a `Bundle-budget-raise: <reason>` trailer and adds a line to `DECISIONS.md`.
  `npm run bundle:check` on a laptop prints that its sizes are advisory (other zlib, other chunk ids).
- **An open PR picks up these gates on its next run** (a pull-request run uses the merge commit's `ci.yml`). A PR that
  makes no change to `src/`, the dependencies (`package-lock.json`), `.env` or `public/` builds and measures exactly
  what its base does, so it cannot fail them for its own sake.
- **No skipped or loosened test without a written reason** in the commit body and the PR.

## Characterization tests (P1)

- Written first, committed as `test(<id>): pin <screen> behaviour`, green on the unchanged code. CI proves it
  (`unit` job, pull requests): the Jest files of every `test(<id>): pin` commit are run in a temporary worktree of the
  base commit (`check-characterization.js`), together with the snapshots of those tests and the test helpers
  (`src/test-utils/**`, `src/setupTests.js`, `__mocks__`) the branch changed, which come from the branch's HEAD. A pin
  commit may add only Jest tests, their snapshots, test helpers, `e2e/` files and `docs/handoff/test-baseline.json`;
  any other file in it (app code) fails the check, and so does a pinned test that needs the PR's new app code. A run
  must show every pinned test passed (none skipped, todo or missing: a file holding only `test.skip` is not a pin).
  A pinned test or snapshot that a later commit of the branch changed also fails (running the pin commit's version
  would prove nothing about what ships), unless a commit of the branch carries `Characterization-change: <reason>`
  (non-empty); the check then prints a warning and runs the pin commit's version.
  Playwright pins are checked by the reviewer.
- Restyle (`style:`) commits never edit them. A deliberate change (a decision such as D4, D9, D11, D18) carries the
  trailer `Characterization-change: <reason>` in that commit.
- A `fix:` commit has its own failing-then-passing test (the failing state shown in the commit body, or a preceding
  commit `test(<id>): failing ...`, which the characterization check does not run).
- Assert behaviour: roles, request method, path, query and exact body, navigation, stored keys, visible text. Do not
  assert class names or colours unless the card says so.

## Jest kit (3a-1.1)

All of it is under `src/test-utils/` and exists since 3a-1.1; none of it changes the app (the one app file is
`makeStore` in `src/redux/store/store.js`, additive: the default export is still the one singleton the app uses).

| Helper | File | Use |
|---|---|---|
| `renderWithProviders(ui, { route, path, role, user, preloadedState })` | `src/test-utils/renderWithProviders.js` | a **fresh store per call** (never share state between tests: seed through the options, do not dispatch into the singleton); `route` is a path or an array of history entries (the last is current); `path` wraps `ui` in a `<Route>` so `useParams` works; `role` 1-6 seeds the signed-in user (`fetchLoggedInUserData.data`), `user` is merged over it (or stands alone without `role`). Returns the Testing Library result plus `store` and `getLocation()` (`{ pathname, search }` of the router now, read from a child that renders nothing) |
| `userForRole(role)`, `ROLE_ACCOUNT` | `src/test-utils/users.js` | a deep copy of the `me` body of the seeded account of that role (1 `annotator`, 2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner`, 6 `admin`); throws `no user for role <n>` otherwise |
| `mockHttp(routes, { unmatched })`, `requestKey` | `src/test-utils/http.js` | answers `fetch` and the axios transport (`axios.get/post/put/patch/delete`, what `apitransport.js` calls); `calls` records `{ via, method, key, url, body }`; `restore()` puts everything back |
| `setViewportWidth(px)`, `resetViewport()` | `src/test-utils/viewport.js` | sets `window.innerWidth`, installs a `matchMedia` for `min-width`/`max-width` in px, and tells existing listeners, so `useMediaQuery` follows a later resize |
| `galleryCss(theme)`, `overlayCss(theme)`, `dataTableCss(theme)`, `tssCss()`, `linesNotIn`, `DEFAULT_THEME`, `normaliseColours` | `src/test-utils/themeGallery.js` | (3a-2b.1) renders a fixed gallery of MUI components (buttons, tabs, tables, paper, app bar, fields, type, dialog, menu, popover) and a mui-datatables table with its filter panel open, each in its own emotion cache, and returns the CSS rules one per line (class hashes dropped, equal colours spelled alike). `theme.pin.test.js` snapshots the rules a theme adds to MUI's default theme; a theme card that changes a value updates that snapshot with `Characterization-change:` (K-132). `tssCss()` is cumulative: mui-datatables' tss-react cache cannot be isolated, so compare what each render added |

Rules for the kit:

- **Users are captured, not invented.** `src/test-utils/fixtures/me/role-<n>.json` are the `GET /users/account/me/fetch/`
  bodies of the six seeded accounts, written by `scripts/fixtures/capture-me.js` from a fresh seeded preview (P-101):
  `scripts/preview.sh up --reset`, then `node scripts/fixtures/capture-me.js` (loopback API only; passwords are read
  from the git-ignored accounts file and never printed; it refuses a body with an address outside
  `@preview.shoonya.invalid`). Two runs on one database, and a run after a second fresh seed, give identical files.
  When 3.0-4b merges, `users.js` switches to `e2e/fixtures/real/role-<n>.json`, an equality test is added and the
  captured files are deleted (`Characterization-change: users come from the recorded fixtures (3.0-4b)`).
- **`mockHttp` keys** are the 3.0-4a request key: `"<METHOD> <pathname>"`, then `?` and the query pairs sorted by name
  then value, then ` #` and the first 10 hex of the sha1 of the body's canonical JSON (a `Date` hashes as its ISO
  string; host ignored). Lookup: the exact key, then `"<METHOD> <pathname>"`, then the longest key ending in `*` that
  prefixes the key. A route is `{ status = 200, body }` or `(req) => ({ status, body })`. Known differences from
  `e2e/support/requestKey.js` (P-103): a `URLSearchParams`, `FormData` or `Blob` body adds no hash; a `Request` object
  passed to `fetch` is read by url and method and **its body is ignored**; axios `params` are appended as axios
  serialises them (`null` and `undefined` skipped, arrays as `name[]`). The agreement test
  `src/test-utils/requestKeyAgreement.test.js` (3a-1.2) runs both `requestKey` functions over 28 requests and lists
  these differences as expected; change either module and it fails until the other follows.
- **`unmatched`.** `"throw"` (default): an unmatched call rejects with `mockHttp: no route for <key>` **and** `restore()`
  throws the list, so call `restore()` in `afterEach`: the test fails even when a component swallows the rejection.
  `"empty"`: 200 with `[]` for GET and `{}` otherwise. `axios.create()` instances and `axios(config)` are not covered.
  Several mocks at once are restored **in reverse order** (`inner.restore()` before `outer.restore()`); the last `restore()` puts back the original `fetch` and axios.
- **Shell tests call `setViewportWidth` first** (`common/Modal.jsx` reads `window.matchMedia` on every mount, even
  closed, and jsdom has none) and `resetViewport()` in `afterEach`. At 390 `useMediaQuery` is `false` on the first
  render: `await` a `findBy...` before querying the drawer.
- **The app's own singleton store** is not the render's store: code that imports the store directly (`src/utils/utils.js`,
  `SubTitlesUtils.js`, `sessionExpiry.js`) reads and dispatches the singleton, never the store `renderWithProviders`
  returns. Tests of such code import `store` from `src/redux/store/store.js` themselves and reset what they set.
- **The capture script** (`capture-me.js`) refuses redirects, accepts only `--out` inside `src/test-utils/fixtures`, checks every
  body against `scripts/seed/accounts.json` and a top-level key allow-list, and writes all six files or none.
- Jest cannot parse `date-fns/esm` (K-107): a test that imports `web.route.js` or one of the eleven screens that use it mocks it with `jest.mock("date-fns/esm", () => jest.requireActual("date-fns"))`.
- Header refetches `me` on mount and the answer replaces the store's user: route `GET /users/account/me/fetch/` to the
  same `userForRole` in every shell test.

Role matrices use `test.each([1, 2, 3, 4, 5, 6])`. Charts are tested by mocking `react-chartjs-2` or `recharts` and
asserting the data passed in, never pixels. Nothing in the app persists redux state (K-44).

## Route guard (3a-3.2)

`src/ui/navigation/routeAccess.js` lists which roles may open a restricted page; `RoleRoute.jsx` applies it inside
`Layout`. **It is a convenience for the person using the app, not a security control**: the page code is in the public
bundle, anyone can change the JavaScript or call the API directly, and the backend checks the role on every request
(P-123, K-113). The guard only has to agree with the backend and fail closed on anything that is not a known role.

- `src/web.route.access.test.jsx` is the proof: every signed-in route x role 1 to 6 (page stubs inside the real `Layout`),
  other spellings of each guarded URL (upper case, trailing slash, percent escape), the not-yet-known role (loader, never
  the page), signed out (start page), the 404 route, and a `?next=` address (ignored: the guard never redirects). Its
  expected role lists are written out in the test, not read from `routeAccess.js`: change a row in both on purpose.
- Add a route to `web.route.js`: wrap its `component=` in `<RoleRoute>`, add a row to `routeAccess.js` when roles are
  restricted, and add a line to the matrix. Label Studio, audio, OCR and CL-transcription routes stay unwrapped and are
  listed in the test's "unguarded on purpose" list. The completeness tests of the same file fail the build for a route
  that has neither a matrix line nor an allow-list entry, and for a signed-in route outside the list without `RoleRoute`.
- The guard reads `role` only (the backend's `me` has no `is_superuser`): a superuser with role 1 is refused by address (K-114).
- Mocked e2e `e2e/route-guard.spec.js` (desktop and mobile) signs in with an explicit `me` body per role (the role-mode
  `mockApi` arrives with 3.0-4b2); the real-backend spec is `e2e-real/route-guard.spec.js` (`annotator` on `/admin`,
  `manager` on `/workspaces` and `/admin`).
- The error boundary (`AppErrorBoundary`) shows a fixed message and writes the error to the console only; the tests assert
  the page never contains the error's message or stack.

## Mocked e2e

`mockApi(page, options)` (`e2e/support/mockApi.js`) intercepts `http://api.test`, has two modes, and returns
`{ calls, unmatched, expectNoUnmatched() }` in both (`calls` is `{ method, key, url, body }` per request, without the
CORS preflight). In both, `login` picks the answer of `POST /users/auth/jwt/create` and `session: "expired"` makes every
other call answer 401; neither an override nor a recording changes those two.

**Legacy mode** (no `role`): `fixtures` maps `"METHOD /path"` (trailing slash optional) to a body or to a function of the
request; then a role-5 `me`, `[]` for a GET and `{}` for anything else. `overrides` or `strict` without `role` throws.

**Role mode** (3.0-4b2, `mockApi(page, { role, strict, overrides })`): answers from `e2e/fixtures/real/role-<role>.json`
with the recorded status and body. A role-mode spec takes `test` and `expect` from `e2e/support/roleTest.js` and calls
the `roleApi(role, options)` fixture instead: the same mock, and at teardown a request that got no answer **fails the
test by itself** (a test that means to cause one empties `api.unmatched` after asserting it). It first fixes the page clock at `FIXED_NOW` (`2026-12-15T10:00:00+05:30`,
`e2e/support/clock.js`), because screens build request bodies from `new Date()`: call it before the first navigation.
`fixtures` with `role` throws.

- **Keys** are `requestKey`: `"<METHOD> <path>"`, then `?` and the sorted query, then ` #` and a hash of the body.
- **Lookup order:** `overrides[key]`, `overrides["<METHOD> <path>"]`, the longest `overrides` key ending in `*` that
  starts the key, the recording. An override is `{ status = 200, body, delayMs }` or `(request) => ({ status, body })`,
  which may be async. In an exact or `"<METHOD> <path>"` key the path's trailing slash is optional (two keys that
  differ only in it throw); a `*` key is compared as written, and a key that matches nothing is silently unused.
- **Mutations** are never recorded: each test answers them with `overrides`.
- **Strict** (the default): a request with no answer gets 501 `{ "mockApi": "no fixture", "key" }` and is listed in
  `unmatched`; the `roleApi` fixture checks it at teardown (with a bare `mockApi`, call `api.expectNoUnmatched()`).
  `strict: false` answers like the legacy mode.
- **Wait for the answer before asserting an empty screen:** "No records" is on the project list before it has answered,
  so register `page.waitForResponse` before the navigation and assert its status (`roles-smoke.spec.js`).
- **No fixture exists** for `GET /data/instances/<id>/pipeline_dataset_stats/` (the pinned backend answers HTML 404,
  K-121): a dataset-details test overrides it with `{ status: 404, body: {} }`.
- **Third parties:** role mode aborts every host but `localhost`, `127.0.0.1` and `api.test` (the transliteration and
  glossary services are live, K-122). A test that needs an answer from one adds its own `page.route`, which wins. Legacy
  mode blocks nothing: `csp.spec.js` answers the transliteration service itself and fails if a request gets past that.
  WebSockets are not intercepted (the app opens none).
- **Recordings** are read into a cache of `mockApi`'s own, so a spec cannot change what a later test is answered.
- **Route guard (D3):** a role that may not open a page sees "Not available for your role" and the page makes none of
  its requests; open a view as a role `src/ui/navigation/routeAccess.js` admits (K-3.0-4b2-1).

`signInAs(page, role, { route })` plants the tokens and opens the route. Roles map to accounts: 1 `annotator`,
2 `reviewer`, 3 `superchecker`, 4 `manager`, 5 `owner` (a superuser, like the live owner), 6 `admin`.
`e2e/roles-smoke.spec.js` shows both modes; `e2e/support/mockApi.test.js` and `roleTest.test.js` pin the lookup order,
the refusals and the teardown without a browser.

## Fixtures (3.0-4b)

Recorded from the backend at the pinned sha (`ops/ci/core-ref`), with `ENV=ci` (DEBUG off, as CI), from a fresh seed
(`seedVersion` of the manifest, `meta.json`), against the **production** preview bundle (P-136), as each of the six roles
on every view of `e2e/routes.js`. Re-record when a card adds a view or changes the requests a screen makes, when the pin is
bumped, when the seed's data changes (P-138), or when the contract test fails:

```bash
npm run build:preview
scripts/preview.sh up --reset --ci-env --bundle build   # a fresh database: same ids, new passwords
npm run fixtures:discover      # lists the requests per role and view into e2e/fixtures/requests.json; blocks every mutation
SHOONYA_FIXTURE_DENYLIST=<private file> npm run fixtures:record   # refuses another backend sha or user, a dirty clone, a non-CI environment, no deny list (unless --no-denylist) and any finding; writes e2e/fixtures/real
npm run fixtures:scan          # CI's own scan of every committed file (also with SHOONYA_FIXTURE_DENYLIST=<private file>)
git diff e2e/fixtures          # review: only the expected keys change
scripts/preview.sh down
```

The files: `e2e/fixtures/requests.json` (one entry per request key: `method`, `path`, `body`, `roles`, `readOnly`, `note`),
`e2e/fixtures/real/role-<n>.json` (`{ "<requestKey>": { "status": n, "body": any } }`), `manifest.json` (a byte copy of the
seed manifest) and `meta.json` (`coreRef`, `seedVersion`); all written by `stableStringify`, no timestamps, so recording
twice (also after a reset, discover included) gives byte-identical files. Mutation responses are never recorded: a screen
test answers them with an `override`. Bumping the backend pin is its own small PR: change `ops/ci/core-ref`, re-record, review
the diff.

**Discover (`scripts/fixtures/discover.js`, P-137).** One login per role, then a fresh browser context per role **and** view
(a 401 would log the role out for the rest of a shared one): `Asia/Kolkata`, `en-IN`, 1440 x 900, the role's real tokens
planted before the page's scripts, the clock fixed at `FIXED_NOW`, `#<path>` opened, network settled, the view's steps,
settled again. Every request that `isReadOnly` rejects is answered by the browser route with 409 and never reaches the
backend (it is still listed, `readOnly: false`); requests to any other origin are aborted and counted. Each run rebuilds
`requests.json`: a key no view makes any more is dropped and printed (`dropped`), a `false` is never flipped to `true`. A
partial `--roles` run, or a run in which a view failed, does not write the file. It refuses (exit 2) an `--api` or
`--web` that is not `localhost` or `127.0.0.1`.

**Record (`scripts/fixtures/record.js`, P-139, P-140).** Fail-closed, in this order, and **nothing is written** unless every
step passes: (1) `--api` is local; `SHOONYA_FIXTURE_DENYLIST`, when set, is readable (exit 2); without a deny list the
recorder prints `no deny list: private literals are NOT checked` on stderr and refuses (exit 2) unless `--no-denylist` is
given (tests and CI have none: the live host, address and mailbox are only checked with the private file, so use it for
every recording that is committed); (2) `preflight.js` `checkRecordable`: the running backend sha, the clone's HEAD and
`ops/ci/core-ref` agree, the clone is clean, `.state/env` is `ci`, a seed manifest exists (exit 1, each problem with
its fix); (3) before any request, every `readOnly: true` entry is asked again whether it may be replayed (`isReplayable`,
body included: a stale entry, a `send_mail` body), a GET whose last segment `backend-get-routes.json` marks as mutating or
has not judged is refused, the key must match the request, and the key, path and body must pass the sanitiser unchanged;
path segments are compared **decoded** (`/x/%61rchive/` is `archive`), and an undecodable segment, an encoded slash or an
encoded dot segment (`%2f`, `%5c`, `%2e%2e`) is never read-only; (4) each role logs in (redirects are errors), then the
backend identity is confirmed: `GET /users/account/me/fetch/` as that token must answer the id of the seed manifest and the
address of the committed catalogue for the role (exit 1 otherwise); then replay with Node `fetch`, as each role, in key
order, with `redirect: "manual"`: a same-origin GET or HEAD redirect (Django's slash) is followed by hand, at most three
hops, the target asked the same two questions as an entry, any other redirect refused (P-140); a non-JSON answer is
skipped with a warning, 204 is a null body; (5) every body is sanitised, the response map's keys again, any sanitiser
warning that is not a timestamp rewrite refuses, and any literal of the run's six passwords or twelve tokens in anything
to be written refuses (kind `secret-literal`, independent of every pattern; the passwords come from the git-ignored state
file through `scripts/seed/accounts-file.js`); findings print `<role> <key> <path> <kind>`, never a value; (6) the files go
to `<out>/real.tmp-*`, are scanned a second time with the CI scanner, and only then replace `<out>/real` (a failure removes
the directory; a crash can leave `real.tmp-*` or `real.old-*`, which `.gitignore` keeps out of a commit: delete them). A
finding is never solved by weakening a rule: fix the seed, add a reasoned `allowed.json` entry for a harmless public value,
or stop and report. Until branch protection (3.0-9) the owner's review of the `e2e/fixtures` diff is the real gate.

**CI.** The `unit` job runs `npm run fixtures:scan` (`scan.js e2e/fixtures --require-files`): it fails on a finding, on an
unreadable `SHOONYA_FIXTURE_DENYLIST` and, unlike the 3.0-4a test, when the directory is empty or missing.

**Safety (3.0-4a, P-92, P-94, P-97).** The repository is public and recorded bodies come from a live backend, so nothing
is committed unless `scripts/fixtures/sanitise.js` finds nothing to report. It rewrites the harmless (the preview API
origin becomes `http://api.test`, the preview web origin becomes root-relative, a timestamp later than the limit, which
is `RECORDER_LIMIT` = `FIXED_NOW` plus one day for the recorder, becomes the seed anchor `2026-12-12T09:00:00Z`) and
masks and **reports** the rest as findings of a kind: `jwt` (outside `access`/`refresh`), `secret-key` (a value below a
secret-named key, in any spelling; a number when a key above it ends in a secret word), `password` of the P-49 format,
`secret-pattern` (bearer and authorization headers, cloud and code-host keys, PEM blocks, `scheme://user:password@host`),
`dummy-secret` (the committed `ops/preview/preview.env`), `denylist`, `email` outside `@preview.shoonya.invalid`
(also percent-encoded, as an entity, full-width, with invisible characters, quoted, `user@localhost`), `ip` (IPv4 and
IPv6), `home-path`, `traceback` (a Python traceback or a `File "...", line N` frame), `fs-path` (an absolute path under `/app`, `/usr`, `/var`, `/opt`, `/etc`, ... or on a drive letter), `server-banner` (`nginx/1.x`, `Django/3.x`, `Server: ...`), `origin` outside `http://api.test` (any scheme, `//host`). The recorder refuses to write on
any finding; a finding names a path and a kind, never the value, and a key that is not a plain word is shown as
`[k<n>]`. `node scripts/fixtures/scan.js [root] [--require-files]` (default `e2e/fixtures`) checks every file under a
root: JSON parsed and scanned again as raw text (a duplicate key cannot hide the first value), other text files raw,
binary files skipped, a symlink or a file that cannot be read is a finding, and it exits 2 when it cannot scan at all
(no such directory, `SHOONYA_FIXTURE_DENYLIST` set but unreadable); `--require-files` fails on an empty root (the CI
step of 3.0-4b1). The test `committed fixtures contain no forbidden content` runs it in the `unit` job on every PR.
`SHOONYA_FIXTURE_DENYLIST` names an optional file outside git (one literal per line, for example the live host) that
is also masked and reported; nothing prints its content. A harmless public value that is flagged goes into
`scripts/fixtures/allowed.json` (`origins`, `emails`, `ips`: exact entries, each with a reason in `_reasons`, guarded by
`allowed.test.js`) and is reviewed in its PR (`.github/CODEOWNERS` names the owner of `scripts/fixtures/` and
`e2e/fixtures/`; enforcement arrives with the branch protection of 3.0-9); a pattern is never weakened to get past a
finding.

Request classification (`scripts/fixtures/classify.js`, P-94): the deny list (`send_*`, `schedule_*`, `project_export`,
`project_publish`, `archive`, `pull_new_items`, `remove_duplicates*`, `change_*`, the celery job routes) applies to
**every** method, because the backend has GET routes that change state; then GET and HEAD and nine named analytics
POSTs are replayed, the last path segment matching exactly, and a POST whose body has a truthy `send_mail` or a `send_*`
key is not. `scripts/fixtures/backend-get-routes.json` lists every GET-capable route of the backend at `ops/ci/core-ref`
with a hand-judged `mutating` flag; its test checks the classifier against it, and where a clone of the pinned backend
exists (`SHOONYA_CORE_DIR`, or the sibling `backend-preview`) the table against the clone's code. After a pin bump:
`node scripts/fixtures/backend-routes.js <clone> --write`, judge every `"mutating": null` by hand. Merging and writing
`requests.json` is `scripts/fixtures/requests.js` (`mergeRequests` flips a stale `readOnly: true`; `isReplayable` asks
the classifier again at replay time); the request key and the response-shape diff are `e2e/support/requestKey.js` and
`shape.js`. All of these are pure modules with Node tests in `npm run test:scripts`.

## Views, visual baselines, axe and layout (3.0-6a, 3.0-6b)

`e2e/routes.js` lists the views: `id`, `path` (with `{manifest.keys}` and `{self}`), `roles` (default 5 and 1 under
D15; 6 and 1 for the views only role 6 may open), `widths` (default 1440 and 390), `tab` or `steps` (clicks, fills,
key presses, waits that open a tab, menu, popover, dialog or snackbar), `ready`, `dense`, `visual`. Ids are permanent.
Helpers (3.0-4a): `rolesOf(route)` and `widthsOf(route)` apply the defaults, `stepsOf(route)` expands `tab` to a first
`click` step and checks that every step has exactly one action, `resolvePath(route, manifest, role)` fills the placeholders
from the seed manifest (an unknown one throws `route <id>: unknown placeholder {..}`), `runSteps(page, route)` performs
the steps (the caller waits for the page to settle before and after). `e2e/support/roles.js` holds the role-to-account
map and the D15 role constants (`SHOT_ROLES`, `ROLE6_SHOT_ROLES`), `clock.js` `FIXED_NOW` and `fixClock`, `session.js`
`signInAs`.
Screenshot name `<id>--role<r>.png` under `e2e/__screenshots__/visual-1440/` and `visual-390/`.

- **Baselines are written only in CI on amd64** (P-11). `scripts/visual-update.sh --update '<id pattern>'` (or
  `--update-all`, only in the theme-level tasks 3a-2b and 3a-6) needs the branch pushed (the controller pushes),
  dispatches the CI job `visual-update`, waits, downloads `visual-baselines` and unpacks it; commit the PNGs.
- Every PR body carries a line `Visual-views: <id>, <id>` (or `none`, or `all` for 3a-2b and 3a-6); the `visual` job
  fails when a changed or new PNG belongs to a view not on that line.
- The PR's file view shows changed PNGs side by side; the `visual-gallery` artifact shows expected, actual and diff
  for failures. Look at every changed PNG (P6).
- **Adding a view:** add the entry; re-record fixtures; run the axe and layout specs (the new keys must be empty);
  write its baselines with `--update '<id>'`; name it on the
  `Visual-views:` line.
- Axe runs `wcag2a` and `wcag2aa` per view and role; layout checks 360 px overflow on every view and 20 px and 32 px
  root font on `dense` views.

## Real backend (3.0-5)

**CI job `seed-real` (3.0-5a).** It runs the seed's Docker test (`npm run test:seed-real`, 21 cases since 3.0-3b2) on a hosted runner
against the backend at the pin. Four things to know:

- *Images.* `.github/actions/core-images` restores the backend image and `postgres:11`, `redis:7-alpine` and the pinned
  Mailpit as one `docker save` tarball compressed with zstd (key `core-images-v1-<os>-<arch>-<backend sha>-<hash of
  ops/preview/compose.preview.yml>`, no restore keys); on a miss it clones the backend at the pin, builds, pulls the three
  services, saves the tarball and caches it. After either path the image label `org.shoonya.core-sha` must equal the sha or
  the step fails. A pin bump costs one cold build (K-56: the build downloads nltk data and can stall; one re-run is the
  policy); entries unused for 7 days are evicted, `master` runs keep the current one warm. **Only runs that are not
  pull requests save the entry** (a pull request restores, never saves: its runs cannot each store 860 MiB and push other
  entries out of the 10 GB cache); so after a pin bump every pull request run builds cold (about 6.5 minutes) until the
  first push to `master` has saved the entry. **What protects the cache from poisoning is its scoping, not the label check:**
  an entry is visible to the branch (or pull request) that saved it and to branches made from the default branch's
  entries, a pull request run can restore `master`'s entry but cannot write to it, and `master` only saves from `push`
  events. The label comparison catches a wrong or stale image, not a forged one (a forged tarball carries any label).
  A sidecar of image ids inside the same entry would not change that (a forger writes the sidecar too), so none is kept. Measured on PR #32 (hosted `ubuntu-26.04`: Docker server 29.4.2 with the containerd image store, Compose v5.1.3,
  zstd 1.6.0, `lsof` present, 145 GB disk): cold build and save 169 s, tarball 860 MiB (disk used 59 GB to 64 GB), the
  whole action 2 m 55 s; warm: restore and `docker load` 15 s, the whole action 25 s; the test itself 3 m 23 s cold and
  2 m 32 s warm. The Mailpit digest reference does not resolve after `docker load` on this image store, so Compose
  still pulls that one 30 MB image (K-97); the other three images come from the tarball.
- *Passwords are masked at generation.* The step opens descriptor 3 on its own stdout (`exec 3>&1`) and sets
  `ACCOUNTS_MASK_FD=3`; every `accounts-file.js ensure` (the test's own and `preview.sh`'s) then writes
  `::add-mask::<password>` for every password of the state file, new and kept, to that descriptor before anything can print
  one (the summary of `preview.sh up` prints the logins; they show as `***`). The descriptor bypasses `| tee`. **Do not run
  the test through `npm run` in CI: npm closes every descriptor above 2 for its children** (K-94); the step runs the
  command string of the `test:seed-real` script with `bash -c`. A descriptor that is empty, not open or not writable is
  exit 2 (only an unset variable means "no masking"), and so is a password in the state file that is not `pv-` plus 24
  letters or digits (a hand-edited file), so a step that cannot mask fails instead of leaking. **Every step of a job that
  can generate or print a password (the `e2e-real` job of 3.0-5b included) opens `exec 3>&1` and exports
  `ACCOUNTS_MASK_FD` itself;** a structure test pins this for `seed-real`.
- *Artifacts are redacted.* `node scripts/seed/accounts-file.js redact <state file> <file>...` replaces every password by
  `***` in place (also its base64 forms, standard and URL alphabet, at the three alignments, for example inside an
  `Authorization: Basic` header); `scan` exits 1 when one is left; both exit 1 when the state file holds no password. The job uploads only `reports/seed-real.txt`, `reports/backend-logs.txt`
  and `reports/seed.log`, after `redact` and `scan` succeeded, and only on failure; `ops/preview/.state/` is never uploaded.
  On success it scans the raw output too.
- *Checking a run.* After a run: `gh run view <run id> --repo sourav-dhar/shoonya-tp-studio --log --job <job id> | grep -cE
  'pv-[A-Za-z0-9]{24}'` must print `0` (and `grep -c '\*\*\*'` more than 0 when the logins were printed). A dispatch with
  `core_ref` is made on a throwaway branch only (`git push origin <ref>:refs/heads/ci/core-check-<sha7>`, then
  `gh workflow run CI --repo sourav-dhar/shoonya-tp-studio --ref ci/core-check-<sha7> -f core_ref=<sha>`, then delete the
  branch): a dispatch writes check runs with the job names on that commit (K-95). The workflow has only the triggers
  `pull_request`, `push` to `master` and `workflow_dispatch`; a structure test fails on `pull_request_target` or
  `workflow_run`.

**CI job `e2e-real` and the local run (3.0-5b).** `scripts/e2e-real.sh [--rebuild] [playwright args]` (`npm run e2e:real`)
builds `build-real/` with the `build` job's own command when it is missing (**after a change under `src/`, use
`--rebuild`**), checks that the API answers, then runs `E2E_REAL=1 npx playwright test` (projects `contract` then `real`,
one worker). `E2E_REAL=1` switches `playwright.config.js` to `e2e-real/`: the bundle on `http://localhost:4175`
(loopback only), `Asia/Kolkata`, `en-IN`, trace kept on failure, **no HTML report**. Exit 2: `PREVIEW_API_PORT` is not
8010 (the bundle is built for it); exit 3: no preview answers. The specs:

- `contract.spec.js` (no browser): the pin and seed manifest, then for each role every recorded request of
  `e2e/fixtures/real/role-<n>.json` is sent again with that account's token (only entries `requests.json` marks
  read-only, the recorder's redirect rule) and status and shape must be equal (`e2e/support/shape.js`), a list recorded
  with elements must not come back empty, and every read-only request of the role must have a fixture (P-3.0-5b-5). A role
  with no fixture fails, and so does a running backend other than `ops/ci/core-ref`. `scripts/ci/contract-run.test.js`
  runs this spec against a stub backend in the `unit` job.
- `login.spec.js` (8), `projects.spec.js` (3), `route-guard.spec.js` (3), through the real UI. `e2e-real/support/test.js`
  aborts every request to another machine and **fails a test whose page wrote anything** (any request to the API that is
  not a read or the login). The project list shows ten rows a page: look a project up with its search field
  (`support/projects.js`), and assert "not listed" on the list's own response.

In CI the job starts the stack with the same `scripts/preview.sh up --ci-env --no-frontend` in the foreground while the
bundle builds in the background, so the mask lines (below) reach the runner and a failed start fails that step. On
failure it uploads `test-results/`, `reports/pw-results.json`, `reports/backend-logs.txt` and `reports/seed.log` after
`redact` and `scan` over every file but the zips. **`test-results/*/error-context.md` holds what was typed into a form,
a password included** (K-3.0-5b-1). The zipped traces are not redacted (P-70). A new artifact path must go into both the
redact step and the upload list; `scripts/ci/e2e-real-workflow.test.js` pins both.

**The release gate of custom forms (P7-1, P7-2; project `forms`).** `e2e-real/forms/*.spec.js` (tests M1-1 to M1-15 of
the data pipeline plan) runs after `real`. These specs write, so they use `forms/support/test.js`, not `support/test.js`:
it aborts requests to other machines and fails on an uncaught page error, and lets writes through. Each file makes its
own datasets and projects, named `(e2e <run id>)`; run one file alone with `E2E_REAL=1 npx playwright test
--project=forms --no-deps <name>` (after `scripts/e2e-real.sh --rebuild` once, or with `npx serve` on 4175). The people
`annotator`, `photo`, `reviewer` and `superchecker` are members of the new projects only. A `test.fail` case is an open
defect (`K-p7-1-*`): when it starts to pass, remove the mark. A phone check must measure the controls: Label Studio's
card clips what does not fit, so "no sideways scroll" is not enough.

The first contract
test asserts that the fixtures were recorded from the pinned backend and that the live seed manifest equals the
recorded one (if not: re-record, it is not flaky). Accounts: the catalogue `scripts/seed/accounts.json` (no passwords) and
the passwords the job generated into `ops/preview/.state/accounts.local.json` (`readCatalogue` and `ensureAccounts` of
`scripts/seed/accounts-file.js`, read through `e2e-real/support/accounts.js`); nothing with a password is committed
(P-49). The seed manifest gives ids.

Rules (P-24): a mutation test creates its own uniquely named entities through the API (names end in
`(e2e <run id>)`) or uses an entity reserved below, restores what it changes, and never assumes test order. Invites in
tests and previews use `@preview.shoonya.invalid` addresses only (K-48).

| Reserved seed entity | Reserved for | Restore |
|---|---|---|
| project `bn-mono-translation` | 3b-3b pull then de-allocate | de-allocate in the same test (10 of its 30 tasks are pulled by `annotator`: 20 are left to pull) |
| user `nolang` | 3b-6 project member, 3c-2 workspace member, 3c-6 admin edit | remove or restore in the same test |
| project `summaries-draft` | 3b-6 add and remove a member | remove in the same test |
| workspace `empty` | 3c-2 add and remove a member | remove in the same test |

Read-only specs may use any seeded entity; they must not depend on counts another test changes. The specs of 3.0-5 are
all read-only and reserve nothing (P-3.0-5b-2).
