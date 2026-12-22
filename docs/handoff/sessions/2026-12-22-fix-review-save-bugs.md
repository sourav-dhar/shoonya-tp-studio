# Session 2026-12-22 fix-review-save-bugs: saves on the review and super check screens

| | |
|---|---|
| Task | `fix-review-save-bugs` (outside the phase 3 cards) |
| Task plan | none: a defect fix |
| Branch | `fix/review-save-bugs` |
| PR | `#51` |
| State at the end | `in-review` |
| Models | work and review Sonnet |

## Done

- `fix:` review and super check Skip keeps the answers and saves the notes; refused saves are shown and stop the move to
  the next task; auto-save is back on for the next task and writes nothing while it loads; review and super check
  auto-save leave unshowable and finished rows alone; Draft refuses a row submitted elsewhere; audio review Draft saves
- `fix:` the next task no longer inherits the last task's language and OCR domain
- `fix:` (from review) Draft sends what was on screen at the click; Next then Back auto-saves nothing
- `fix:` (from the review of #51) no auto-save after the last task or before the notes box is filled; a reopened
  skipped or sent back review row keeps its own answers

## Tests

- Added: Jest in `annotationSave.test.js` and `LSFAPI.test.js`; Playwright `desktop` spec `e2e/annotationReview.spec.js`; counts are not committed (3.0-10c).
- Characterization tests changed: none.
- Baselines changed: none.
- Last local run of each layer: unit pass, lint pass, script tests pass, mocked e2e pass, visual not run, real not run.

## Decisions and findings

- Decisions: none.
- New traps or issues: `K-fix-review-save-bugs-1` to `-4`. `K-fix-annotation-loss-3` resolved, `-5` narrowed.
- Found while testing and fixed: auto-save while the next task loaded stored an empty note over the last task's notes
  (all three task screens, live before this change).

## Left to do

1. Review and merge the pull request.
2. Owner: count the rows Skip damaged (`K-fix-review-save-bugs-1`).

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/review-save-bugs
scripts/handoff-check.sh
```

## Memory pointer

Changed: no.
