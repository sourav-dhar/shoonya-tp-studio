# Session <YYYY-MM-DD> <task id>: <task title>

Copy this file to `docs/handoff/sessions/<YYYY-MM-DD>-<task-id>.md` at the end of every session, finished or not.
Keep it short and exact: the next session starts from this note and the status table, not from a chat.

| | |
|---|---|
| Task | `<task id>` (card: `docs/superpowers/plans/phase3/stage-<x>.md`) |
| Task plan | `docs/superpowers/plans/phase3/tasks/<task-id>.md` |
| Branch | `phase3/<task-id>-<slug>` at `<short sha>` |
| PR | `#<n>` or "not opened" |
| State at the end | `in-progress` / `in-review` / `merged` / `blocked` (same as `status/<task id>.md`) |
| Models | controller `<model>`; planning Opus high; review and execution Sonnet high |

## Done

- `<short sha>` `<commit subject>` (one line per commit, in order)

## Tests

- Added: `<n>` Jest, `<n>` Playwright (`desktop`/`mobile`/`visual-*`/`real`); counts in the `unit` / `e2e-mocked` summaries (`base` -> `measured`): `<…>`.
- Characterization tests changed (with `Characterization-change:` lines): `<list or "none">`.
- Baselines changed: visual `<view ids>`; axe and layout entries removed `<keys>`.
- Last local run of each layer: unit `<pass/fail>`, lint `<…>`, mocked e2e `<…>`, visual `<…>`, real `<…>`.

## Decisions and findings

- Decisions (files `docs/handoff/decisions/<id>.md`, made with `npm run handoff:new`): `<ids, one line each>`; owner decisions asked or answered (D ids, with the answer and date; an answer to a legacy `D<n>` is an overlay file `decisions/D<n>.md`): `<…>`.
- New traps or issues (files `docs/handoff/issues/<id>.md`): `<ids>`. Overlays of legacy rows: `<ids or "none">`.

## Left to do

1. `<next concrete step>`

## Resume with

```bash
cd <repo>
git fetch origin && git checkout phase3/<task-id>-<slug>
scripts/handoff-check.sh
<the exact next command>
```

## Memory pointer

Changed: yes/no (if yes, the new text is in `docs/handoff/CLAUDE-MEMORY-POINTER.md`).
