# Decisions as files

Every new decision is one Markdown file in this folder, named `<id>.md`. `docs/handoff/DECISIONS.md` is frozen
(history); the full table, the frozen rows plus every file here, is generated:

```bash
npm run handoff:index                       # writes docs/handoff/generated/ (git-ignored, never committed)
grep '^| P-' docs/handoff/generated/DECISIONS.md
```

`scripts/handoff-check.sh` writes it on every run, so it is current after the five-minute resume.

## Ids

| Form | Meaning |
|---|---|
| `P-<task>-<n>` | planner or design decision of a task, for example `P-3a-4.1-2`: the second planner decision of task `3a-4.1` |
| `D-<task>-<n>` | owner decision, for example `D-3b-6-1` |
| `P-plan-<slug>-<n>` | a planning session with no task, for example `P-plan-voice-1` |
| `P-<n>`, `D<n>` | legacy numbers: the rows of `DECISIONS.md`, and files whose number was handed out before 3.0-10a (at most P-199, D19) |

`<task>` is the task id of the status table (`3a-4.1`, `3.0-4b1`): lower-case letters, digits, dots and hyphens. One task is
one branch, so its numbers never collide with another branch's. The file name must equal the id, the `task:` field
must equal the task part of the id, and numeric ids above the ceiling (D 19, P 199, K 149) fail the check.

## Create one

```bash
npm run handoff:new -- decision --task 3a-4.1      # planner decision -> docs/handoff/decisions/P-3a-4.1-1.md
npm run handoff:new -- design   --task 3a-4.1      # design decision (the design table)
npm run handoff:new -- owner    --task 3a-4.1      # owner decision D-3a-4.1-1
npm run handoff:new -- overlay  --task 3a-4.1 --id P-27   # change a legacy row (see below)
```

The command picks the next number of the task, writes the template and prints the path. Every value to write is
`<fill in>`; `npm run handoff:check` fails until none is left.

## Format

```markdown
---
id: P-3a-4.1-1
kind: planner            (planner | design | owner)
title: One line, for people and for code review
date: 2026-12-20
task: 3a-4.1
status: decided          (decided | superseded; an owner decision: pending, or the answer and date)
superseded_by:           (an id; set it together with status: superseded)
---
## Decision
The decision, in one or two sentences. Paragraphs are joined with a space in the table.

## Why
The reason and the evidence.

## Consequences
What later sessions must do or never do.
```

An owner decision (`kind: owner`) has the extra field `asked_at` (the task that asks) and the sections `## Question`
and `## Default`. Front matter is `key: value`, one line each, no YAML library; a list is `[a, b]`. The generated table
has exactly today's columns; the title, status and kind are for reading the file and for the checks.

## Change a legacy row: an overlay

A legacy row (`P-27`, `D3`) is never edited. To record that it was superseded, or that an owner decision was answered,
write an overlay with the same id:

```markdown
---
id: D3
overlay: true
date: 2026-12-20
task: 3a-4.1
status: decided 2026-12-20: default accepted
---
## Note
Optional text, appended to the row's last cell as " (note: ...)".
```

An overlay of a `D` row may set `status`, `asked_at` and `superseded_by`; an overlay of a `P` row only `superseded_by`
(shown as "**superseded by <id>.**" in front of the decision text). Either may carry a `## Note`. An overlay of an id
that is not in `DECISIONS.md` fails the check, and so does an overlay with a task-scoped id (edit that entry's own file).

## Rules the check enforces

`npm run handoff:check` (and the `unit` job, with `--against`) fails on: a file name that differs from its id, a
duplicate id, a task that differs from the id's scope, a numeric id above the ceiling, a missing field or section, an
unknown field or section, a bad date, status or kind, an overlay of an unknown row, a `<fill in>` left in a file, a
file under `docs/handoff/generated/` that git tracks, an invalid status file (`../status/README.md`), and (with
`--against <ref>`) a change to `DECISIONS.md`, `KNOWN-ISSUES.md`, `PHASE3-STATUS.md` or `OWNER-SUMMARY.md` in a pull
request none of whose commits has a line `Handoff-legacy-edit: <reason>` (a reason of at
least 10 characters). When the entries are invalid, `npm run handoff:index` and the handoff check remove the old
`docs/handoff/generated/` tables and write `generated/INVALID.txt`, so an outdated table is never read as current.

## An older branch that still edits the tables

Run `convert` from a **new branch cut from master**, never on the old branch itself (and never after merging master
into it): a ref that HEAD already contains has no changes of its own to compare, so `convert` refuses it.

```bash
git fetch origin
git switch -c <new-branch> origin/master
npm run handoff:convert -- --ref <the old branch> --task <task>   # its new rows become files, its changed cells overlays
                                                                  # (status-table rows too: ../status/README.md)
git merge <the old branch>                                        # the table files conflict:
git checkout origin/master -- docs/handoff/DECISIONS.md docs/handoff/KNOWN-ISSUES.md docs/handoff/PHASE3-STATUS.md   # master's, commit
npm run handoff:check
```

`convert` compares the old branch with its merge base with master, so a row master changed after the branch was cut is
left alone. Numeric ids stay valid up to the ceiling; it writes nothing if any row cannot be converted (an id master
already has with other content, an id above the ceiling, a row that names no task and no `--task`).
