# V0-1 findings: find, write and submit the Label Studio translation field

Card: `docs/voice/tasks/V0-1.md`. Spec sections: 1.1-1.5, 3.1-3.7. Branch `voice/v0-1-lsf-hook-spike`.

**Method.** Every result below was measured on the real annotator, reviewer and super checker screens: the production
build (`npm run build:e2e`, which sets `REACT_APP_VOICE_LAB=1`), the npm package `@heartexlabs/label-studio` 1.4.0 (React
17 inside, antd 4), Chromium driven by Playwright, the API mocked with `e2e/support/mockApi.js` and the translation
fixtures added by this card. "Test" means a case in `e2e/voice-lsf-contract.spec.js` (guards upgrades); "measured" means
a one-off script run against the same build (not committed; the result is recorded here). Nothing was run on a phone or
in a browser other than Chromium.

## Answers to the card's questions

| Question | Answer | Evidence |
|---|---|---|
| Which shapes appear on the annotator screen? | **Shape A** (the input) on a fresh task: `<textarea name="output_text" rows="5" class="ant-input is-search">` inside an antd form item, next to an **Add** button. **Shape B** (the committed line) whenever the annotation has a result (saved draft, returned task, after Add): `<div data-testid="textarea-region"><div class="ant-typography ant-typography-edit-content editing--..." id="TextAreaRegion-<id>"><textarea class="ant-input input--...">`, no `name`, focused on load (`autoFocus`). Both exactly as the spec says. The CSS-module suffixes (`--VOXHQ`) are hashed: never select on them. | test (probe finds `kind=input` / `kind=region`) |
| Is text written with the native value setter plus an `input` event stored by Label Studio and sent? | **Yes, in both shapes.** Shape A: the text is in the `POST /annotation/` body: `result[0] = { from_name: "output_text", to_name: "input_text", type: "textarea", value: { text: ["পরীক্ষা "] }, origin: "manual" }`. Shape B: in the `PATCH /annotation/11/` body (`auto_save` absent, `result[0].value.text[0]` is the new text) provided the line is **focused when written and blurred afterwards**. | tests: shape A, shape B |
| Does the machine-translation pre-fill (TranslationEditing) work? | Yes. The pre-filled text is the field's value; select all (`ControlOrMeta+A`), click the probe button (the textarea keeps its selection while blurred), insert: the POST text equals only the inserted text. An untouched pre-fill is submitted as is. | test; measured |
| Shape B: is blur required? | **Yes.** A committed line keeps typed or inserted text in local React state and hands it to Label Studio on blur. Writing the value and clicking Update with a synthetic click (no blur) sends the **old** text. Writing into a line that is **not focused** and then clicking Update with a real click also sends the old text, and the line reverts to the old text on screen (measured). `insertAt` therefore focuses the element first. A real button click blurs the focused line first, so a person's flow works. | pin test; measured |
| After Add? | The input (shape A) is removed and the committed line (shape B) appears, focused, with the caret at offset **0**. A later insert reaches the PATCH/POST body through shape B after blur. Add via Shift+Enter and via the button behave the same. | test |
| After a task change? | With `localStorage.labelAll = "true"`, Submit does `POST /annotation/`, then `POST /projects/1/next/`, then `navigate("/projects/1/task/6")` **without a reload** (a `window` marker survives). Label Studio is destroyed and re-created: the old textarea is detached (`isConnected === false`), the new one is empty, a new `findTarget` call finds it and the second insert reaches `POST /annotation/` with `task: 6`. Without `labelAll` the page **reloads** after the POST (`window.location.reload()`), so request bodies must be captured in the route handler. | test |
| After a re-render of the host page? | Viewport resize plus opening the Notes panel (React state changes in the Shoonya page) kept the same textarea element and its value; the later Submit still carried the inserted text. Label Studio owns everything below `rootRef`, so host re-renders do not touch it. | measured |
| OCR shortcut trap (spec 1.5)? | **Confirmed on a translation screen.** After a click in a committed line, Shift+F inserts `\footnote{}`, Shift+D `\dropcap{}`, Shift+V `\sqrt{}`. It does **not** fire in shape A (the input is not inside `.ant-typography`). It does not need an OCR project. Pinned by `pin: Shift+F in a committed translation line inserts \footnote{} today`. | pin test |
| Do reviewer and super checker see shape A or B? | **Shape B only**, one committed line: the reviewer screen shows the reviewer's annotation (id 12 in the fixture), the super checker screen the super checker's (id 13); `Alltask` shows shape B too (the last annotation). No shape A on any of them. | pin tests; measured for `Alltask` |
| Does the design (spec 3, DOM overlay) work? | **Yes. No re-plan needed.** Every contract test passes with the overlay approach. | all contract tests |

## Things the spec and the card got wrong, or did not say

1. **Read-only fields are not marked in the DOM.** Spec 3.2 step 4 and the card say Label Studio sets `disabled` when
   the annotation is not editable. In 1.4.0 it does not: the textarea has `disabled=false` and `readOnly=false` when the
   task is under review (the annotator's own annotation shown read-only: only a "Next" button is rendered), for a
   non-annotator role (role 5 on an empty task: shape A present, no Submit button), and on `Alltask`. `findTarget` still
   skips `disabled` and `readOnly` elements (cheap and correct if a later version sets them), but **V1-F1/F6 must decide
   "voice is allowed here" from Shoonya's state, not from the DOM**: the route (annotator only), `disableBtns`/the
   `interfaces` list (no `submit`/`update` means no voice), and the server policy. Whether Label Studio accepts typed or inserted text in those states was not tested; assume it
   does, so dictated text could be put in a field that cannot be saved.
2. **The pin test in the card does not work as written.** "Focus the region textarea, wait 1.2 s, press Shift+F" never
   arms the shortcut: the line is `autoFocus`ed before Shoonya's one-second listener round attaches its focus listeners,
   and `focus()` on an already focused element fires no event. What arms the handler is a **click** (or a focus event
   after a listener round). The test waits for the next listener round (the console line `Setup focus listeners on
   N`), clicks the line, then presses Shift+F inside `expect.poll` (the first press can precede React re-attaching the
   keydown handler and type a plain "F").
3. **Spec 3.2 steps 3 and 4 disagree** about several committed lines ("the focused one, else the last one" against
   "none focused: no target"). `findTarget` follows the safer step 4: with more than one enabled line it returns the
   focused one, else `null`.
4. **The caret is at offset 0 in a committed line** that was just loaded or created by Add (autofocus puts it before the
   text). Spec 2.5 says "insert at the caret": an untouched line would get the dictation **in front of** the existing
   text. V1-F1 should treat "no caret movement since focus" in a non-empty line as "append at the end" (or record the
   anchor only after a real selection change).
5. **Shoonya's 30-second autosave sends stale text while a committed line has focus** (measured: Insert, stay in the
   line, the autosave PATCH has `auto_save: true` and the old text; after a blur the next autosave carried the new
   text). Spec 2.5 returns focus to the box after Insert, so the draft is not in the saved annotation until the next
   blur or submit. Not a data-loss path (Submit blurs), but the "Recent dictations" list (spec 2.4) must not assume the
   annotation already holds inserted text.
6. **The lab flag cannot be an imported constant.** Create React App only folds `process.env.REACT_APP_*` that are
   defined at build time. With the flag undefined and `if (VOICE_LAB)` using a constant imported from `flags.js`, the
   whole probe stayed in the production bundle (verified by `grep`). Fix in this PR: `.env` defines
   `REACT_APP_VOICE_LAB=0`, `build:e2e` sets `1`, and the mount site compares the literal `process.env.REACT_APP_VOICE_LAB`.
   `scripts/check-voice-lab.js` (CI: `--present` on the e2e build, `--absent` on `npm run build`) proves the production
   bundle has none of the lab strings. The inert `<div data-voice-scope>` wrapper stays in every build on purpose
   (spec 3.4 needs it).
7. **Selectors.** Label Studio's Submit and Update buttons both have `aria-label="submit"`; use
   `getByRole("button", { name: "submit" })`. Hashed CSS-module classes (`input--VOXHQ`, `row--zlvG1`) are not stable.
8. **The default mock user cannot annotate.** `mockApi` serves `role: 5`, for which `filterAnnotations` makes the screen
   read-only (no Submit). The translation fixtures use `ANNOTATOR` (role 1) and override `GET /users/account/me/fetch/`.
9. **Ctrl+Enter does not submit from inside either textarea** (keymaster input scope), as spec 1.5 says; measured in both
   shapes (no request sent).
10. **Observation, not in scope:** while a committed line has focus, Shoonya's handler `console.log`s every key
    pressed (`Key pressed: <key> ...`) in production builds, so typed characters appear in the browser console. A privacy
    smell for voice-adjacent work; recorded for the known-issues list. A second observation (seen once, from reading the code and one run): the blur
    handler clears its flag 150 ms later without re-checking focus, so blur then focus within 150 ms left the OCR
    shortcut disarmed.
11. **360 px.** At a Pixel 7 viewport of 360 x 740 the shape A textarea is 127 px wide and starts at y = 615 (below the
    fold), inside Label Studio's own grid (spec 2.13 already calls this phase 4-5 work). The contract spec was **not**
    made to pass on the `mobile` project (the probe tests time out at that size, not investigated); it is excluded there
    in `playwright.config.js` as the card says ("desktop project"). Phone behaviour of the hook is therefore **not
    proven**: V1-F6's 360 px layout test and V0-2's device run cover it.

## What the tests prove (`e2e/voice-lsf-contract.spec.js`, project `desktop`)

| Test | Result |
|---|---|
| shape A: inserted text is in the POST body | pass |
| shape A with a machine-translation pre-fill: select all and replace | pass |
| shape B: inserted text is in the PATCH body | pass |
| after Add the probe finds the committed line (and the text reaches the POST) | pass |
| after a task change the probe finds the new field (no reload; second POST for task 6) | pass |
| the probe is also on `window` for scripts | pass |
| pin: Shift+F in a committed translation line inserts `\footnote{}` today | pass (commit `test(V0-1): pin ...`) |
| pin: the committed line is saved on blur only | pass |
| pin: reviewer and super checker screens show shape B (2 tests) | pass |

Counts: Jest 512 tests in 28 suites before, 534 in 30 after (+22: `target.test.js` 14, `insert.test.js` 8). Playwright
`desktop` 82 before (one skipped), 92 after (+10); `mobile` 61 (unchanged, 30 skipped as before); `csp` 30 (unchanged).

## Corrections to spec section 12

| Item | Answer |
|---|---|
| The native-setter insert reaching Label Studio's store and the annotation POST/PATCH at runtime | **Answered: yes**, both shapes (with focus and blur for shape B) |
| The OCR formula handler firing in translation shape-B textareas | **Answered: yes**, after a click; not in shape A |
| LS marking read-only fields with `disabled` (spec 3.2 step 4 assumption) | **Wrong in 1.4.0**: see item 1 above |
| LS tip still marking committed lines with `data-testid="textarea-region"` | open (upgrade path); the contract spec guards it |

## How to see it

`REACT_APP_VOICE_LAB=1 npm start`, open any translation task: a "Voice spike" strip above Label Studio. "Find field"
outlines the box for two seconds and prints its kind; "Insert test text" writes "পরীক্ষা" at the caret. Run the guard:
`npm run build:e2e && npx playwright test e2e/voice-lsf-contract.spec.js --project=desktop`.
