# Session 2026-12-22 phonetic-typing: in-browser phonetic typing for the translation boxes

| | |
|---|---|
| Task | `phonetic-typing` (owner request, no card) |
| Branch | `feat/phonetic-typing`, on `master` with #51 and #53 |
| PR | `#54` |
| State at the end | `in-review` |
| Models | execution and review Sonnet |

## Done

- Engine (`src/utils/phonetic/`): `candidates(word, {previous, k})` per script, Avro (vendored, MPL 1.1) for Bengali,
  our own table for Devanagari, one controller for React fields and Label Studio's.
- Toolbar, scope and input (`src/ui/pages/component/phonetic/`); the nine places that used
  `@ai4bharat/indic-transliterate`, and the annotator, review and super check screens.
- One independent review round; its findings are fixed with tests (history over another record or a deletion, `$$$`,
  tags and maths, switching swapping the box, Label Studio's label filter, the transcription screens' own textareas).
- Pull request review: scripted rewrites emptied the browser's undo history (a selection typed over could not be got
  back). Rewrites now use the editing command (`annotationPhoneticUndo.spec.js`). Also: more maths, addresses, OCR
  capitals, spell checking off.

## Tests

- Jest: new suites under `src/utils/phonetic/` and `src/ui/pages/component/phonetic/`.
- Playwright: `annotationPhonetic`, `annotationPhoneticAudio` (desktop), `phoneticTyping` (desktop and mobile).
- Changed: `csp.spec.js` (the transliteration page now asks for nothing), `support/annotationScreen.js` (the project's
  language is Kokborok, as its task data says), `customSchema.spec.js` (English target for its hotkey tests).
- Bundle: the main script got smaller (the library left it); the rules are their own chunks.

## Decisions and findings

- `P-phonetic-typing-1`; issues `K-phonetic-typing-1` (360 px covered buttons), `-2` (native speakers, real phones).

## Left to do

1. CI: `SchemaBuilder.test.jsx` (from #53) can exceed its 30 s limit under coverage; `master` failed on it at the
   #51 merge.
2. Owner: close #4 as superseded; try a real Android and iOS keyboard on the preview.
3. A later task may drop `@ai4bharat/indic-transliterate` from `package.json`.

## Resume with

```bash
cd <repo>
git fetch origin && git checkout feat/phonetic-typing
scripts/handoff-check.sh
```

## Memory pointer

Changed: no.
