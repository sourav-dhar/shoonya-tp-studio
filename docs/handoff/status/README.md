# Task status as files

One Markdown file per task, `<task>.md`. The table that `PHASE3-STATUS.md` held is generated from these files into
`docs/handoff/generated/PHASE3-STATUS.md` (git-ignored, never committed):

```bash
npm run handoff:index                               # the full tables
node scripts/handoff/index.js --next                # only the NEXT: line (scripts/handoff-check.sh prints it too)
npm run handoff:check                               # the status, decision and issue files are valid
```

**A task edits only its own file**, in its own branch. No branch records another task's merge: it is derived. A status
file is not deleted or renamed: `handoff:check --against` (CI) fails unless a commit has a line
`Handoff-legacy-edit: <reason>`, and it also fails when there is no status file at all. Dotfiles are ignored.

## Format

```markdown
---
task: 3a-4.1
title: Notifications: `useNotifications`, panel, button, one request
stage: 3a
order: 90
inv: 3a-4
depends: [3a-3b.2]
state: todo
branch: phase3/3a-4.1-notifications
pr:
merged:
released:
repo: frontend
---
The notes cell: plan file, decisions, anything the next session must know.
```

| Field | Meaning |
|---|---|
| `task` | the task id; the file name must be `<task>.md` |
| `title` | the row's title |
| `stage` | `planning`, `3.0`, `3a`, `3b`, `3c` or `3d` |
| `order` | the row's place within its stage (10, 20, ...; a new task takes a number between its neighbours) |
| `inv` | the inventory's task id (stages 3a to 3d; leave the field out otherwise) |
| `depends` | required, `[]` when there is none: the task ids that must be merged (or released) before this one is ready; another stage's name (`3a`) means every task of that stage. An unknown name, the task's own stage and a cycle fail the check |
| `depends_note` | optional: what the "Depends on" cell shows instead of the list, for conditions a list cannot say (`backend PR #3`, `D15 before merge`). The list is what counts for `NEXT:`; keep the two in step |
| `state` | `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked` |
| `branch`, `pr` | the task's branch and pull request number. Set both as soon as the pull request is open: the merge is found by both. Two frontend tasks cannot name the same `pr` |
| `merged` | the merge commit's short sha. Leave it empty in this repository (derived); if set, it must be a commit of `master`. A backend task sets it |
| `released` | the release tag |
| `repo` | `frontend` (default) or `backend` |

The text after the frontmatter is the notes cell (lines are joined with a space, `|` is escaped).

## Merged is derived, `NEXT:` is computed

The generator reads the merge commits on the first-parent line of `origin/master` (of `HEAD` without a remote). A
file with `repo: frontend` whose `pr` and `branch` match a `Merge pull request #<pr> from sourav-dhar/<branch>` commit
shows `merged` with that sha (a `released` task stays `released`). Number, branch and owner must all match, because
this fork's history also holds the upstream repository's merges with the same numbers. `state: blocked` wins over the
derivation: use it for a merged pull request that was reverted, or a task that needs a second one.

**A claim needs proof.** `state: merged` or `released` in this repository needs that derived merge, or a `merged:` sha
that is a commit of `origin/master`; otherwise the check fails. A backend task cannot be looked up from here: it needs
`merged:`. In a shallow clone the older merges are missing (the commands warn: `git fetch --unshallow`).

The `NEXT:` line is one line, `NEXT: ready: <ids> | in review: <id> (#pr) | in progress: <ids> | blocked: <ids>`.
Ready means `todo` with every dependency merged or released. It does not know about owner decisions or other
conditions written only in `depends_note` or the notes: read the row before starting. It also does not know about open
pull requests: a task records `in-review` in its own branch, so until that merges, `master` still says `todo` and the
line calls it ready. `scripts/handoff-check.sh` lists the open pull requests after the line.

## Owner decisions in the table

The owner-decision rows are the frozen summary `docs/handoff/OWNER-SUMMARY.md` plus the decision files: an answer or
a change is an overlay (`npm run handoff:new -- overlay --id D3 --task <task>`, see `../decisions/README.md`), which
updates this table and the decisions table together; a new owner decision (`npm run handoff:new -- owner`) is added
at the end.

## A branch that still edits the old table

`PHASE3-STATUS.md` and `OWNER-SUMMARY.md` are frozen. A branch cut before 3.0-10b that changed its row in the old
table moves it with `convert`, run from a **new branch cut from `origin/master`** (it needs this code, and it refuses
a ref that `HEAD` already contains):

```bash
git fetch origin
git switch -c <temp-branch> origin/master
npm run handoff:convert -- --ref <the old branch> --task <task>   # changed and new rows -> status files; owner answers -> overlays
git add docs/handoff && git commit -m "docs(<task>): move the handoff rows into files"
git switch <the old branch> && git merge origin/master            # the old tables conflict:
git checkout origin/master -- docs/handoff/PHASE3-STATUS.md docs/handoff/DECISIONS.md docs/handoff/KNOWN-ISSUES.md
git commit --no-edit                                              # finish the merge (resolve any other conflict first)
git cherry-pick <temp-branch>                                     # the converted files; then npm run handoff:check
```

`convert` compares each cell with the merge base, so what `master` changed since is kept (a cell changed on both sides
is reported with `WARN` and left to you). The `NEXT:` line is not converted.

## Header of the generated table

The block between the two markers is printed at the top of the generated table.

<!-- generated-header -->
Generated from `docs/handoff/status/` (one file per task) by `npm run handoff:index`; never edit this table. A task whose pull request is
merged on `master` shows `merged` with the merge commit's sha, and `NEXT:` is computed from the states and the
dependencies. States: `todo`, `planning`, `in-progress`, `in-review`, `merged`, `released`, `blocked`. "Inv." is the
inventory's task id (section 5) each card covers; the 33 inventory tasks became 42 cards (splits explained at the top
of each stage file and in `DECISIONS.md` P-18, P-19), and the 9 stage-3.0 tasks ship as 18 PRs (P-29, P-32, P-47, P-52, P-54, P-91). Estimates
include about 1.5 hours of fixed overhead per session; a task plan over 6 hours splits its card first.
<!-- /generated-header -->
