# Handoff files and ratchets without merge conflicts: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (Sonnet, high effort, one
> subagent per task, a Sonnet-high reviewer between tasks) or superpowers:executing-plans. Steps use checkbox (`- [ ]`)
> syntax for tracking. Frontend repository only (`sourav-dhar/shoonya-tp-studio`); every `gh` call passes `--repo`.

**Goal:** A normal pull request adds its own, uniquely named handoff files and never edits a line that another pull
request also edits, and no ratchet needs a committed number that every test-adding pull request rewrites, while every
CI gate stays at least as strict as today.

**Architecture:** Three changes, one pull request each, in this order. (1) **3.0-10a:** new decisions and issues are
one Markdown file each with a small frontmatter (`docs/handoff/decisions/<id>.md`, `docs/handoff/issues/<id>.md`).
New IDs are scoped by task (`P-3a-4.1-2`), so two branches never pick the same number. `DECISIONS.md` and
`KNOWN-ISSUES.md` stay as they are, frozen as history. A legacy row changes only through an *overlay* file with the
same ID. A script renders the full tables into an ignored folder: generated at read time, never committed. (2)
**3.0-10b:** each task's status row becomes `docs/handoff/status/<task>.md`. The merged state is derived from
`master`'s merge commits, and the `NEXT:` line is computed. (3) **3.0-10c:** the test-count ratchet compares with the
counts that the base commit's own `master` run measured. Those counts are kept in the Actions cache, the same way
coverage and bundle sizes already work (P-36), so `test-baseline.json` and `npm run counts:update` go away. The lint
baseline loses its single `totals` block, and floors are raised only in a dedicated ratchet-tighten PR.

**Tech Stack:** Node 22 built-ins only (`node:test`, `node:fs`, `node:child_process`), bash 3.2 (handoff check),
GitHub Actions (`actions/cache/restore@v4`, `actions/cache/save@v4`, REST `GET /repos/{o}/{r}/actions/caches`).

**Spec:** the controller's request of 2026-12-19 (the problem statement, the six requirements). The evidence and
decisions below come from `scripts/handoff-check.sh`, `scripts/ci/*`, `scripts/lint/*`, `.github/workflows/ci.yml`,
`docs/handoff/README.md`, `docs/handoff/TESTING.md` and `tasks/3.0-9.md`, all as of `539190d4`. **This plan wins where
they disagree.**

## Evidence (measured on `539190d4`)

**Which files really conflict.** All 34 "Merge origin/master into ..." commits in the history were replayed with
`git merge-tree --write-tree --name-only <parent1> <parent2>`. 24 of the 34 had a textual conflict:

| File | Merges where it conflicted |
|---|---|
| `docs/handoff/PHASE3-STATUS.md` | 15 |
| `docs/handoff/KNOWN-ISSUES.md` | 13 |
| `docs/handoff/DECISIONS.md` | 12 |
| `docs/handoff/test-baseline.json` | 4 (plus about 10 "test counts after merging master" commits, see below) |
| `docs/handoff/TESTING.md` | 2 |
| `scripts/lint/eslint-baseline.json`, `scripts/tests/seed-real.test.sh` | 1 each |

How many of those 24 conflicted merges would still conflict after each change:

| Change | Still conflicted |
|---|---|
| none (today) | 24 |
| counts and lint only (3.0-10c) | 22 |
| decisions, issues and counts (3.0-10a + 3.0-10c) | 16 |
| decisions, issues and status (3.0-10a + 3.0-10b) | 6 |
| **all three (recommended)** | **2** (both `TESTING.md`), **92 % removed** |

**Why counts cost more than their conflict count shows.** `check-test-counts.js --exact` requires the committed file to
equal what CI measures, and CI measures the *merge ref* (the PR plus today's `master`). So any PR whose base gained
tests fails `unit` or `e2e-mocked` until the executor merges `master`, runs `npm run counts:update` (Jest, then
Playwright `--list`, plus a full Playwright run for the skipped counts) and pushes again. The history has 21 commits
about counts, for example `3b75b77d chore(3a-3.2): test counts after merging 3a-3.1` and
`e509735f ... regenerated after merging master`.

**What git does with edits close together** (`git merge-file`, git 2.56; GitHub merges server side with the same
algorithm and without custom merge drivers):

| Ours / theirs | Result |
|---|---|
| change two adjacent lines | conflict |
| change two lines with one unchanged line between them | clean |
| two inserts at the same point (two appended table rows, two new JSON keys at the end) | conflict |
| the same change on both sides | clean |

So "append a row to a shared table" conflicts *by construction* whenever two branches append, and a sorted one-line-
per-file counts file conflicts whenever two PRs touch neighbouring entries. Only **new, distinct files** are
structurally conflict-free.

## Decisions (each with the options weighed)

### D-a. Decisions and issues: one file per entry, index generated at read time

- **Per-entry files plus a committed generated index:** rejected. Every PR that adds an entry would regenerate the
  index, and two regenerated indexes append at the same point, so the conflict comes back. A CI "index is current"
  check makes it worse: after any merge, every open PR's index is stale.
- **Per-entry files, index generated at read time (chosen):** `npm run handoff:index` writes
  `docs/handoff/generated/{DECISIONS,KNOWN-ISSUES,PHASE3-STATUS}.md`, which is git-ignored and in the same table format
  as today. `grep '^| P-' docs/handoff/generated/DECISIONS.md` keeps working. `scripts/handoff-check.sh` runs the
  generator, so it is current after the five-minute resume. CI fails if anything under `docs/handoff/generated/` is
  tracked.
- **Existing entries (about 117 P, 19 D, 116 K, design rows, trap list):** kept in `DECISIONS.md` and
  `KNOWN-ISSUES.md`, frozen. Each table gets one header line pointing at the new folders. A later change to a legacy
  row (a K row resolved, a D answered, a P superseded) is an **overlay file** with the legacy ID
  (`issues/K-4.md`, `overlay: true`). Its fields replace the row's cells in the generated table. Rejected: migrating
  all ~250 rows into files. That would rewrite history (the request says not to), produce a ~250-file diff whose
  round trip must be proven, and break `git blame` on the rows that code comments cite.
- **The freeze is enforced:** `--check --against <base>` fails a PR that changes `DECISIONS.md`, `KNOWN-ISSUES.md` or
  (from 3.0-10b) `PHASE3-STATUS.md` unless one of its commits carries `Handoff-legacy-edit: <reason>`. The failure
  message names `npm run handoff:new` and `npm run handoff:convert`.

### D-b. IDs without collisions

| Option | Collision-free? | Verdict |
|---|---|---|
| Numbers picked by the executor (today) | no: two branches pick P-144; the two new files `decisions/P-144.md` give an add/add conflict, and the citations need renumbering | rejected |
| Ranges allocated by hand in chat (today's workaround) | only if the chat is right; two reservation files never conflict textually, so a clash would be silent | rejected |
| Number allocated at merge time by a bot | `master` is protected, the workflow token is read-only and cannot push or open PRs | not possible |
| Hash IDs | yes, but unreadable in prose and code comments | rejected |
| **Task-scoped: `<D\|P\|K>-<task>-<n>`** (`P-3a-4.1-1`, `K-3.0-10a-2`, `D-3b-6-1`) | yes: one task is one branch (README rule), and `n` is the next number within that task's own files | **chosen** |

- The task is the ID in the status table (`3a-3.2`, `3.0-4b1`). A planning session with no task uses `plan-<slug>`.
  The regex is `^(D|P|K)-([0-9a-z][0-9a-z.]*(?:-[0-9a-z.]+)*)-([1-9][0-9]*)$`. The last segment is always `n`, and
  the file's `task:` field must equal the middle part.
- **Numeric IDs stay valid** for legacy rows, and for files whose number is at most the ceiling `{ D: 19, P: 199,
  K: 149 }`. Those numbers were handed out under the old rules, including in-flight PRs and ranges allocated in chat.
  A numeric ID above the ceiling fails `--check`. Code comments and docs keep citing `P-36`, `K-54` and so on
  unchanged.

### D-c. Status: one file per task, merged state derived, `NEXT:` computed

- A status row is current state, not history, so all ~60 rows move into files **once** (3.0-10b Task 5, converted by
  script and checked by rendering the same table). `PHASE3-STATUS.md` becomes a frozen stub that points at the
  generated table.
- **Merged is derived:** the generator reads `git log --merges --format=%H%x09%s` of `origin/master` (or of `HEAD` when
  there is no remote) and matches `^Merge pull request #<n> from `. A status file with `pr: <n>` shows `merged` with
  that commit's short sha. No PR ever edits another task's status file. Today's README rule "the next task's branch
  records the previous task's merged sha" goes away. Backend-repo tasks (`repo: backend`) cannot be derived and set
  `state: merged` and `merged: <sha>` by hand.
- **`NEXT:` is computed and stays one line** (`scripts/handoff-check.sh` prints it), for example:
  `NEXT: ready: 3a-2b.2, 3a-5.2 | in review: 3.0-7b (#41), 3a-2b.1 (#43) | in progress: - | blocked: -`. A task is
  ready when its state is `todo` and every ID in `depends:` is merged. Prose conditions ("D15 before merge", "backend
  PR #3") stay in `depends_note` and the notes. Dropping `NEXT:` was rejected, because the handoff check, the memory
  pointer and the README all start from it.

### D-d. Test counts: the base commit's measured counts, not a committed file

| Option | Conflicts | Ratchet integrity | Verdict |
|---|---|---|---|
| Single committed file with `--exact` (today) | every test PR, and a forced re-merge whenever the base gained tests | base read from `HEAD^1`, so a PR cannot lower it | the problem |
| Per-file counts committed (one entry per test file and project; the checker sums) | neighbouring or same-gap entries conflict (adjacent-line rule above); a test file shared by two PRs conflicts; every test PR still regenerates counts, including a full Playwright run for the skipped counts | same as today if read from `HEAD^1` | rejected: fewer conflicts but not none, and the ritual stays |
| Per-suite files | same problems, coarser | same | rejected |
| `.gitattributes` merge driver (`union`, custom) | GitHub's server-side merge does not run custom drivers; `union` on JSON makes invalid or duplicate keys | none | rejected |
| Committed floor raised only by a tighten PR, no `--exact` | none | **weaker**: between raises a PR could delete up to (measured − floor) tests without a trailer | rejected |
| **Base commit's measured counts from its `master` run (Actions cache), nothing committed** | none | base data comes from a `master` push run, or (fallback) from the base commit's committed file via `git show HEAD^1:...`; a PR's commits can change neither | **chosen** |

- The pattern already exists for coverage (`coverage-summary-<sha>`, P-36) and bundle sizes (`bundle-sizes-<sha>`). The
  `master` push run saves `test-counts-jest-<sha>` (job `unit`, when Jest succeeded) and `test-counts-pw-<sha>` (job
  `e2e-mocked`, when Playwright succeeded). A PR run restores the entry for `HEAD^1` **right before** the check, at the
  end of the job, which is the latest possible moment.
- **Miss:** the PR job waits for the entry, polling the caches API every 30 s for up to 15 min (the base's `master`
  run is usually still running). Then it **fails closed**: `no test counts measured on <sha> yet (its master CI is
  still running or failed): re-run this job when master's CI for <sha> is green`. The only fallback is the base
  commit's committed `docs/handoff/test-baseline.json` when that file still exists on the base. That covers the switch
  PR and PRs based on commits before it, and it is exactly today's base value.
- **Trailers stay as they are:** `Test-count-decrease:` and `Test-skip:` in `<base>..HEAD` without merges.
  `--projects` and dropped projects work as today.
- What is lost: the counts no longer show in the PR diff. They show in the job summary table, which gains a `base`
  column (the measured counts of `HEAD^1`) next to `measured`. Locally `scripts/handoff-check.sh` prints the measured
  counts. It cannot know the base's counts, which live in CI.
- **Trust:** a PR run can write a cache entry only in its own PR scope, and only if it changes the workflow. That is a
  gate change (K-54, `Gate-change:` from 3.0-9a), the same trust coverage already relies on.

### D-e. Lint baseline and coverage floor

- `scripts/lint/eslint-baseline.json` is already per file and per rule, multi-line, keys sorted. Its one shared block is
  `totals` (four numbers that every `lint:baseline` run rewrites), which is where the one recorded conflict came from.
  Dropping `totals` from the written file (it is recomputed for the summary) leaves only per-file entries. Two PRs
  conflict only when they lock in improvements in the same or a neighbouring file. Improvements are never forced
  (`check-lint-baseline.js` only prints "run npm run lint:baseline to lock them in"), so this is not weaker.
- `docs/handoff/coverage-baseline.json`: the floor is only ever raised voluntarily by `npm run coverage:update` (a rise
  of 0.2 or more is a notice, never forced). **Rule:** feature PRs do not run `coverage:update`. The floor (and the lint
  lock-ins of files no feature PR is touching) is raised in a ratchet-tighten PR
  `phase3/ratchet-tighten-<YYYY-MM-DD>` at each stage close (README "Closing a stage" gains a step) or when the
  `unit` summary's notice asks for it. A `Coverage-drop:` PR still commits its lower floor, as today. From 3.0-9a
  the file is a gate path, so a raise needs `Gate-change:` anyway. Not weaker: nothing forced a raise before.
- `e2e/a11y-baseline.json` and `e2e/layout-baseline.json` (canonical, per key, multi-line) and the visual PNGs (one
  file per view) are already line-disjoint or per file: no change.

### D-f. Backend repository

Nothing needed. It has no decision, issue, status or counts tables. Its tasks' status lives in the frontend
(`status/3.0-8a.md` with `repo: backend`), and backend plans already live in the frontend repository.

## Global Constraints

- Public repository: no server address, host name, real e-mail, key path, home-directory path or secret in any file,
  commit or PR. Scripts and docs use repo-relative paths only.
- No gate gets weaker: totals only fall with `Test-count-decrease:`; skips only rise with `Test-skip:`; lint per file
  and rule only shrinks; coverage floor; characterization; handoff check; ratchet growth; gate-change (K-54) intact.
- Node built-ins only in `scripts/handoff/*` and the changed `scripts/ci/*` (CI may run the base commit's copy).
- Frontmatter: `---` fences, one `key: value` per line, values on one line, lists written as `[a, b]`; no YAML library.
- New IDs: `<D|P|K>-<task>-<n>`. The numeric ceiling is `{ D: 19, P: 199, K: 149 }` (owner decision O-3).
- Generated output: `docs/handoff/generated/` (git-ignored), same column order and headers as today's tables.
- Every commit that touches `.github/`, `scripts/ci/`, `scripts/lint/`, `scripts/handoff-check.sh`,
  `scripts/tests/`, `package.json` or `docs/handoff/coverage-baseline.json` carries
  `Gate-change: <reason, 10+ chars>`. This is harmless before 3.0-9a lands and required after.
- Commit trailers: execution `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; stage files by name.

## Review Focus

1. **A table cell holding `|` or a newline** (a decision that quotes `A !== r || B !== r`, a multi-line `## Why`): the
   generated row must stay one row, with `|` escaped as `\|` the way the legacy rows do it, and paragraphs joined with
   a space. Test `render escapes pipes and joins lines` (Task 1).
2. **An overlay for an ID that is not in the legacy table** (a typo such as `K-400`, or overlaying a new-style ID):
   `--check` must fail, not render a ghost row. Test `overlay of an unknown legacy id fails` (Task 1).
3. **A PR run whose base sha has no cache entry because `master`'s run failed**: the job must fail closed after the
   wait with the re-run message. It must never pass on "no base". Test `require-base without any base fails` (Task 6)
   and `times out with exit 1` (Task 7).
4. **A status file whose PR number is merged on master while the file still says `in-review`**: the generated table and
   `NEXT:` show it merged with the merge commit's short sha; `depends` on it count as met. Test
   `a merged PR overrides the file's state` (Task 4).
5. **Somebody commits `docs/handoff/generated/`** (`git add -f`, or an old habit of committing the tables): `--check`
   fails naming the tracked file. Test `tracked generated files fail` (Task 2).

---

## File structure

| Path | Responsibility | Task |
|---|---|---|
| `scripts/handoff/entries.js` | pure: frontmatter, ID rules, legacy-table parsing, overlays, decision and issue rendering | 1 |
| `scripts/handoff/entries.test.js` | its tests (`npm run test:scripts` picks it up) | 1 |
| `scripts/handoff/status.js` | pure: status files, merged-PR derivation, `NEXT:`, status rendering, legacy status conversion | 4 |
| `scripts/handoff/status.test.js` | its tests | 4 |
| `scripts/handoff/index.js` | CLI: `--out`, `--check [--against]`, `--next`, `new`, `convert` | 2, 5 |
| `scripts/handoff/index.test.js` | CLI tests against a temp git repo (`CI_REPO_ROOT`) | 2, 5 |
| `docs/handoff/decisions/README.md`, `docs/handoff/issues/README.md`, `docs/handoff/status/README.md` | the format, one worked example, the header text the generator prints | 3, 5 |
| `docs/handoff/decisions/*.md`, `issues/*.md`, `status/*.md` | one entry each | 3, 5 and every later PR |
| `scripts/ci/check-test-counts.js`, `scripts/ci/check-test-counts.test.js` | base-measured counts | 6 |
| `scripts/ci/wait-base-cache.js`, `scripts/ci/wait-base-cache.test.js` | wait for a cache key | 7 |
| `.github/workflows/ci.yml` | handoff check step (3), counts wiring (8) | 3, 8 |
| `scripts/handoff-check.sh`, `scripts/tests/handoff-check.test.sh` | index and `NEXT:` from the generator (3, 5), counts printed (8) | 3, 5, 8 |
| `scripts/lint/compare.js`, `scripts/lint/compare.test.js`, `scripts/lint/check-lint-baseline.js` | no `totals` in the written baseline | 9 |

---

## Part 1: 3.0-10a decisions and issues as files (branch `phase3/3.0-10a-handoff-entries`)

### Task 1: entries library (about 60 min)

**Files:** Create `scripts/handoff/entries.js` and `scripts/handoff/entries.test.js`.

**Interfaces (Produces):**
- `parseFrontmatter(text: string, file: string) -> { meta: Record<string,string|string[]>, sections: Record<string,string> }`.
  `sections` maps each `## Heading` to its trimmed text. Throws `Error("<file>: ...")` on a missing fence, a line
  without `: `, or a duplicate key.
- `parseId(id: string, ceiling = { D: 19, P: 199, K: 149 }) -> { prefix: "D"|"P"|"K", scope: string|null, n: number }`.
  `scope` is null for a numeric ID. Throws on a numeric ID above the ceiling or on an unknown shape. Legacy forms are
  `D<n>` (no hyphen), `P-<n>` and `K-<n>`.
- `parseLegacyRows(markdown: string, prefix: "D"|"P"|"K") -> Array<{ id: string, cells: string[], line: number }>`.
  Rows are those starting `| <id> |`; cells are split on unescaped `|`.
- `escapeCell(text: string) -> string` (escape `|`, join lines with a space, trim).
- `loadEntries(dir: string) -> Array<{ file, meta, sections }>` (sorted by file name).
- `validate({ legacy: { D, P, K }, decisions, issues, ceiling }) -> string[]` (findings; empty means valid).
- `renderDecisions({ legacyMarkdown: string, decisions }) -> string`; `renderIssues({ legacyMarkdown: string, issues }) -> string`.
- `nextId(prefix, scope, existingIds: string[]) -> string` (`P-<scope>-<max n + 1>`, starting at 1).

**Entry formats** (fields in this order; the body sections are the table's long columns):

```markdown
---
id: P-3a-4.1-1
kind: planner            # planner | owner | design
date: 2026-12-20
task: 3a-4.1
superseded_by:           # optional, an id
---
## Decision
## Why
## Consequences
```

An owner decision (`kind: owner`) has the frontmatter fields `asked_at` and `status` and the sections `## Question`
and `## Default`. An issue has the frontmatter fields `id`, `date`, `task`, `where`, `handled_by` and `status`
(`open` | `pinned` | `resolved in <card> (<PR>)`) and the section `## Issue`. An overlay has the frontmatter fields
`id` (a legacy ID), `overlay: true`, `date` and `task`, plus any of `status`, `handled_by`, `where`, `asked_at` and
`superseded_by`. It may add a `## Note`, which is appended to the row's last cell as ` (note: ...)`.

Rendering. The generated `DECISIONS.md` is the legacy file with three changes. Overlays are applied to their rows (a
`superseded_by` prefixes the decision cell with `**superseded by <id>.** `). New `kind: owner` rows are appended to
the owner table, new `kind: planner` rows to the planner table, and new `kind: design` rows to the design table
(that table has no ID column, so the ID goes in front of the date). Everything is sorted by `date`, then ID. The
columns are exactly the legacy headers. `KNOWN-ISSUES.md` works the same way: new issues are appended to the
`## Issues` table, and the trap list stays as it is.

- [ ] **Step 1: Write the failing tests** (`node:test`, inline fixtures, no git):
  - `parseFrontmatter reads fields and sections`: `meta.id === "P-3a-4.1-1"`; `sections.Why` equals the trimmed text.
  - `parseFrontmatter rejects a duplicate key` → throws a message containing the file name and `duplicate`.
  - `parseId accepts task-scoped ids`: `parseId("P-3.0-4b1-12")` deep-equals `{ prefix: "P", scope: "3.0-4b1", n: 12 }`;
    `parseId("K-plan-handoff-1").scope === "plan-handoff"`; `parseId("D-3b-6-1").prefix === "D"`.
  - `parseId accepts legacy numbers up to the ceiling`: `P-143`, `P-199`, `K-149`, `D19`; throws on `P-200`, `K-150`,
    `D20`, `P-3a` (no `n`), `X-1`.
  - `parseLegacyRows finds every row`: on a two-row fixture with an escaped `\|` inside a cell, it returns 2 rows and
    the cell keeps the escaped pipe.
  - `render escapes pipes and joins lines` (Review Focus 1): a `## Decision` of `"a | b\nc"` renders as the cell
    `a \| b c`, and the table row count goes up by exactly 1.
  - `overlay replaces the cells it names`: overlaying `K-4` with `status: resolved in 3d-5 (#57)` changes only the
    status cell of `K-4`; every other line of the legacy file is byte-identical.
  - `overlay of an unknown legacy id fails` (Review Focus 2): `validate` returns a finding containing `K-400` and
    `not in KNOWN-ISSUES.md`; an overlay with a task-scoped ID also fails.
  - `duplicate ids fail`: two files with `id: P-3a-4.1-1`, or a new file whose numeric ID is already a legacy row,
    give one finding each.
  - `file name must equal id`: `decisions/P-3a-4.1-2.md` holding `id: P-3a-4.1-1` → finding.
  - `task must match the id's scope`: `id: P-3a-4.1-1` with `task: 3a-4.2` → finding.
  - `nextId counts within the task only`: `nextId("P", "3a-4.1", ["P-3a-4.1-1", "P-3a-4.1-3", "P-3a-4.2-9", "P-143"])
    === "P-3a-4.1-4"`; with no match it is `P-3a-4.1-1`.
  - `new rows sort by date then id`: two planner files with dates `2026-12-21` and `2026-12-20` render in date order
    after the last legacy row.
- [ ] **Step 2:** `npm run test:scripts` → the new tests fail (`Cannot find module './entries'`).
- [ ] **Step 3: Implement** `scripts/handoff/entries.js` with the interfaces above (CommonJS, built-ins only).
- [ ] **Step 4:** `npm run test:scripts` → all pass.
- [ ] **Step 5: Commit** `git add scripts/handoff/entries.js scripts/handoff/entries.test.js` and
  `git commit -m "feat(3.0-10a): handoff entries: one file per decision or issue, legacy tables plus overlays"`.

### Task 2: the `handoff` CLI (about 55 min)

**Files:** Create `scripts/handoff/index.js` and `scripts/handoff/index.test.js`. Modify `package.json` (scripts) and
`.gitignore` (`docs/handoff/generated/`).

**Interfaces:**
- Consumes everything from Task 1, plus `lib.git`, `lib.changedFiles`, `lib.commitBodies` and `lib.trailerValues`
  from `scripts/ci/lib.js` (`CI_REPO_ROOT` makes tests use a temp repo).
- Produces this CLI:
  - `node scripts/handoff/index.js --out <dir>` writes `<dir>/DECISIONS.md` and `<dir>/KNOWN-ISSUES.md` (and
    `PHASE3-STATUS.md` from Task 5) and prints `handoff index: <n> decisions, <m> issues -> <dir>`. Exit 0, or 1 with
    findings.
  - `--check [--against <ref>]` prints the findings, then `handoff check: OK` (exit 0) or `handoff check: FAIL (<n>)`
    (exit 1). It validates as in Task 1 and fails when `git ls-files docs/handoff/generated` is non-empty. With
    `--against`, a change in `<ref>...HEAD` to a file of `FROZEN = ["docs/handoff/DECISIONS.md",
    "docs/handoff/KNOWN-ISSUES.md"]` fails unless `Handoff-legacy-edit:` is among the trailers of `<ref>..HEAD`. The
    message is `<file> is frozen: add docs/handoff/decisions|issues/<id>.md (npm run handoff:new) or an overlay; to
    move rows from an older branch run npm run handoff:convert -- --ref <branch>`.
  - `--next` (Task 5 fills it in): until status files exist, prints the first `^NEXT:` line of
    `docs/handoff/PHASE3-STATUS.md` (exit 1 if there is none).
  - `new <decision|owner|design|issue|overlay> --task <task> [--id <legacy id>]` creates the file from the template with
    `nextId` (or the legacy ID for `overlay`), prints its path, and refuses to overwrite.
  - `convert --ref <ref>` takes the rows of `<ref>`'s `DECISIONS.md` and `KNOWN-ISSUES.md`. A row whose ID is not in
    the working tree's legacy tables becomes an entry file with that ID (numeric is allowed up to the ceiling). A row
    whose ID exists but whose cells differ becomes an overlay with the differing fields. It prints the files written.
    This is the one-step move for an in-flight branch.
- `package.json` scripts: `"handoff:index": "node scripts/handoff/index.js --out docs/handoff/generated"`,
  `"handoff:check": "node scripts/handoff/index.js --check"`, `"handoff:new": "node scripts/handoff/index.js new"`,
  `"handoff:convert": "node scripts/handoff/index.js convert"`.

- [ ] **Step 1: Write the failing tests** (temp repo: legacy files with 2 P rows and 2 K rows on a `base` branch, then
  commits on top):
  - `--out writes both tables`: after adding `decisions/P-t1-1.md`, `generated/DECISIONS.md` has 3 lines matching
    `^\| P-`, and the legacy file is unchanged.
  - `editing a frozen table without the trailer fails`: a commit that appends a row to `DECISIONS.md`, checked with
    `--check --against base`, exits 1 and its output contains `DECISIONS.md is frozen`.
  - `the Handoff-legacy-edit trailer allows it`: the same commit with the body line
    `Handoff-legacy-edit: header pointer` → exit 0; a trailer with only blanks still fails.
  - `tracked generated files fail` (Review Focus 5): after `git add -f docs/handoff/generated/DECISIONS.md`, `--check`
    exits 1 and names the file.
  - `new picks the next number of the task`: with `P-t1-1.md` present, `new decision --task t1` creates
    `decisions/P-t1-2.md`; run again, it creates `-3`; it never overwrites.
  - `convert moves a branch's new and changed rows`: on a branch whose `DECISIONS.md` adds `P-150` and whose
    `KNOWN-ISSUES.md` changes the status cell of `K-2`, `convert --ref branch` run on `base` writes
    `decisions/P-150.md` and `issues/K-2.md` (`overlay: true`, `status:` the branch's cell). After that, `--check`
    passes, and `--out` renders the same rows as the branch's own tables.
  - `--next falls back to the legacy line`: prints `NEXT: do task x` from a `PHASE3-STATUS.md` fixture.
- [ ] **Step 2:** `npm run test:scripts` → the new tests fail.
- [ ] **Step 3: Implement** `scripts/handoff/index.js`. Add the four `package.json` scripts and the `.gitignore` line.
- [ ] **Step 4:** `npm run test:scripts` → all pass. Then `npm run handoff:index`: the generated `DECISIONS.md` and
  `KNOWN-ISSUES.md` equal the committed ones byte for byte (no entries yet). Check with
  `cmp docs/handoff/DECISIONS.md docs/handoff/generated/DECISIONS.md`. **This round trip is the proof that the parser
  loses nothing.**
- [ ] **Step 5: Commit** `git add scripts/handoff/index.js scripts/handoff/index.test.js package.json .gitignore`
  with the subject `feat(3.0-10a): handoff CLI: index, check, new, convert` and the body line
  `Gate-change: package.json gains the handoff scripts (3.0-10a)`.

### Task 3: wire it in, freeze the tables, record this plan's entries, docs (about 50 min)

**Files:** Modify `.github/workflows/ci.yml`, `scripts/handoff-check.sh`, `scripts/tests/handoff-check.test.sh`,
`docs/handoff/DECISIONS.md` (one pointer line under each table heading), `docs/handoff/KNOWN-ISSUES.md` (same),
`docs/handoff/README.md`, `docs/handoff/sessions/TEMPLATE.md`, `docs/handoff/CLAUDE-MEMORY-POINTER.md` and
`docs/handoff/TESTING.md` (the `unit` row). Create `docs/handoff/decisions/README.md`, `docs/handoff/issues/README.md`,
and the entries in "Entries this work records" below.

- [ ] **Step 1: Update the handoff-check test first** (`scripts/tests/handoff-check.test.sh`). The fixture also copies
  `scripts/handoff/*.js` and `scripts/ci/lib.js`. `TOTAL` goes from 9 to 11, with two new cases:
  `the handoff index is written` (expects the line `OK handoff index written to docs/handoff/generated/`) and
  `an invalid entry fails` (writes `docs/handoff/decisions/P-x-1.md` with `id: P-x-2` and expects `^FAIL handoff
  entries: ` and exit 1). Run `npm run test:handoff` → the 2 new cases fail.
- [ ] **Step 2: `scripts/handoff-check.sh`:** after step 9, a new step runs `node scripts/handoff/index.js --check` and
  then `--out docs/handoff/generated`. It prints `OK handoff index written to docs/handoff/generated/` or
  `FAIL handoff entries: <first finding> (+<n> more)`. Step 10 takes its `NEXT:` line from
  `node scripts/handoff/index.js --next`. Run `npm run test:handoff` → 11/11.
- [ ] **Step 3: `ci.yml`, job `unit`,** after "Script tests":
  ```yaml
      - name: Handoff entries are valid, nothing generated is committed, the legacy tables are unchanged
        run: node scripts/handoff/index.js --check --against "$BASE_REF"
  ```
- [ ] **Step 4: Freeze.** Under `## Owner decisions`, `## Planner decisions` (DECISIONS.md) and `## Issues`
  (KNOWN-ISSUES.md), add the line: `Frozen on <date> (3.0-10a): new entries and changes to rows below are files in
  docs/handoff/decisions/ (or issues/); read the full table with npm run handoff:index.` This commit carries
  `Handoff-legacy-edit: freeze pointer (3.0-10a)`.
- [ ] **Step 5: Docs.** In `README.md`: the "Handoff files" table (decisions and issues folders, generated folder,
  `test-baseline.json` row unchanged until 3.0-10c), "Names" (the task-scoped IDs and the ceiling), read-order row 5
  (`npm run handoff:index`, then `docs/handoff/generated/`), and end-of-session step 12 (`npm run handoff:new -- ...`
  instead of editing the tables). In `TEMPLATE.md`: the "Decisions and findings" bullets name the files. In
  `CLAUDE-MEMORY-POINTER.md`: the rules line about decisions. The two folder READMEs hold the formats from Task 1 and
  one example each.
- [ ] **Step 6:** Create the entries listed below with `npm run handoff:new` and fill them in. Run
  `npm run test:scripts && npm run test:handoff && npm run handoff:check`, all green, and check that the
  `grep '^| P-3.0-10a-' docs/handoff/generated/DECISIONS.md` count equals the number of P files created.
- [ ] **Step 7: Commits** (one per logical change): `ci(3.0-10a): handoff check and CI validate the entries`
  (ci.yml, the handoff-check script and its test; body `Gate-change: the unit job validates handoff entries
  (3.0-10a)`), `docs(3.0-10a): freeze DECISIONS and KNOWN-ISSUES; new entries are files` (body
  `Handoff-legacy-edit: freeze pointer (3.0-10a)`), and `docs(3.0-10a): README, template, memory pointer, entries`.

**Acceptance (3.0-10a PR):** the `unit` summary shows `handoff check: OK`. `npm run handoff:index` reproduces the
frozen tables plus this PR's entries. The PR body lists the in-flight PRs that need `npm run handoff:convert`.

---

## Part 2: 3.0-10b status as files (branch `phase3/3.0-10b-status-files`, after 3.0-10a merges)

### Task 4: status library (about 55 min)

**Files:** Create `scripts/handoff/status.js` and `scripts/handoff/status.test.js`.

**Interfaces (Produces):**
- `parseStatus(text, file) -> StatusEntry`, where StatusEntry is `{ task, title, stage, order: number, inv, depends:
  string[], depends_note, state, branch, pr: number|null, merged, released, repo: "frontend"|"backend", notes }`.
  `state` is one of `todo | planning | in-progress | in-review | merged | released | blocked`, and `notes` is the
  body. The file name must equal `<task>.md`.
- `mergedPrs(logText: string) -> Map<number, string>` (PR number to short sha, from `%H\t%s` lines matching
  `^Merge pull request #(\d+) from `).
- `effective(entry, merged: Map) -> { state, merged }`. A frontend entry whose `pr` is in the map is `merged` with that
  sha unless it is already `released`.
- `nextLine(entries, merged) -> string`, `"NEXT: ready: <ids> | in review: <id> (#pr), ... | in progress: <ids> |
  blocked: <ids>"`, with `-` for an empty group. Ready means `todo` with every `depends` merged or released. The order
  is stage (`planning`, `3.0`, `3a`, `3b`, `3c`, `3d`), then `order`.
- `renderStatus({ header: string, entries, merged, ownerRows }) -> string`: today's sections and column sets per stage
  (stage 3.0 has no `Inv.` column; the planning table has no `Depends on`), then the owner-decision table generated
  from the D rows (with overlays) and the `D-*` files.
- `statusFromLegacy(markdown) -> StatusEntry[]` (for the one-time conversion and for `convert --ref`). `depends` holds
  the task IDs found in the Depends cell, and `depends_note` holds the cell verbatim.

- [ ] **Step 1: Write the failing tests:**
  - `parseStatus reads every field`, with `depends: [3a-1.2, 3a-2b.2]` parsed into a 2-element array.
  - `a merged PR overrides the file's state` (Review Focus 4): an entry with `state: in-review` and `pr: 40`, plus a
    log line `abc1234def\tMerge pull request #40 from x/y` → `{ state: "merged", merged: "abc1234" }`. A dependant
    `todo` task becomes ready.
  - `backend entries are not derived`: `repo: backend` with `pr: 3` and the log line for #3 keeps its file state.
  - `nextLine groups and orders`: a 5-entry fixture gives exactly
    `NEXT: ready: 3a-2b.2 | in review: 3.0-7b (#41) | in progress: - | blocked: 3d-5`.
  - `statusFromLegacy round-trips`: `renderStatus` of `statusFromLegacy(<the stage 3a table from 539190d4>)` reproduces
    that table's rows byte for byte, except the merged cells that are derived.
  - `an unknown state or a duplicate task fails`, with a finding naming the file.
- [ ] **Step 2:** `npm run test:scripts` → fail. **Step 3:** implement. **Step 4:** `npm run test:scripts` → pass.
- [ ] **Step 5: Commit** `feat(3.0-10b): status files, derived merge state, computed NEXT line`.

### Task 5: convert the table once, stub, wire `NEXT:` (about 55 min)

**Files:** Create `docs/handoff/status/README.md` (format plus the header paragraph moved from today's
`PHASE3-STATUS.md`: states, the "Inv." explanation, the 1.5-hour overhead rule) and `docs/handoff/status/<task>.md`,
one per row (about 60, written by `convert`). Modify `scripts/handoff/index.js` (`--out` also writes
`PHASE3-STATUS.md`, `--next` computes, `FROZEN` gains `docs/handoff/PHASE3-STATUS.md`, `convert --ref` also converts
the branch's changed status rows into its status file, and the new `convert --status-from <file>` writes one status
file per row of a legacy table with `statusFromLegacy`), `scripts/handoff/index.test.js`, `docs/handoff/PHASE3-STATUS.md` (replaced by a stub),
`scripts/tests/handoff-check.test.sh` (the fixture's `NEXT:` comes from a status file), `docs/handoff/README.md`
("Updating status" rewritten, read-order row 2, five-minute resume step 2) and `CLAUDE-MEMORY-POINTER.md`.

- [ ] **Step 1: Tests first** (`index.test.js`): `--next computes from status files` (two files, one ready) and
  `editing the stub needs the trailer`. In the handoff-check test, the fixture writes `docs/handoff/status/x.md`
  (`state: todo`, no depends) and expects `OK NEXT: ready: x | in review: - | in progress: - | blocked: -`. Run both →
  fail.
- [ ] **Step 2: Implement the CLI changes.** Run the tests → pass.
- [ ] **Step 3: Convert** with `node scripts/handoff/index.js convert --status-from docs/handoff/PHASE3-STATUS.md`
  (writes the files). Then `npm run handoff:index` and compare `docs/handoff/generated/PHASE3-STATUS.md` with the old
  file using `diff`. The only allowed differences are the `NEXT:` line, the header paragraph's position, and merged
  cells that are now derived (list them in the session note). Any other difference is a conversion bug: fix it.
- [ ] **Step 4: Stub.** `PHASE3-STATUS.md` becomes: `# Phase 3 status` / `Generated: run npm run handoff:index and read
  docs/handoff/generated/PHASE3-STATUS.md (or run scripts/handoff-check.sh, which prints the NEXT: line). One file per
  task in docs/handoff/status/. Frozen on <date> (3.0-10b).` The commit carries
  `Handoff-legacy-edit: status table replaced by status files (3.0-10b)`.
- [ ] **Step 5: README "Updating status":** "Each task edits only `status/<its task>.md` (state, branch, PR) in its own
  branch. Merged state and sha are derived from `master`, so no branch edits another task's file and status-only PRs
  stay unnecessary. A backend task sets `repo: backend`, `state: merged` and `merged:` itself."
- [ ] **Step 6:** `npm run test:scripts && npm run test:handoff && scripts/handoff-check.sh --quick` (last line
  `handoff-check: READY (quick: tests not run)`, with an `OK NEXT: ready: ...` line).
- [ ] **Step 7: Commits:** `feat(3.0-10b): handoff CLI writes and checks the status table`, then
  `docs(3.0-10b): one status file per task; PHASE3-STATUS.md is generated` (the trailer above), then
  `ci(3.0-10b): handoff check reads NEXT from the status files` (body `Gate-change: handoff-check NEXT from status
  files (3.0-10b)`).

---

## Part 3: 3.0-10c counts from the base's own run, lint without totals (branch `phase3/3.0-10c-base-counts`)

### Task 6: `check-test-counts.js` compares with the base's measurement (about 50 min)

**Files:** Modify `scripts/ci/check-test-counts.js` and `scripts/ci/check-test-counts.test.js`.

**Interfaces:**
- CLI: `check-test-counts.js [--jest f] [--playwright f] [--playwright-results f] [--projects csv]
  [--base-counts <file>] [--baseline <ref:path>] [--against <ref>] [--require-base] [--save <file>]`.
  - `--save` writes the measured counts (sorted JSON, the `test-counts.js` shape) before judging.
  - The base is the `--base-counts` file if it exists ("measured on the base"). Otherwise it is `--baseline` if that
    file exists on the ref ("committed on the base, transitional"). Otherwise there is no base.
  - No base with `--require-base` → `no test counts measured on <ref> yet (its master CI is still running or failed):
    re-run this job when master's CI for <ref> is green`, exit 1. No base without it → `test counts: no base (counts
    only)`, exit 0.
  - Trailers come from `--against` (default: the ref of `--baseline`).
  - `--exact` and `--write` are removed (unknown argument → exit 2).
  - The summary table columns are `Kind | base | measured`.
- `test-counts.js` is unchanged (`countRegressions`, `skipGrowth` and `droppedProjects` are reused as they are).

- [ ] **Step 1: Failing tests** (extend the existing temp-repo harness):
  - `base counts file wins over the committed baseline`: the base file has jest 7, the committed file jest 5, and the
    measurement is 6 → exit 1 with `jest: 7 -> 6`.
  - `falls back to the committed baseline on the base`: no base file, committed 5, measured 6 → exit 0.
  - `require-base without any base fails` (Review Focus 3): neither exists plus `--require-base` → exit 1, and the
    output contains `re-run this job`.
  - `without require-base no base only prints counts`: exit 0, output `test counts: no base (counts only)`.
  - `save writes the measurement even when the check fails`: the saved JSON deep-equals the measured counts.
  - `the Test-count-decrease trailer still allows a fall` and `Test-skip still allows a rise` (with `--against base`).
  - `a PR cannot lower the base by committing a lower baseline`: the branch commits `test-baseline.json` with jest 1
    while the base has 5. `--baseline base:...` and a measurement of 4 → exit 1 (the base is read from the ref, not
    the working tree).
  - `--exact is refused`: exit 2.
- [ ] **Step 2:** run → fail. **Step 3:** implement. **Step 4:** `npm run test:scripts` → pass.
- [ ] **Step 5: Commit** `ci(3.0-10c): test counts compare with the base commit's measured counts` (body
  `Gate-change: test-count ratchet reads the base's measurement (3.0-10c)`).

### Task 7: wait for the base's cache entry (about 35 min)

**Files:** Create `scripts/ci/wait-base-cache.js` and `scripts/ci/wait-base-cache.test.js`.

**Interfaces:** `waitForKey({ key, repo, token, timeoutMs, intervalMs, fetchImpl, now, sleep }) -> Promise<boolean>`. It
calls `GET https://api.github.com/repos/<repo>/actions/caches?key=<key>&ref=refs/heads/master` and returns true when
`actions_caches` has an entry whose `key` equals `key` exactly. CLI: `wait-base-cache.js --key <k> [--timeout <s>]`
(repo from `GITHUB_REPOSITORY`, token from `GH_TOKEN`). It prints `base cache <k>: found after <n> s` (exit 0) or
`base cache <k>: not found after <s> s` (exit 1; the next step's `--require-base` gives the user message). With no
token or not running in Actions, it prints `skipped (not in Actions)` and exits 0.

- [ ] **Step 1: Failing tests** with a stub `fetchImpl`, `now` and `sleep`: `found on the third poll` (true, 2
  sleeps); `times out with exit 1` (Review Focus 3); `a prefix match does not count` (key `test-counts-jest-abc` versus
  the entry `test-counts-jest-abcd`); `an HTTP 403 is reported and treated as not found`.
- [ ] **Step 2:** run → fail. **Step 3:** implement. **Step 4:** pass.
- [ ] **Step 5: Commit** `ci(3.0-10c): wait for the base commit's cache entry` (body `Gate-change: helper for the
  counts ratchet (3.0-10c)`).

### Task 8: workflow, handoff check, delete the counts file, docs (about 55 min)

**Files:** Modify `.github/workflows/ci.yml`, `scripts/handoff-check.sh`, `scripts/tests/handoff-check.test.sh`,
`package.json` and `docs/handoff/{README,TESTING}.md` plus `sessions/TEMPLATE.md`. Delete
`docs/handoff/test-baseline.json`.

- [ ] **Step 1: The handoff-check test first.** Case 7 expects `^OK tests pass and were counted (jest 530`. Cases 8 and
  9 (counts file mismatch, falling total) become one case, `failing Jest fails` (the stub exits 1 → `FAIL Jest has
  failing tests`). `TOTAL` is adjusted. Run → fail.
- [ ] **Step 2: `handoff-check.sh` step 7** runs `check-test-counts.js --projects ... --jest ... --playwright ...`
  with no base and prints `OK tests pass and were counted (<compact counts>)`. Run `npm run test:handoff` → pass.
- [ ] **Step 3: `ci.yml`.** Job `unit` gains `permissions: { contents: read, actions: read }`. The step
  "Base commit of this pull request" (`id: base`) moves above the counts. Then come these steps: "Wait for the base
  commit's Jest counts" (PR only: `node scripts/ci/wait-base-cache.js --key "test-counts-jest-${{ steps.base.outputs.sha }}"
  --timeout 900` with `GH_TOKEN: ${{ github.token }}`); `actions/cache/restore@v4` (PR only, path
  `reports/base/test-counts-jest.json`, the same key); "Test counts (Jest)", running
  `node scripts/ci/check-test-counts.js --jest reports/jest.json --base-counts reports/base/test-counts-jest.json --baseline "$BASE_REF:docs/handoff/test-baseline.json" --against "$BASE_REF" --save reports/test-counts-jest.json ${{ github.event_name == 'pull_request' && '--require-base' || '' }}`;
  and, on push with `steps.jest.outcome == 'success'`, a copy to `reports/base/` plus `actions/cache/save@v4` with key
  `test-counts-jest-${{ github.sha }}` (same guards as the coverage save). Job `e2e-mocked` gets the same with
  `test-counts-pw-*`, `--playwright`, `--playwright-results` and `--projects`, saved when `steps.e2e.outcome ==
  'success'`. It needs its own `id: base` step.
- [ ] **Step 4:** `git rm docs/handoff/test-baseline.json`. In `package.json`, `counts:update` and
  `counts:update-skipped` are replaced by `"counts:show"` (Jest JSON plus Playwright `--list`, then
  `check-test-counts.js` with no base). `scripts/ci/characterization.js` keeps allowing the deleted path, so in-flight
  pin commits stay valid; Task 10 removes that.
- [ ] **Step 5: Docs.** `TESTING.md`: the "Test counts" row and the "Test counts only grow" paragraph become "the base
  is what the base commit's `master` run measured (caches `test-counts-jest-<sha>`, `test-counts-pw-<sha>`), nothing
  is committed; on a miss the job waits up to 15 minutes, then fails and asks for a re-run; after a cache eviction
  (7 days without use) re-run the latest `master` CI run (`gh run rerun <id> --repo sourav-dhar/shoonya-tp-studio`)".
  It also documents the ratchet-tighten rule. `README.md`: remove the `test-baseline.json` row and "bump
  test-baseline.json" from step 12; "Closing a stage" gains "open `phase3/ratchet-tighten-<date>`: `npm run
  coverage:update`, `npm run lint:baseline`". `TEMPLATE.md`: "`test-baseline.json` bumped" becomes "counts in the
  `unit`/`e2e-mocked` summaries: Jest <n>, ...".
- [ ] **Step 6:** `npm run test:scripts && npm run test:handoff`. After pushing, the PR's own run uses the
  transitional fallback (`base` column = the base's committed file). After merge, the `master` run's summary shows
  "counts saved", and the next PR's summary shows `base` = measured on the base.
- [ ] **Step 7: Commits:** `ci(3.0-10c): counts saved by master runs, PRs compare with their base`
  (`Gate-change: ...`), `chore(3.0-10c): remove test-baseline.json and counts:update`, `docs(3.0-10c): counts without
  a committed file; ratchet-tighten PRs`.

### Task 9: lint baseline without `totals` (about 25 min)

**Files:** Modify `scripts/lint/compare.js`, `scripts/lint/compare.test.js`, `scripts/lint/check-lint-baseline.js` and
`scripts/lint/eslint-baseline.json` (regenerated).

**Interfaces:** `baselineFile(current: { files }) -> { files }` in `compare.js`; `check-lint-baseline.js --update`
writes `baselineFile(current)`. Reading still accepts a file with `totals` (ignored).

- [ ] **Step 1: Failing tests:** `baselineFile drops totals and keeps every file entry` and `compareLint ignores a
  legacy totals block`. Run → fail. **Step 2:** implement. **Step 3:** `npm run lint:baseline` (the only diff is the
  removed `totals` block; check with `git diff --stat`), then `npm run lint:check` → `lint: OK`.
- [ ] **Step 4: Commit** `ci(3.0-10c): lint baseline without the shared totals block` (body `Gate-change: lint
  baseline format (3.0-10c)`).

---

## Part 4 (optional, after the cut line): 3.0-10d cleanup (branch `phase3/3.0-10d-handoff-cleanup`)

### Task 10: remove the transitional paths (about 30 min, once #41, #43 and every branch cut before 3.0-10c have merged)

- `check-test-counts.js`: remove `--baseline` (base = measured only), with tests. `characterization.js`: drop the
  `test-baseline.json` allowance, with its test. `entries.js`: lower the ceiling to the highest numeric ID actually
  used (record it in an entry).

### Task 11: `TESTING.md` by topic (about 45 min; the last 2 of the 24 conflicted merges)

- Split `TESTING.md` sections into `docs/handoff/testing/<topic>.md`. `TESTING.md` keeps a link list that changes only
  when a topic is added, and a task that changes a layer edits only that topic's file.

---

## In-flight pull requests

| PR | Touches | What its next session does (once, about 5-10 min) |
|---|---|---|
| #41 3.0-7b | DECISIONS, KNOWN-ISSUES, STATUS | after 3.0-10a merges: `git merge origin/master`. On the conflict, `git checkout origin/master -- docs/handoff/DECISIONS.md docs/handoff/KNOWN-ISSUES.md`, then `npm run handoff:convert -- --ref <its pre-merge commit>` (writes its rows as files with their numeric IDs, all at most the ceiling), commit. After 3.0-10b, the same for its status row. |
| #43 3a-2b.1 | the above plus `test-baseline.json` and `eslint-baseline.json` | the same, plus after 3.0-10c: `git rm docs/handoff/test-baseline.json` and `npm run lint:baseline` on the merged tree |
| #4, #12, #13 | none of the shared files | nothing |
| branches not yet pushed | | start from `master` after the relevant part merged; any old habit (editing a table, `counts:update`) fails with a message that names the new command |

The cost is one convert per in-flight PR per part, about 15 min in all. That is less than one of today's re-merges.

## Changes this implies for other plans (recorded by 3.0-10a as entries, not edited here)

- `tasks/3.0-9.md` Task 2 Step 1: add `/scripts/handoff/` to `CODEOWNERS` (CI runs it). In Step 5, drop
  `docs/handoff/test-baseline.json` from the `git add` once 3.0-10c has merged.
- About 64 task and stage plans still say "add a row to `DECISIONS.md` / `KNOWN-ISSUES.md`", "next free P-number" or
  "bump `test-baseline.json`". They are not rewritten. The README rule wins, and the CI failures name the new command.
  Each task's own plan, written at the task's start against the current code, uses the new commands.

## Risks

| Risk | Mitigation |
|---|---|
| Sessions keep running `grep '^| P-' docs/handoff/DECISIONS.md` and miss new entries | the frozen tables carry the pointer line; `handoff-check.sh` writes `docs/handoff/generated/` on every resume; the memory pointer and README say "read generated/" |
| Generated files drift or get committed | they are never committed (ignored, and `--check` fails if tracked); they are regenerated by every handoff check |
| The handoff check reads the old table | step 10 calls `--next`, which falls back to the legacy line until status files exist; the handoff-check test covers both |
| Base counts missing (master run still running, failed, or cache evicted) | wait up to 15 min, then fail closed with a re-run message; eviction recovery is a re-run of the latest master run (TESTING.md); never pass without a base |
| Cache poisoning by a PR | possible only by changing `ci.yml` (gate change, K-54), the same trust as P-36 |
| `merged` derivation misses a squash or rebase merge (subject not `Merge pull request #n`) | the repo uses merge commits (every merge so far is `Merge pull request #n from ...`); a status file can still set `state: merged` and `merged:` by hand |
| Task-scoped IDs are long in prose (`P-3.0-4b1-3`) | accepted; they are unique without coordination, and old numeric IDs stay as they are |
| The conversion of ~60 status rows loses a cell | Task 4's byte-for-byte round-trip test on the 3a table, and Task 5 Step 3's `diff` |
| 3.0-10a, b and c all touch `README.md`, `TESTING.md` and `package.json` | run them strictly one after another, never in parallel |
| `e2e/a11y-baseline.json` and `layout-baseline.json` conflict when two PRs remove neighbouring keys | rare (one change each so far); left as is; can move to the ratchet-tighten PR if it ever happens |

## Owner decisions (one at a time; defaults apply until answered)

| # | Question | Default |
|---|---|---|
| O-1 | Generated tables are not committed (read with `npm run handoff:index`, or after the handoff check)? | **yes**. Alternative: a committed snapshot refreshed by a periodic PR, marked as possibly stale, not checked by CI |
| O-2 | New IDs are task-scoped (`P-3a-4.1-1`)? | **yes** |
| O-3 | Numeric ceiling for IDs already handed out (including ranges allocated in chat) | **D 19, P 199, K 149**; lowered to the real maximum in 3.0-10d. The controller must confirm that no range above 199 or 149 was promised |
| O-4 | Test counts: the base's measured counts from the Actions cache, with no committed file (instead of committed per-file counts)? | **yes** |
| O-5 | Coverage floor and lint lock-ins raised in a ratchet-tighten PR at each stage close, never in feature PRs? | **yes** (lint lock-ins of files the PR itself changed stay allowed) |
| O-6 | Legacy tables frozen, with overlays (instead of moving all ~250 rows into files)? | **yes** |
| O-7 | Order 3.0-10a, b, c, with the cut line after b if time is short? | **yes** |

## Entries this work records (proposed; 3.0-10a writes them as files, since the tables are frozen from then on)

| File | Content |
|---|---|
| `decisions/P-3.0-10a-1.md` | Decisions and issues are one file each, task-scoped IDs, the generated index not committed, the legacy tables frozen with overlays (D-a, D-b of this plan; evidence: 24 of 34 merges conflicted, 22 of them in the three tables) |
| `decisions/P-3.0-10a-2.md` | `Handoff-legacy-edit:` is the trailer that allows a change to a frozen table |
| `decisions/P-3.0-10a-3.md` | Numeric ceiling `{ D: 19, P: 199, K: 149 }` (O-3) |
| `decisions/P-3.0-10a-4.md` | Changes for `tasks/3.0-9.md` (`/scripts/handoff/` in CODEOWNERS; drop `test-baseline.json` from Task 2 Step 5) |
| `issues/K-3.0-10a-1.md` | About 64 plans still describe editing the shared tables and `counts:update`; the README and the CI messages win (`status: open`, `handled_by: each task's own plan`) |
| `decisions/P-3.0-10b-1.md` (by 3.0-10b) | Status as files, merged state derived from merge commits, computed `NEXT:` (D-c) |
| `decisions/P-3.0-10c-1.md` (by 3.0-10c) | The counts base is the base commit's measured counts (caches `test-counts-jest-<sha>`, `test-counts-pw-<sha>`), wait 15 min, fail closed; `test-baseline.json` removed (D-d) |
| `decisions/P-3.0-10c-2.md` (by 3.0-10c) | Lint baseline without `totals`; floors raised only in ratchet-tighten PRs (D-e) |

Status rows (as status files once 3.0-10b exists; until then rows in `PHASE3-STATUS.md`, stage 3.0):

| Task | Title | Depends on | State | Branch |
|---|---|---|---|---|
| 3.0-10a | Decisions and issues as files, generated index, frozen tables | plan `tasks/handoff-no-conflicts.md` | todo | `phase3/3.0-10a-handoff-entries` |
| 3.0-10b | Status as files, derived merged state, computed `NEXT:` | 3.0-10a | todo | `phase3/3.0-10b-status-files` |
| 3.0-10c | Test counts from the base's own run, lint baseline without totals | 3.0-10b | todo | `phase3/3.0-10c-base-counts` |
| 3.0-10d | Cleanup of the transitional paths; `TESTING.md` by topic (optional) | 3.0-10c, #41, #43 merged | todo | `phase3/3.0-10d-handoff-cleanup` |

## Estimates and the cut line

| PR | Tasks (agent time) | With review, CI and PR overhead (about 1.5 h each) |
|---|---|---|
| 3.0-10a | 1 (60) + 2 (55) + 3 (50) = 165 min | about 4.25 h |
| 3.0-10b | 4 (55) + 5 (55) = 110 min | about 3.3 h |
| — **cut line**: a + b remove 18 of the 24 conflicted merges (75 %) — | | |
| 3.0-10c | 6 (50) + 7 (35) + 8 (55) + 9 (25) = 165 min | about 4.25 h (Task 7 can be cut: then a miss fails at once and needs a manual re-run) |
| 3.0-10d (optional) | 10 (30) + 11 (45) = 75 min | about 2.75 h |

a + b + c remove 22 of the 24 (92 %), the `counts:update` ritual, and the re-merge that a stale counts file forces.

## Not verified

- That GitHub's server-side merge ignores `.gitattributes` `merge=union` (not tested on GitHub). The design does not
  depend on it.
- The caches API filter (`?key=` with `ref=refs/heads/master`) and its permission (`actions: read`) were not called
  from this session; Task 7's first CI run proves them. If they fail, cut Task 7 (fail closed and re-run).
- How long a `master` push run takes to save the counts relative to a PR run started at the same time. This sets how
  often the 15-minute wait triggers. Measure on the first PRs after 3.0-10c.
- The ranges of P- and K-numbers promised in chat (O-3).
