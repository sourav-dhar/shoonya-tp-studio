# Session 2026-12-22 fix-schema-builder-flaky: form builder tests timed out in master CI

| | |
|---|---|
| Task | `fix-schema-builder-flaky` (no card: follow-up to P2-1b) |
| Task plan | none |
| Branch | `fix/schema-builder-flaky-tests` at `2c9929dd` |
| PR | `#55` |
| State at the end | `in-review` |
| Models | Sonnet |

## Done

- `2c9929dd` `test(fix-schema-builder-flaky): make the form builder tests fast enough for a loaded runner`

## Tests

- Jest: 25 -> 27 in `SchemaBuilder.test.jsx`.
- Characterization tests changed (with `Characterization-change:` lines): none.
- Baselines changed: none.
- Last local run of each layer: that file with coverage pass (13 s, was 62.5 s); lint 0 regressions.

## Decisions and findings

- Queries by role over a whole MUI form are what is slow in jsdom (style resolution). Find by text and label in large screens and check roles once on a small one.
- New traps or issues: none.

## Left to do

1. Owner's go to merge.

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/schema-builder-flaky-tests
```

## Memory pointer

Changed: no.
