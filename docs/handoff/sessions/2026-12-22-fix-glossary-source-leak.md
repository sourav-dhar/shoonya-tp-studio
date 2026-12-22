# Session 2026-12-22 fix-glossary-source-leak: task screens sent source text to AI4Bharat's glossary service

| | |
|---|---|
| Task | `fix-glossary-source-leak` (no card: privacy follow-up) |
| Task plan | none |
| Branch | `fix/glossary-source-text-leak` |
| PR | `#56` |
| State at the end | `in-review` |
| Models | Sonnet |

## Done

- `03e4b382` `test(fix-glossary-source-leak): a task screen sends nothing to the glossary service`
- `9e769201` `fix(fix-glossary-source-leak): stop sending task text to AI4Bharat's glossary service`
- `5a37b943` `docs(fix-glossary-source-leak): the glossary is off, and why`
- `630b0cc4` merge of `origin/master` (PRs 54 and 55)
- `ac97cd06` `docs(fix-glossary-source-leak): drop statements that are no longer true`
- `0022899f` `test(fix-glossary-source-leak): review findings on the privacy guard`
- `685334e3` `fix(fix-glossary-source-leak): close the ways around the privacy guard`

## Tests

- Added: 6 Jest tests, 3 Playwright on the task screens (`desktop`), 1 in `privacy.spec.js` (`desktop`, `mobile`).
- Characterization tests changed: `privacyGuard.test.js` (the glossary domain list is now blocked).
- Baselines changed: none.
- Last local run of each layer: unit pass (1468), lint 0 regressions, mocked e2e pass (353, 31 skipped), scripts pass.

## Decisions and findings

- Decisions: `P-fix-glossary-source-leak-1`.
- New traps or issues: `K-fix-glossary-source-leak-1`.

## Left to do

1. Owner's go to merge.

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/glossary-source-text-leak
```

## Memory pointer

Changed: no.
