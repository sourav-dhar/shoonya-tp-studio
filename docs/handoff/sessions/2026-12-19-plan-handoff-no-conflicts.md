# Session 2026-12-19 plan-handoff-no-conflicts: plan for handoff files and ratchets without merge conflicts

| | |
|---|---|
| Task | planning only (proposed tasks 3.0-10a to 3.0-10d) |
| Task plan | `docs/superpowers/plans/phase3/tasks/handoff-no-conflicts.md` |
| Branch | `phase3/plan-handoff-no-conflicts` |
| PR | docs only, not merged by this session |
| State at the end | `in-review` |
| Models | planner Opus high |

## Done

- Wrote the plan. It proposes 3.0-10a (decisions and issues as one file each, task-scoped IDs, generated index not
  committed, legacy tables frozen with overlay files), 3.0-10b (one status file per task, merged state derived from
  merge commits, computed `NEXT:`), 3.0-10c (test counts compared with the base commit's own measured counts from the
  Actions cache, `test-baseline.json` removed, lint baseline without `totals`, floors raised only in ratchet-tighten
  PRs) and the optional 3.0-10d (cleanup, `TESTING.md` by topic).
- Evidence: replaying the 34 "Merge origin/master into" commits with `git merge-tree` shows that 24 had conflicts.
  After a, b and c only 2 would remain (both `TESTING.md`). After a and b alone, 6 would remain.
- The shared tables were not edited (they are what is being redesigned). The proposed entries and status rows are in
  the plan.

## Decisions and findings

- Owner decisions O-1 to O-7 are in the plan with defaults (generated index not committed; task-scoped IDs; numeric
  ceiling D 19, P 199, K 149; base-measured counts; ratchet-tighten PRs; frozen tables with overlays; order a, b, c).
- `DECISIONS.md` (the "Names" paragraph) and `README.md` (read order, resume steps, private-file paths) already contain
  absolute paths under the owner's home directory, although the public-repository rule forbids home-directory paths.
  This is not fixed here; it is a candidate issue entry for 3.0-10a.

## Left to do

1. The owner reviews the plan and answers O-3 (the ranges handed out in chat) before 3.0-10a starts.
2. 3.0-10a, then 3.0-10b, then 3.0-10c, strictly one after another.

## Resume with

```bash
git fetch origin && git checkout phase3/plan-handoff-no-conflicts
scripts/handoff-check.sh --quick
```
