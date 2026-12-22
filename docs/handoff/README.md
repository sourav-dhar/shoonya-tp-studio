# Phase 3 handoff: start here

Phase 3 restyles the logged-in app (shell, profile, projects, workspaces, organisation, admin, datasets, analytics)
to the Language Atlas design system without changing behaviour. The annotation screens (Label Studio, audio, OCR,
CL-transcription) are phases 4 and 5 and are out of scope. The design is binding:
`docs/superpowers/specs/2026-12-18-phase3-design.md`.

Every session starts here, works on exactly one task, and ends by updating the files listed in "End of session".

`<repo>` in this guide is your checkout of the frontend repository (the directory that holds `docs/handoff/`). The
owner's private files sit next to the repositories, in `<repo>/..`; no absolute path of anyone's machine belongs in a
public file.

## Read order

| # | File | Why |
|---|---|---|
| 1 | `docs/handoff/README.md` (this file) | rules and procedure |
| 2 | run `npm run handoff:index`, then read `docs/handoff/generated/PHASE3-STATUS.md` | the `NEXT:` line, the state of every task, open owner decisions (`scripts/handoff-check.sh` writes it and prints `NEXT:`) |
| 3 | the newest file in `docs/handoff/sessions/` | what the last session did and how to resume it |
| 4 | the task's card: `docs/superpowers/plans/phase3/stage-3.0-pipeline.md` (stage 3.0) or `stage-3a.md` ... `stage-3d.md` | scope, tests to write first, acceptance |
| 5 | run `npm run handoff:index`, then read `docs/handoff/generated/KNOWN-ISSUES.md` and `docs/handoff/generated/DECISIONS.md` (the frozen tables plus every entry file; `scripts/handoff-check.sh` writes them too) | traps and decisions that apply to the task |
| 6 | `docs/handoff/TESTING.md`, `docs/handoff/PREVIEW.md` | how to run each test layer, how to preview |
| 7 | `docs/handoff/phase3-inventory.md` (only the sections the card cites) | facts about the code |
| 8 | the private file `<repo>/../PRIVATE-HANDOFF.md` (outside git) | only when the task touches the live server, secrets or accounts |
| 9 | `<repo>/../PARKED-ITEMS.md` (outside git) | questions the owner postponed; do not re-ask a parked item before its "revisit when" |

## Handoff files

| File | Holds | Updated |
|---|---|---|
| `README.md` | this entry point: rules, procedure, commands | when a rule changes |
| `status/<task>.md` | one task's state, branch, PR, dependencies and notes; format: `status/README.md` | by that task's branch only, at every state change |
| `PHASE3-STATUS.md` | a **frozen** stub (3.0-10b): the status table is generated into `generated/PHASE3-STATUS.md` | only by a commit with `Handoff-legacy-edit: <reason>` |
| `OWNER-SUMMARY.md` | **frozen** (3.0-10b): the short owner-decision rows of the status table; answers and changes are overlay files | only by a commit with `Handoff-legacy-edit: <reason>` |
| `DECISIONS.md` | **frozen** (3.0-10a): owner decisions `D<n>`, design decisions, planner decisions `P-<n>` up to P-157 | only by a commit with `Handoff-legacy-edit: <reason>` |
| `decisions/<id>.md` | one new decision per file (`P-<task>-<n>`, `D-<task>-<n>`), or an overlay of a legacy row; format: `decisions/README.md` | `npm run handoff:new -- decision --task <task>` |
| `KNOWN-ISSUES.md` | **frozen** (3.0-10a): issues `K-<n>` up to K-133 and the design trap list | only by a commit with `Handoff-legacy-edit: <reason>` |
| `issues/<id>.md` | one new issue per file (`K-<task>-<n>`), or an overlay of a legacy row; format: `issues/README.md` | `npm run handoff:new -- issue --task <task>` |
| `generated/` | the full decision and issue tables (legacy rows, overlays applied, plus every entry) and the status table with its computed `NEXT:` line, same columns as the legacy tables; **git-ignored, never committed** (CI fails if a file in it is tracked) | `npm run handoff:index`, and every `scripts/handoff-check.sh` |
| `TESTING.md` | layers, CI jobs, ratchets, fixtures, views, real-backend rules and reserved entities | when the pipeline changes |
| `PREVIEW.md` | preview commands, accounts, seeded data, troubleshooting | when the stack or seed changes |
| `RELEASE.md` | releases, signing, the owner's one-time setup, rotation, compromise, the dry run (3.0-7b) | when release handling changes |
| `sessions/TEMPLATE.md`, `sessions/<date>-<task>.md` | one note per session | end of every session |
| `CLAUDE-MEMORY-POINTER.md` | the exact text a Claude session stores in its memory | when the entry point or rules change |
| `phase3-inventory.md` | the code survey (facts; its corrections section wins) | not edited except corrections |

Plans: `docs/superpowers/plans/phase3/stage-3.0-pipeline.md` (9 tasks, step by step), `stage-3a.md` (11 cards and
the shared-piece contracts), `stage-3b.md` (13 cards and the rules for every screen card), `stage-3c.md` (7),
`stage-3d.md` (11); per-task plans in `tasks/<task-id>.md` (written by each task's session).

**Names.** `D<n>` owner decisions, `P-<n>` planner decisions, `P1`-`P7` the design's principles, `K-<n>` known issues,
"parked item P<n>" the owner's postponed items in `PARKED-ITEMS.md`. **New ids are task-scoped (3.0-10a):**
`<D|P|K>-<task>-<n>`, for example `P-3a-4.1-2` or `K-3.0-10a-1`, where `<task>` is the task id of the status table and
`n` counts within that task's own files (a planning session with no task uses `plan-<slug>`), so two branches never
pick the same id. Old numeric ids stay valid and keep their meaning in code comments and docs (`P-36`, `K-54`); new
files may use a bare number only up to the ceiling D 19, P 199, K 149 (numbers handed out before 3.0-10a).

## Five-minute resume

1. `cd <repo> && git checkout master && git pull --ff-only origin master`
2. Run `npm run handoff:index` and read `generated/PHASE3-STATUS.md`: the `NEXT:` line lists the tasks that are ready,
   in review, in progress and blocked. Ready does not see conditions written only in a row (an owner decision, another
   pull request), nor a pull request that is already open for the task (its `in-review` is on that branch only): read
   the row and its card, and check the open pull requests (the handoff check lists them).
3. Read the newest session note. If its task is not `merged`, resume that task's branch instead of starting a new one.
4. Run `scripts/handoff-check.sh` (exists from task 3.0-1b; before that run `git status` and `npm run test:ci`).
   Expected last line: `handoff-check: READY`. Any `FAIL` line is fixed before work starts. It also checks the decision
   and issue entries and writes `docs/handoff/generated/` (`OK handoff index written to docs/handoff/generated/`).
5. Read the task card and the decisions it lists. If the card needs an owner decision that is still open, ask for it
   first (see "Asking the owner").

## The per-task session procedure

One task = one fresh session = one branch = one pull request.

1. **Fresh session.** Start a new conversation in the directory that holds the `shoonya` folder (`<repo>/../..`;
   Claude's memory for this project is keyed by that directory: `CLAUDE-MEMORY-POINTER.md`). Paste: "Resume Shoonya
   phase 3. Read `docs/handoff/README.md` in the frontend repository (`<repo>`) and do the next task of the NEXT line." Do not continue a long conversation from an
   earlier task: context from it is stale by design; the handoff files carry what matters.
2. **Check the repo.** Run the five-minute resume above.
3. **Branch.** `git checkout -b phase3/<task-id>-<slug> master`, for example `phase3/3a-5-feedback` or
   `phase3/3.0-1-ci-hardening`. Backend tasks use the same name in the backend repo.
4. **Write the task's own plan.** Set `state: planning` in `status/<task-id>.md`. An Opus subagent at high effort writes
   `docs/superpowers/plans/phase3/tasks/<task-id>.md` from the card with the `superpowers:writing-plans` skill,
   against the code as it is now (earlier tasks will have changed it): it re-checks every file, line number and
   request the card names, and says where the code disagrees with the card. Stage 3.0 tasks are already planned step
   by step in `stage-3.0-pipeline.md`: no extra plan is written for them. Commit the plan as the branch's first commit
   (`docs(<task-id>): task plan`), then set `state: in-progress`. If an owner decision the card lists is still
   open, ask it now (one at a time).
5. **Characterize first (P1).** Commit the characterization tests listed on the card. They must pass on the
   unchanged code. Commit message `test(<task-id>): pin <screen> behaviour`.
6. **Implement.** Sonnet subagents at high effort execute the plan task by task (`superpowers:subagent-driven-development`).
   Restyle commits (`style:`) never change a characterization test. A logic bug is a separate `fix:` commit whose
   failing test is committed (or shown failing in the commit body) before the fix.
7. **Run every layer** (see `TESTING.md`): unit, lint, mocked e2e and the real-backend specs locally against the
   preview stack; visual runs in CI only (amd64): after the controller pushes the branch,
   `scripts/visual-update.sh --update '<view ids the card names>'` writes the baselines in CI and downloads them.
8. **Preview.** `scripts/preview.sh up`, walk the card's preview checklist yourself, take the screenshots the PR
   needs.
9. **Independent review.** A Sonnet subagent at high effort reviews the branch against the card, scoped to the change
   (fresh context: give it the card, the diff and the design, not your conclusions). Fix what it finds; at most three review rounds,
   then stop and report what is left.
10. **Pull request.** The controller session pushes and opens the PR with
    `gh pr create --repo sourav-dhar/shoonya-tp-studio --base master`. The PR body lists: the card id, the
    characterization tests, each `fix:` with its test, a line `Visual-views: <ids>` (or `none`; CI fails on any other
    changed baseline), the preview checklist result, and screenshots (the changed baseline PNGs render in the PR's file
    view). Session estimates already include this overhead (about 1.5 hours); if the task's plan exceeds 6 hours,
    split the card before coding and record the split.
11. **Owner go.** Ask the owner (template below). Merge only after "merge" (or a standing instruction for the stage).
12. **End of session** (always, even when the task is not finished): update `status/<task-id>.md` (state, branch, PR;
    never a merged sha), record decisions with `npm run handoff:new -- decision --task <task-id>` (owner decisions:
    `owner`) and new traps with `npm run handoff:new -- issue --task <task-id>`, then fill in the files (never add rows
    to `DECISIONS.md` or `KNOWN-ISSUES.md`: they are frozen, see "Decisions and issues are files"), write
    `docs/handoff/sessions/YYYY-MM-DD-<task-id>.md` from `sessions/TEMPLATE.md`, and hand the controller the memory
    pointer text from `CLAUDE-MEMORY-POINTER.md` if it changed (test counts are not committed: CI compares each pull
    request with what its base measured, `TESTING.md`).

## Model rule

- Planning (a task's own plan, this handoff set): **Opus at high effort** (`model: "opus"`, `effort: "high"`).
- Review (independent reviews before a PR), scoped to the change: **Sonnet at high effort** (`model: "sonnet"`,
  `effort: "high"`). Opus at extra-high effort only when the owner asks, for example the owner's own final review of
  the whole application.
- Execution (commands, builds, edits, tests, seeding, copying files, drafting PR text the owner already approved):
  **Sonnet at high effort** (`model: "sonnet"`, `effort: "high"`).
- Reading PR comments and chat replies goes to a Sonnet-high subagent that returns every new message in full.
- The controller (main session) dispatches and decides; it does not do bulk execution itself.

## Claude memory

A new conversation finds this project through one memory entry. Its exact text is in `CLAUDE-MEMORY-POINTER.md`;
the controller stores it (or checks it is current) at the start of a session and updates both when the entry point
or a rule here changes. The memory holds only the pointer and rules, never task state (that lives in
`status/`) and never private facts.

## Branches and commits

- Branch from `master`, one task per branch, never reuse a merged branch. Stage files explicitly
  (`git add <path> ...`), never `git add -A` or `git add .`.
- Commit subjects: `test(<id>): ...` (characterization), `style(<id>): ...` (restyle), `fix(<id>): ...` (logic fix
  with its test), `ci(<id>): ...`, `docs(<id>): ...`, `chore(<id>): ...`.
- A commit that edits a characterization test carries a body line `Characterization-change: <reason>` (for example
  `Characterization-change: D4 unifies desktop and mobile navigation`).
- A commit that edits a frozen table (`DECISIONS.md`, `KNOWN-ISSUES.md`, `PHASE3-STATUS.md`, `OWNER-SUMMARY.md`) carries `Handoff-legacy-edit: <reason, 10+ characters>`; without
  it the `unit` job fails and names `npm run handoff:new` and `npm run handoff:convert`.
- A commit that touches `.github/`, `scripts/ci/`, `scripts/lint/`, `scripts/handoff-check.sh`, `scripts/tests/`,
  `package.json` or `docs/handoff/coverage-baseline.json` carries `Gate-change: <reason, 10+ characters>` (enforced from
  3.0-9a, harmless before).
- End every commit message with a `Co-Authored-By:` trailer naming the model that made it (execution and review:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; planning:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `DECISIONS.md` P-27).
- Commit each document or logical change on its own; never batch unrelated files.
- Never push to `master`, never force-push a branch with an open review, never open a PR from a subagent: the
  controller does that after review.

## How to run each test layer

| Layer | Command | Arrives with |
|---|---|---|
| Unit and integration (Jest) | `npm run test:ci` | exists |
| Script tests (Node test runner) | `npm run test:scripts` | 3.0-1 |
| Lint against the baseline | `npm run lint:check` | 3.0-1 |
| Mocked e2e (desktop, mobile) | `npm run build:e2e && npm run e2e` | exists; role fixtures 3.0-4 |
| Visual (CI, amd64, authoritative) | CI job `visual`; write baselines with `scripts/visual-update.sh --update '<ids>'`; local debugging only: `--check --platform linux/amd64` | 3.0-6b |
| Axe on every route, 360 px, 20/32 px root | part of `npm run e2e` | 3.0-6 |
| Real backend | `scripts/preview.sh up && scripts/e2e-real.sh` | 3.0-5 |
| Bundle budget | `npm run build:preview && npm run bundle:check` | 3.0-1b |
| Coverage, characterization check | part of the `unit` job (`check-coverage.js`, `check-characterization.js`) | 3.0-1b |
| Release scripts, gate, publish and setup script (throwaway keys, fake `gh`, no network) | `npm run test:release` | 3.0-7a, 3.0-7b |
| Release smoke (no network, enforced CSP, port 4176; after a production build) | `npx playwright test --config e2e-release/playwright.config.js` | 3.0-7a |
| Release workflow structure (`release.yml`) | `npm run test:scripts` (`scripts/ci/release-workflow.test.js`) | 3.0-7b |
| Repo state | `scripts/handoff-check.sh` | 3.0-1b |
| Decision, issue and status files, frozen tables, no tracked generated files | `npm run handoff:check` (CI adds `--against "$BASE_REF"`); the CLI's own tests run in `npm run test:scripts` (`scripts/handoff/*.test.js`) | 3.0-10a |
| Preview script test (and the seed's no-Docker tests) | `npm run test:preview` | 3.0-2a, 3.0-3a |
| Seed against Docker (local; CI job `seed-real`) | `npm run test:seed-real` | 3.0-3a, 3.0-3a2; CI 3.0-5a |

Details, baselines and how to refresh fixtures: `TESTING.md`.

## How to preview

`scripts/preview.sh up` (works since 3.0-2a; the seed since 3.0-3a) starts the backend in Docker from
a separate clone at `../backend-preview`, checked out at the pinned sha in `ops/ci/core-ref` (never the owner's
`backend-repo`; D14 decided: a pinned sha), migrates, seeds two organisations, 15 users (one login per role, passwords generated per
database into the git-ignored `ops/preview/.state/accounts.local.json`) and five workspaces (3.0-3a), thirteen datasets with 1,441
synthetic rows (3.0-3a2, `edge-cases` 3.0-3b2), 14 projects with 319 tasks, annotations, reviews and bookmarks (3.0-3b, 3.0-3b2), 83 notifications
(read and unread, lists of 0, 1 and 50) and three scheduled report mails (3.0-3b2), starts the frontend at `http://localhost:3010` and prints the URLs and the logins
(`up --no-seed` creates only the old bootstrap login, a role-5 superuser with no organisation). From 3.0-2b `scripts/preview.sh up --pr <number>` serves a pull request's CI bundle instead of the dev
server. `--reset` rebuilds the data, `down` stops everything. Full guide and what each seeded account shows:
`PREVIEW.md`.

## Asking the owner for a go

Keep it short and concrete. Template:

> **<task id> <title> is ready for your go.** PR: <link>. CI: all green (<n> checks). What changed: <one line>.
> Visual baselines changed: <ids>. Logic fixes: <list or "none">. Preview: `scripts/preview.sh up --pr <n>`, then
> log in as <account> and <what to click>; you should see <what>. Reply "merge" to merge, or tell me what to change.

Open decisions (D-numbers) are asked one at a time, with the default and its consequence, at the task that needs
them (see the owner-decision table of `generated/PHASE3-STATUS.md`).

## Decisions and issues are files (3.0-10a)

`DECISIONS.md` and `KNOWN-ISSUES.md` are frozen history: two branches that append a row at the same place always
conflicted (24 of 34 merges in the history did). A new decision or issue is its own file, with a task-scoped id that no
other branch can pick:

```bash
npm run handoff:new -- decision --task <task-id>    # also: design, owner, issue, overlay --id <legacy id>
npm run handoff:check                               # entries valid, nothing generated tracked
npm run handoff:index                               # the full tables -> docs/handoff/generated/ (git-ignored)
grep '^| P-' docs/handoff/generated/DECISIONS.md    # as before, on the generated table
```

A change to an old row (a `K` resolved, a `D` answered, a `P` superseded) is an overlay file with the old id. A branch
that still edits the tables fails CI with the command to run: `npm run handoff:convert -- --ref <branch>` moves its
rows into files (run it from a new branch cut from `origin/master`, steps in `decisions/README.md`). Formats and rules: `decisions/README.md`, `issues/README.md`. Frozen tables change only in a commit
with `Handoff-legacy-edit: <reason>`.

## Updating status

Each task edits only `status/<its task>.md` (state, branch, PR) in its own branch; the format is in `status/README.md`.
States: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`. Set `branch` and `pr` as soon
as the pull request is open (one small commit): the merged state and sha are then derived from the merge commit on
`master`, so no branch edits another task's file, nobody moves a `NEXT:` line and status-only PRs stay unnecessary. A
backend task sets `repo: backend`, `state: merged` and `merged:` itself. `depends` decides when a task is ready. A new
task (a split card) is a new file. Status edits go in the task's own branch (last commit before the PR); do not open
status-only PRs (each runs the full pipeline, about 20 minutes).

## Closing a stage (3a, 3b, 3c, 3d)

After the last card of a stage merges (definition of done, item 9):

1. Every row of the stage shows `merged` in `generated/PHASE3-STATUS.md`.
2. `e2e/a11y-baseline.json` and `e2e/layout-baseline.json` hold no entry for the stage's views (goal 3: axe clean on
   every in-scope route, 360 px and large text).
3. The literal scan of `stage-3b.md` ("Literals gone") over all of the stage's files prints only exceptions named in
   their PRs (goal 1).
4. Release (D13 default: once per stage): with the owner's go, the controller dispatches
   `gh workflow run release.yml --repo sourav-dhar/shoonya-tp-studio --ref master -f dry_run=false` (it refuses unless
   every required check is green on that commit), then checks within about five minutes that the server deployed the
   tag (the puller's `status`, following the private file and the 3.0-8 runbook); public docs name only the tag.
5. Live smoke check: the owner logs in on the live app and opens one screen per card of the stage from a short list the
   controller gives (agents do not hold live passwords). Anything wrong: roll back with the puller and open a
   `KNOWN-ISSUES.md` row.
6. Open the ratchet-tighten pull request `phase3/ratchet-tighten-<date>`: `npm run coverage:update` and
   `npm run lint:baseline` (`TESTING.md`, "Floors are raised in ratchet-tighten pull requests").
7. Set `state: released` and `released:` in the stage's status files (the one time a branch edits other tasks' files),
   write `sessions/<date>-<stage>-close.md`.

## Public and private: what never goes into this repository

Both fork repositories are **public**. No file in them, no commit message, PR body or issue may contain:

- the server's address or hostnames, SSH user names, SSH key paths, firewall ids, cloud project or bucket ids;
- any email address of a real person or mailbox (the seed uses placeholders on the reserved `.invalid` domain);
- secrets of any kind (passwords, tokens, signing keys, app passwords).

Those facts live only in `<repo>/../PRIVATE-HANDOFF.md`, outside git. Read it to know what is
private; docs here point to it by path and never copy from it. Commands that need a private value read it from a file
or prompt for it; the owner types secrets in their own terminal, never in chat. Before every commit, search the
staged diff (`git diff --cached`) for IP addresses, host names, `@` addresses, key paths and cloud ids; the only
addresses allowed are the commit trailer's and the seed's `.invalid` ones.

## Parked items

The owner has postponed some questions on purpose (transliteration suggestions, native-speaker checks, uptime
monitor, custom domain, upgrades, phases 4-5 and others). They are listed with defaults and "revisit when" in
`<repo>/../PARKED-ITEMS.md` (outside git). Parked item P6 is the D-list here (now D1-D19, all pending with defaults): ask each
only at its task. Do not re-ask a parked item early; if a task is blocked by one, mark the row `blocked` and say why.

## Traps for agents (read once)

- A bare `gh` command in this checkout resolves to AI4Bharat's upstream repository. Always pass
  `--repo sourav-dhar/shoonya-tp-studio` (frontend) or `--repo sourav-dhar/shoonya-tp-core` (backend), and
  `--base master` for PRs.
- In the backend repo a directory `deploy/linode` and a branch `deploy/linode` share a name: use
  `refs/heads/<branch>` in git commands that could be ambiguous.
- Ports: the preview uses 8010 (API), 3010 (web), 8025 (mail). An older manual local stack uses 8001 and 3100; never
  stop or reset it.
- `docker-compose-local.yml` in the backend uses fixed container names and a bind-mounted database directory with the
  owner's local test data: the preview never uses it (see `DECISIONS.md` P-1).
- The preview's backend is the clone `../backend-preview` at `ops/ci/core-ref`; never build from or change the owner's
  `backend-repo` checkout for a preview. Bumping the pin is its own PR that re-records fixtures.
- Previews and tests invite only `@preview.shoonya.invalid` addresses; anything else makes the next seed refuse
  (`scripts/preview.sh up --reset` recovers).
- Never commit `docs/handoff/generated/` (it is git-ignored; `git add -f` makes the `unit` job fail).
- Pending owner decisions (all D-numbers) are applied with their defaults until answered: check the owner-decision
  table of `generated/PHASE3-STATUS.md` before a task that names one.
