# Session 2026-12-22 fix-glossary-source-leak: task screens sent source text to AI4Bharat's glossary service

| | |
|---|---|
| Task | `fix-glossary-source-leak` (no card: privacy follow-up) |
| Task plan | none |
| Branch | `fix/glossary-source-text-leak` at `5a37b943` plus this note |
| PR | `#56` |
| State at the end | `in-review` |
| Models | Sonnet |

## Done

- `03e4b382` `test(fix-glossary-source-leak): a task screen sends nothing to the glossary service`
- `9e769201` `fix(fix-glossary-source-leak): stop sending task text to AI4Bharat's glossary service`
- `5a37b943` `docs(fix-glossary-source-leak): the glossary is off, and why`

## Tests

- Added: 1 Jest test, 3 Playwright (`desktop`).
- Characterization tests changed: `privacyGuard.test.js` (the glossary domain list is now blocked).
- Baselines changed: none.
- Last local run of each layer: unit pass (1270), lint 0 regressions, mocked e2e pass (320, 31 skipped), scripts pass.

## Decisions and findings

- Decisions: `P-fix-glossary-source-leak-1`.
- New traps or issues: `K-fix-glossary-source-leak-1`.

## Left to do

1. Owner's go to merge. `FORK_NOTES.md` and `README.md` conflict with PR 54 (resolution in the body of PR 56).

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/glossary-source-text-leak
```

## Memory pointer

Changed: no.
