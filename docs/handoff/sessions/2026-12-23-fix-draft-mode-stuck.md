# Session 2026-12-23 fix-draft-mode-stuck: stuck draft mode, super check direct load, silent all-tasks update

| | |
|---|---|
| Task | `fix-draft-mode-stuck` (no card: three bugs given by the owner) |
| Task plan | none |
| Branch | `fix/draft-mode-stuck` |
| PR | see `status/fix-draft-mode-stuck.md` |
| State at the end | `in-review` |
| Models | execution Sonnet 5.6; review Sonnet high |

## Done

- `953870ac` `test(fix-draft-mode-stuck): stuck draft status, super check direct load, all-tasks saves (failing)`
- `36fcf799` `fix(fix-draft-mode-stuck): the draft status lasts for one press (K-p3-2a-1)`
- `a68bc0d2` `fix(fix-draft-mode-stuck): super check screens read the revision limit of the project on screen`
- `7170ebfd` `fix(fix-draft-mode-stuck): all-tasks screen reads the answer to an update; custom forms are not box-checked`
- `5b46864e` `fix(fix-draft-mode-stuck): review findings: a skipped row's update keeps the answers; the project type is the task's`

## Tests

- Added: 5 Jest (`src/utils/revisionLimit.test.js`), 19 Playwright (`desktop`; 16 of them failed before their fix).
- Characterization tests changed (with `Characterization-change:` lines): none. `e2e/support/annotationScreen.js` takes a new `stored` option.
- Baselines changed: none.

## Decisions and findings

- Decisions: none.
- New traps or issues: `K-fix-draft-mode-stuck-1` to `-3`. Changed: `K-p3-2a-1` resolved.
- Trap for specs: Label Studio's "Submit annotation" key is `ControlOrMeta+Enter`, and it does not listen while an input has the focus.

## Left to do

1. Owner go, then merge and release.

## Resume with

```bash
cd <repo>
git fetch origin && git checkout fix/draft-mode-stuck
scripts/handoff-check.sh
npm run build:e2e && npx playwright test e2e/annotationDraftMode.spec.js e2e/annotationSuperCheckLoad.spec.js e2e/annotationAllTasksSave.spec.js
```

## Memory pointer

Changed: no.
