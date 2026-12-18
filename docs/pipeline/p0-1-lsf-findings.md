# P0-1 findings: generated annotation forms in the vendored Label Studio 1.4.0

Spike, 2026-12-18. Status: measured, not a feature. The code is test-only (`e2e/customSchema.spec.js`,
`e2e/customSchema.csp.spec.js`, `e2e/support/customSchemaFixtures.js`); no application file changed.

## Method

- The real annotation screens of the production build (`npm run build:e2e`), `@heartexlabs/label-studio` 1.4.0 (the
  npm build, the `LabelStudio2` path used for every non-OCR type), driven by Playwright 1.66.0 with Chromium 160.0.8195.19
  on an Apple M-series Mac (macOS 27.2). The API is mocked; the project type is named `CustomAnnotation` in the fixture
  only (no frontend list knows it).
- Hand-written label configs in the style of the planned server-side generator (design spec B.4): `KEEP_DROP_XML`,
  `TRANSLATION_XML`, `SPANS_XML`, plus a probe config and a boolean-alias config. The same strings were passed to the
  backend's `projects.label_config_policy.check_label_config` and `label_studio.core.label_config.validate_label_config`
  on the throwaway test stack (Python 3.7 image).
- The signed-in user of the mock must have role 1 (annotator): with role 4, 5 or 6 the screens open read-only and show
  no Submit button (`filterAnnotations` in `LSF.jsx`); the shared `lsfFixtures.js` user has role 5, so the existing XSS
  specs never see the controls.
- Each row below was run as a Playwright test; where the build differs from the spec, the test was first committed
  asserting the spec (red) and then rewritten to pin the observed behaviour with a `// FINDING:` comment.
- Results: `customSchema.spec.js` 29 tests green on the desktop project; `customSchemaCsp.spec.js` 1 test green under
  the enforced Content-Security-Policy; the whole e2e suite 203 tests (was 173): 172 passed, 31 skipped (the skips
  are the existing ones), none failed.

## The card's table

| Row | Result | Evidence and consequence |
|---|---|---|
| Keep/drop renders every control in the annotator screen | **confirmed** | Headers, `Keep`/`Drop` radios (inline), the five-level scale, the comment box with an "Add" button; the reasons view is hidden at first (`display: none`, the headings stay in the DOM: assert `toBeHidden`, never `toHaveCount(0)`). Screenshot `keep-drop-form` in the Playwright report. |
| Hotkey `d` selects Drop and reveals the reasons | **confirmed** | With focus on the page body, `d` checks Drop and the reasons appear; `k` flips back and hides them. |
| Hotkeys do not fire while typing in a text box | **confirmed** | Typing `kd 5 Fish Dog Van` in the comment box writes the text and changes no choice (also not the digit hotkeys, and not the capital F, D, V that the OCR shortcut handler in `LSF.jsx:1124-1180` watches: it only acts on `.ant-typography` or contenteditable elements, not on a `textarea`). Typing `c e w 1 2` in the pre-filled corrected-translation box does not change the choice or hide the box. |
| A required question inside a hidden view does not block submit | **confirmed** | Keep + Submit posts; the body holds only `q_decision`. |
| A visible required question blocks submit with its message | **confirmed** | Submit with nothing chosen: a modal "Warning" with exactly the `requiredMessage` ("Please answer: Keep this document?") and an OK button; nothing posted. Drop with no reason: "Please answer: Why drop it?". After a reason is ticked the POST goes. The message is a modal, so a test must click OK before anything else. |
| The result carries option codes, not labels | **confirmed** | `{"from_name":"q_decision","to_name":"f_text","type":"choices","value":{"choices":["keep"]}}`; the scale gives `["4"]`. Each item also has an `id` and `origin: "manual"`; no label text appears in the result. |
| Answers of a question hidden again stay in the result | **confirmed (they stay)** | Drop, two reasons, back to Keep, Submit: the body has `q_decision: ["keep"]` and `q_drop_reasons: ["spam_ads","wrong_language"]`. The server strip in P3-1 is required. |
| The pre-filled translation is editable and saved | **confirmed** | With `value="$f_translation"` the box shows the translation; after editing, `q_corrected.value.text` is `["<edited text>"]`. |
| A hidden pre-filled text box: is it in the result? | **yes, it is** | Choosing `correct` (view hidden) and submitting still posts `q_corrected` with the untouched pre-fill. P3-1 must remove it (its view is hidden) and the normaliser must not read it as an answer. |
| Stars rating gives an integer | **confirmed** | Fourth star: `{"type":"rating","value":{"rating":4}}`. |
| Span offsets | **refuted** | See "Span offsets" below: the result holds CODE POINT offsets, not UTF-16 units. |
| Hostile document is shown as text | **confirmed, with one exception** | No `window.__pwned`, no `a`, `img`, `script`, `iframe` or `svg` element inside the LS text region, `<img ...>` and `<a href="javascript:...">` are visible as literal text, the literal `$f_url` stays literal (task data is not substituted again), the bidi override is kept. **Exception:** `<script ...>...</script>` and `<iframe ...>` are replaced by the text `<ls-stub></ls-stub>` before display (see below). A URL metadata value `javascript:window.__pwned=1` in a Header is text, not a link. 50,000 characters: page start to text shown 485 ms. |
| The review screen shows the annotator's answers | **confirmed** | `/#/projects/1/review/5` (role 2, the reviewer's own annotation empty, the annotator's result with codes): Drop selected, two reasons ticked, scale 2 selected. The super checker (`/SuperChecker/5`, role 3) and all-tasks (`/Alltask/5`, role 5) screens show the same saved answers. Screenshot `review-form`. |
| 360 px: no horizontal scroll in the form area | **confirmed** | At 360 px the form container has scrollWidth 333 = clientWidth 333 and the document 360 = 360. Screenshot `form-360`. |

## Probes from the spec's trap list

| Trap | Result | Consequence |
|---|---|---|
| `$name` substitution inside labels | **confirmed** | `<Choice value="Pay $f_url now">` renders "Pay https://example.invalid/x now": task data leaks into option labels. Spec B.3 rule 2 (refuse `$` in owner strings) stays. |
| Attribute value exactly `true` / `false` | **confirmed, worse than the spec says** | `<Choice alias="true">` (and `"false"`) does not just break one control: the whole form fails to render (MST error "No matching type for union (string \| null?)"), the screen shows no question and no Submit button. `value="true"` on a `Choice` is fine (the `value` attribute is exempt). The backend's `validate_label_config` and the policy both ACCEPT `alias="true"`, so the generator's own validator (spec B.3 rule 3) is the only guard. Add a test that feeds `true`/`false` as codes. |
| Answers to hidden questions stay in the result | **confirmed** | see table above. |
| No max-length attribute | **confirmed** | `maxlength`/`maxLength` on a `TextArea` never reaches the DOM; 16 characters are accepted with `maxlength="5"`. Length is a server check (spec B.7). |
| Span offsets in UTF-16 units | **refuted** | code points, below. |
| Conditional views with required questions | **confirmed** | required inside a hidden view is skipped; inside a visible view it blocks. |
| Alias matching in conditions | **confirmed, plus the label also matches** | `whenChoiceValue="by_code"` matches the alias; `whenChoiceValue="Show by label"` also matches the displayed value. A condition code that equals another option's label would match by accident: the validator must refuse an option label equal to a different option's code in the same question (spec B.5 only refuses a label equal to another label). |
| Hotkeys while typing | **confirmed (do not fire)** | see above. |
| Render time for 20,000 characters | **fast** | Three runs per size, Chromium on the Mac, ranges, page start to full text shown: 100 characters 423-439 ms, 5,000 428 ms, **20,000 characters 421 ms**, 50,000 characters 435-447 ms, 100,000 characters 481-489 ms (the app's boot is about 420 ms of that). Main-thread long tasks add about 60 ms at 50,000 and 105 ms at 100,000 characters. With the CPU throttled 6x (a rough phone model): 100 characters 2.11 s, 20,000 characters 2.23-2.29 s, 100,000 characters 2.64-2.65 s; ticking a choice then takes 345 ms at 100,000 characters (90 ms at 100). `max_display_chars` default 20,000 is comfortable. |

## Findings that change the spec

1. **Span offsets are code points** (result `value.start`/`end` on `Labels` over a `Text` with the default
   granularity). Fixture: `"😀 👨‍👩‍👧 hello world again"`, selecting `world`: result `start: 14, end: 19, text: "world"`;
   UTF-16 indices would be 18 and 23 (`"world"` after a one-unit-pair emoji and a ZWJ family sequence of five code
   points). `[...text].slice(14, 19)` gives `world`. Bengali text with a ZWJ conjunct and a Latin-script line give the same
   result (all BMP, no difference). Spec B.2 (`span_labels` normalised value), B.4 (`span_labels` row) and B.7 rule 3
   ("span offsets are converted from UTF-16 code units to code points") must say: offsets are already code points; do NOT
   convert; check `record_text[start:end] == value.text` instead. `granularity="word"` on the `Text` gives the same
   offsets (start 14, end 19) as the default `symbol`.
2. **`<script>` and `<iframe>` in a Text value are replaced by `<ls-stub></ls-stub>`** before display
   (`lsf:tags/object/RichText/model.js`, `setRemoteValue`: `/<script\b.*?<\/script>/g` and `/<iframe\b.*?(?:\/>|<\/iframe>)/g`,
   single line only because `.` does not match a newline). The replacement is displayed as plain text, so it is
   harmless, but the annotator and the offsets see a different string than the record holds. For a `span_labels`
   target the normaliser must apply the same replacement to the record's field before checking or slicing offsets, or
   refuse spans on records that contain `<script`/`<iframe`; for display-only fields nothing needs to change (note it in the
   builder help).
3. **Alias `true`/`false` blanks the whole form**, not only the control. The generator's string rules (B.3 rule 3)
   must be tested for codes AND for the `value` of options that are used as codes elsewhere; the backend validators do
   not catch it.
4. **Auto-numbered hotkeys.** Every `Choice` without a `hotkey` gets a number hotkey from LS in document order,
   including choices inside a hidden View: in the keep/drop form the four reasons (hidden) took 1-4 and the quality scale
   5-9 (visible as `[5]`..`[9]`). Pressing `1` while Keep is chosen ticks the hidden "Spam or advertising" and the
   result carries it. Consequences: (a) the server must strip answers to hidden questions anyway (P3-1, confirmed
   necessary); (b) the builder cannot promise "no hotkey, no key binding"; (c) a schema hotkey from `0-9` can collide
   with an auto number. Not found out: whether any attribute turns the automatic numbers off (P1-2 should try
   `hotkey=""` and decide; until then the builder should offer letters and warn about digits).
5. **A TextArea takes the pending text at Submit.** Typing into the comment box and pressing Submit without "Add" still
   posts the text (`q_note: {"text": ["typed, not added"]}`); the spec needs no "press Add" instruction.
6. **Backend checks pass.** `KEEP_DROP_XML`, `TRANSLATION_XML`, `SPANS_XML` and the probe config pass both
   `check_label_config` and `validate_label_config`; `parse_config` returns the expected control names (`q_decision`,
   `q_drop_reasons`, `q_quality`, `q_note`; `q_is_correct`, `q_adequacy`, `q_fluency`, `q_corrected`, `q_error_types`;
   `q_entities`, `q_count`). The one config that is broken in the browser (`alias="true"`) also passes them.
7. **Under the enforced Content-Security-Policy** (production build behind `script-src 'self'`) the keep/drop form with a
   hostile 50,000-character document, a hotkey, a conditional view and a submit shows no violation, no console CSP error
   and no page error.

## For the next cards

- P1-2 (generator): `Text` is safe for hostile documents; labels may not contain `$`, nor a code/alias equal to `true`/`false`;
  conditions must use codes and the validator must refuse a label equal to a sibling's code; one `View` per question works
  at 360 px.
- P3-1 (result checks): answers to hidden questions and the pre-filled hidden TextArea are in the result and must be
  stripped; a required question that is hidden is skipped by LS but the server must still ignore it.
- P3-2 (refusal display): LS warns about required questions itself, in a modal; that wording is the `requiredMessage`.
- Normaliser (P3-3): span offsets are code points (no conversion); stub replacement for span targets.
- Tests of any LS screen need a role-1 user in the mock (role 5 is read-only).

## Reproduce

Always with `CI=1`: without it Playwright reuses whatever already listens on ports 4173/4174 (another session's build) instead of serving this one.

```
npm run build:e2e
CI=1 npx playwright test e2e/customSchema.spec.js --project=desktop
CI=1 npx playwright test --project=csp
npx playwright show-report        # screenshots: keep-drop-form, review-form, form-360
```

## Limits of the timing assertions

The measured render times are in the table above; the assertions in `e2e/customSchema.spec.js` are looser on purpose: the 50,000-character
document must show its text within 10 s (the card wanted under 3 s on CI; the bound is loose so the spec does not flake on a slow runner) and a 20,000-character document may cost at most 3 s more than a one-line one.
