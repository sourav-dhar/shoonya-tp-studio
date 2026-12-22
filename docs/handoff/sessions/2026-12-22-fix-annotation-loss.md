# Session 2026-12-22 fix-annotation-loss: two data-loss bugs on the Label Studio task screens

| | |
|---|---|
| Task | `fix-annotation-loss` (outside the phase 3 cards) |
| Task plan | none: a defect fix |
| Branch | `fix/annotation-data-loss` |
| PR | see `status/fix-annotation-loss.md` |
| State at the end | `in-review` |
| Models | work and review Sonnet |

## Done

- `test(annotation-save)`: phone project skips the screen specs; pins of the written row and of predictions
- `fix:` annotator saves write the row Label Studio was given; Shift+D, V, F type capitals outside OCR; all-tasks screen
  Skip, Update and Delete; text boxes keep every entry; auto-save leaves predictions and unshowable answers alone

## Tests

- Added: Jest in `annotationSave.test.js`; Playwright `desktop` specs `e2e/annotation*.spec.js`; counts are not committed (3.0-10c).
- Characterization tests changed: none.
- Baselines changed: none.
- Last local run of each layer: unit pass, lint pass, mocked e2e pass, visual not run, real not run.

## Decisions and findings

- Decisions: none.
- New traps or issues: `K-fix-annotation-loss-1` to `-5`.

## Left to do

1. Review and merge the pull request.
2. Owner: count the stored formula marks on the server (`K-fix-annotation-loss-1`).

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/annotation-data-loss
scripts/handoff-check.sh
```

## Memory pointer

Changed: no.
