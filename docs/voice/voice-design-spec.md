# `/voice` dictation: design spec

Status: draft for the owner's review, 2026-12-18. Written by the planning session (Opus, extra-high effort). Applies to
the frontend `shoonya-tp-studio` and the backend `shoonya-tp-core`. This file will be committed to public repositories:
it holds no secrets, server addresses, host names or e-mail addresses (those stay in `PRIVATE-HANDOFF.md`, outside git).

**Owner's request (intent):** typing `/voice` in the translation box starts dictation, like in Claude or ChatGPT, because
writing line by line is troublesome. First AI feature. High accuracy and speed, dialect support (dialects are dictated by
their speakers; standard Bengali ASR is only a scaffold for them), mobile friendly.

**What this was checked against.** Frontend `master` at `c7750a4d`. Backend `origin/master` at `f78673c2` plus the two
open branches `security/wave-6` (`95f232be`) and `feature/bengali-dialect-languages` (`d00ba8d3`). The Label Studio
frontend that actually renders the translation screens is the npm package `@heartexlabs/label-studio` 1.4.0; its source
was read from the package's own source map (`node_modules/@heartexlabs/label-studio/build/static/js/main.js.map`).
Research inputs: `ai-features-research.md` (sections 3, 7, 12, 13), `ai-annotation-vendors-research.md` (sections 1.7,
3.3-3.6, 4.3-4.4), `ai-annotation-opensource-deep-dive.md` (sections 2.2, 4.1, 5, 8, 9).

Tags: **[V]** verified by reading the named file or source in this session; **[R]** reported by the research files;
**[U]** not verified, with the card that verifies it.

---

## 0. Decisions at a glance

| # | Topic | Decision | Why (short) |
|---|---|---|---|
| 1 | Where dictated text goes | A **pending draft outside Label Studio** (a card we render); it enters the LS field only on **Insert** | LS submits whatever is in its field (`beforeSend`), Shoonya autosaves committed lines every 30 s; a draft written into the field would be saved as if typed (1.4) |
| 2 | Hook | **DOM overlay, no LS patch**: our React layer sits next to the LS root, listens by event delegation on a wrapper, finds the field by stable attributes, writes through the native value setter plus an `input` event | Works with the npm LSF 1.4.0 build (bundled React 17, antd 4) without touching `node_modules`; contract test guards upgrades (3) |
| 3 | Entry points | **Mic button** (primary, always visible, phone-first) **and** `/voice` typed at the start of a line or after a space (desktop accelerator); a one-item slash menu appears on `/v` | Typing `/` on Bengali phone keyboards needs the symbol layer [R]; the owner asked for `/voice` |
| 4 | Policy per target language | Bengali, Hindi, English: **dictate** (speech to text draft). Seven Bengali dialects, Kokborok and the other Tripura languages: **record and attach** (no text in V1; a collapsed standard-Bengali hint is an opt-in V2 item) | Standard-Bengali ASR on dialects is 65-110% WER and pulls spellings toward standard [R 12.4] |
| 5 | Engines | Swappable `DictationEngine` interface. V1: browser **Web Speech** (Chrome desktop and Android) plus a **record-only** engine; V2: **server engine** behind `assist/voice` with pluggable backends, **default off** | Ships with zero new server dependency; server ASR on the 8 GB box is weak for Bengali and memory-tight [R 3.2, 13.1] |
| 6 | Audio | **Always record in parallel** (MediaRecorder) when the person consents; upload each clip; keep it linked to the **final approved text** (append-only link history) | Builds the audio+text flywheel for dialect and Kokborok ASR [R 3.6, vendors 3.6] |
| 7 | Data model | New Django app `assist`: 7 new tables, **no change to existing tables**; suggestions and events immutable/append-only; integer primary keys | Additive migrations on Postgres 11 with live data; fits `ScopedViewSetMixin` and the route sweep unchanged (5.2) |
| 8 | Storage | Local Docker volume (not public, not served by Caddy), quota and free-space guard, encrypted off-box copy | No media volume exists today; audio at 24 kbps Opus is about 11 MB per hour (5.7) |
| 9 | Consent | One-time consent screen with three separate switches (keep audio, browser speech service, training use); per-person withdrawal; Web Speech disclosed as sending voice to the browser vendor | Voice is personal data; Chrome's recognizer is server-based [R MDN] |
| 10 | Measurement | Event log (shown, inserted, edited, discarded, undone), edit distance draft-to-final, `voice_ms`, and a **10% hold-out** of (annotator, task) pairs during a 4-week window | Without a hold-out, self-selection (voice used on long passages) hides the effect; Potato's design [R deep-dive 2.3] |
| 11 | Rollout | Server kill switch `VOICE_ENABLED`, per-project setting (default **off**), per-person consent; staged: owner pilot, 3-5 Bengali translators, then all | Rollback without a deploy |

---

## 1. What the code says (facts that shape the design)

### 1.1 Which Label Studio renders the translation box [V]

- `src/ui/pages/container/Label-Studio/LSF.jsx:331` (annotator), `ReviewLSF.jsx:377`, `SuperCheckerLSF.jsx:300`,
  `AllTaskLSF.jsx:178`: `projectType.includes("OCR") ? LabelStudio1 : LabelStudio2`. `LabelStudio1` is the vendored
  build in `lsf-build/`; **`LabelStudio2` is the npm package `@heartexlabs/label-studio` 1.4.0**, used by every
  translation project. The npm build bundles its own **React 17.0.2** and **antd 4** (source map: `react-dom/cjs/
  react-dom.production.min.js`, `antd/es/input/TextArea.js`; bundle string `version:"17.0.2"`).
- LS is constructed per task with `new LabelStudio.current(rootRef.current, {...})` (`LSF.jsx:398`) into
  `<div className="label-studio-root" ref={rootRef}>` inside a MUI `Box` (`LSF.jsx:1572-1580`). It is destroyed and
  re-created when the task changes (`LSF.jsx:395-397`).

### 1.2 Project types that have a translation text box [V]

From `backend/projects/project_registry.yaml` and `backend/projects/label_studio_jsx_files/`:

| Project type | Config file | TextArea | Pre-filled | V1 scope |
|---|---|---|---|---|
| `MonolingualTranslation` | `translation/monolingual_translation.jsx` | `name="output_text"`, `rows="5"`, `transcription="true"`, `showSubmitButton="true"`, `maxSubmissions="1"`, `editable="false"` | no | **yes** |
| `TranslationEditing` | `translation/translation_editing.jsx` | same, `value="$machine_translation"` | machine translation | **yes** |
| `ContextualTranslationEditing` | `translation/contextual_translation_editing.jsx` | same, `value="$machine_translation"` | machine translation | **yes** |
| `ConversationTranslation(Editing)` | generated in `src/utils/LabelConfig/ConversationTranslation.js` | one per sentence, `name="output_<i>_<j>"` | MT or `-` | V3 (many fields) |
| `SummarizationEditing`, `TextAuditing` | `summarization/…`, `audit/…` | one TextArea | yes | V3 |
| `QuestionAnswerEditing` | `qa/question_answer_editing.jsx` | two TextAreas | yes | V3 |

The target language is `project.tgt_language` and `task.data.output_language`; both hold the language **name** (for
example `"Bengali"`, `"Sylheti"`), from `backend/utils/constants.py` `LANG_CHOICES` (the seven dialects and the Tripura
languages are on the dialect branch). The frontend maps names to BCP 47 codes in `src/utils/LanguageCode.js`
(`bn`, `hi`, `en`, `trp`, `bn-x-agartala`, `syl`, `oak`, `ctg`, `bn-x-cumilla`, `bn-x-mymensin`, `bn-x-dhakaiya`).

### 1.3 How the TextArea renders in LSF 1.4.0: two shapes [V, `src/tags/control/TextArea/TextArea.js`, `src/regions/TextAreaRegion.js`, `src/components/HtxTextBox/HtxTextBox.js`]

- **Shape A, the input** (no committed text yet): an antd `TextArea` inside an antd `Form`, props
  `name={item.name}` (so `textarea[name="output_text"]`), `className="is-search"`, `value={item._value}`,
  `onChange: ev => item.setValue(ev.target.value)`. Shift+Enter (rows > 1) or the **Add** button commits the buffer
  as a "region" line. The pre-fill comes from `ProcessAttrsMixin.updateValue` (`_value = parseValue(self.value, …)`).
  It is shown only while `submissions < maxSubmissions` (1), so it **disappears after Add**.
- **Shape B, the committed line** (after Add, or whenever the annotation loaded from the server has a result: a saved
  draft, a returned task, every reviewer and super-checker screen): `HtxTextAreaRegionView` renders
  `<div data-testid="textarea-region">` with an `HtxTextBox`. Because `transcription="true"`, it is always in edit
  mode (`onlyEdit`): a plain `<textarea class="ant-input …">` inside `<div class="ant-typography
  ant-typography-edit-content …" id="TextAreaRegion-<id>">`, with **no `name` attribute**, `autoFocus`, local React
  state, saved to the store **on blur** or Shift+Enter, reverted by Escape.
- At submit, LS calls `entity.beforeSend()` (`stores/AppStore.js:430-441`), which turns any text left in shape A into a
  committed line. So whatever sits in the field at submit is submitted.

### 1.4 Saving and timing [V]

- Shoonya's own autosave runs every 30 s on the annotator screen (`LSF.jsx:161, 988-998`) and on tab hide
  (`LSF.jsx:984-986`): `annotation.serializeAnnotation()` (committed lines only; shape-A buffer is **not** included)
  PATCHed with `auto_save: true`. Reviewer and super-checker screens use 60 s (`ReviewLSF.jsx:216`,
  `SuperCheckerLSF.jsx:144`). LS's internal autosave is a no-op here (`core/External.js` `onSubmitDraft(){}`).
- **Lead time is wall-clock**, not interaction-based: `lead_time: (new Date() - load_time) / 1000 + Number(lead_time ??
  0)` (`src/redux/actions/api/LSFAPI/LSFAPI.js:79, 110, 142`), with `load_time` set in `onLabelStudioLoad`
  (`LSF.jsx:428`). LSF 1.4.0 has no `countTime` (grep of the 1.4.0 source finds only the `leadTime` field).
  **Correction to the research**: dictation does not under-count Shoonya's lead time; `voice_ms` is still logged to
  know how much of that time was spent speaking.
- After a successful submit the page **reloads** (`window.location.reload()`, `LSF.jsx:499, 622`) or navigates to the
  next task (`tasksComplete`, `LSF.jsx:285-304`). Anything still uploading in memory is lost unless submit waits for
  it or it is persisted (2.9).
- `onSubmitAnnotation`, `onUpdateAnnotation`, `onSkipTask` and the **Draft** button are Shoonya code
  (`LSF.jsx:431-634, 1000-1003`), so a submit guard and an upload flush can live there.

### 1.5 Keys and existing key handlers [V]

- LS hotkeys (`core/Hotkey.js`): keymaster switches to an `__input__` scope when the event target is INPUT, TEXTAREA or
  SELECT; the named hotkeys in `stores/AppStore.js:237-300` are registered in the main scope, so they **do not fire
  while typing** but **do fire when focus is on a button**. Defaults from the bundle: submit `ctrl+enter`
  (`command+enter`), **skip `ctrl+space`, on macOS `alt+enter`**, undo `ctrl+z`, `region:focus` `enter`,
  `region:exit` `escape`, `region:delete` `backspace`. So **Alt+Enter must not be a voice shortcut** (the research's
  default), and keydown events that start inside our UI must not reach `document`.
- Shoonya adds a `document` capture-phase keydown handler on all three editing screens (`LSF.jsx:1123-1184`,
  `ReviewLSF.jsx:1304-1361`, `SuperCheckerLSF.jsx:1015-1072`) that inserts OCR formulas (`Ctrl+/` → `\fraction{}{}`,
  **`Shift+F` → `\footnote{}`, `Shift+D` → `\dropcap{}`, `Shift+V` → `\sqrt{}`**) whenever `isTextareaFocused` is true.
  That flag is set by capture-phase focus listeners attached every second to `.ant-typography` and
  `[contenteditable="true"]` elements (`LSF.jsx:1225-1245`). Shape B's textarea sits inside a `.ant-typography`
  element, so focusing it sets the flag. **The handler is not limited to OCR projects.** Reading says a reviewer
  typing a capital F in an English translation gets `\footnote{}`, and a Bengali IME that emits Shift+D could be hit
  too. [U at runtime: V0-1 pins it; V1-F6 fixes it with a `fix:` commit that limits the handler to OCR types.]
- `blockNotesEvents` (`LSF.jsx:1319-1332`, also in the two other screens) adds a new anonymous keydown listener to every
  Quill editor every second (a slow listener leak). Not ours to fix in V1; recorded as a known issue.

### 1.6 Backend patterns the new code must follow [V]

- Every ViewSet uses `ScopedViewSetMixin` (`backend/shoonya_backend/scope.py:334`): URL ids must match
  `PLAIN_ID_REGEX = "[0-9]+"` and are looked up in `scoped_objects()` before any action runs. **UUID primary keys
  would 404**: new models use integer keys (UUIDs only as idempotency keys).
- `shoonya_backend/tests/test_wave3_route_sweep.py` fails the build for any new route it cannot classify (a ViewSet
  without the mixin or without a fixture id in `foreign_ids()`); `test_wave4_body_sweep.py` sends third-organisation
  ids in bodies and query strings of every route and fails on leaks, foreign writes, queued jobs or unknown 500s.
- Throttles: `GlobalUserThrottle` 600/min per account by default (`throttling.py:176`); per-route classes through
  `ActionAccessMixin.throttles_by_action` (`access.py`), which **replaces** the default list, so the voice routes
  list `GlobalUserThrottle` again.
- Settings (`settings.py`): `MEDIA_URL` only, **no `MEDIA_ROOT`, no file storage**; `DATA_UPLOAD_MAX_NUMBER_FIELDS`
  only; DRF JSON-only renderer when `PROD_SECURITY`. No upload feature exists today.
- Live compose (`docker-compose-linode.yml`): gunicorn `gthread`, 3 workers x 4 threads, timeout 300; memory caps web
  1.5 GB, db 1.5 GB, celery (queue `default`, concurrency 2) 1 GB, celery-low (queue `functions`) 1.5 GB, beat 0.5 GB,
  redis 0.25 GB; Django containers run as uid 10001 with all capabilities dropped; `/tmp` is a 512 MB tmpfs;
  the one-shot `migrate` service runs as root. Volumes: `pgdata`, `redisdata`, `djangostatic`, `caddy_*`: **no media
  volume** (the backups report says "There are no uploads, media or other user-data volumes").
- Celery beat entries live in `shoonya_backend/celery.py` (`beat_schedule`, `DatabaseScheduler`); routes by task
  module prefix.
- Edit-distance helpers exist (`functions/tasks.py:1555-1600`, `tasks/views.py`
  `calculate_normalized_character_level_edit_distance` = `Levenshtein.distance(a, b) / len(a)`); `Levenshtein`,
  `rapidfuzz` and `jiwer` are already in `backend/deploy/requirements.txt`.
- Final text rule used by exports: `projects/utils.py:634` `process_task`: `task.correct_annotation`, else the
  annotator's annotation when the task is `annotated`, else the reviewer's when `reviewed`.
- Backend CI: `.github/workflows/tests.yml` installs `backend/deploy/requirements-dev.txt`, **which does not exist**
  (`git ls-tree origin/master backend/deploy/`), so backend tests do not run in CI today; the runbook's command of
  record is `docker compose -f docker-compose-test.yml run --rm web python manage.py test shoonya_backend --noinput`.
  `linters.yml` runs `black --check .`. [U: the failing CI run itself was not opened; card V1-B0 confirms and fixes.]

### 1.7 Headers on the live host [V, `deploy/linode/Caddyfile`]

- The shared snippet sends **`Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"`** on both
  hosts. With `microphone=()` every `getUserMedia` call on the app host is refused: **the app host must change to
  `microphone=(self)`** before any real use (the API host keeps `microphone=()`).
- CSP enforced: `object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'`. Report-Only (about to
  be enforced for `script-src 'self'`): `media-src 'self' blob: https:`, `connect-src 'self' https://{$API_HOST} …`,
  `worker-src 'self' blob:`. Playback of our own clips through `blob:` URLs and uploads to the API host are already
  allowed. An `AudioWorklet` module counts as script (`script-src 'self'` would block a `blob:` worklet), so the level
  meter uses an `AnalyserNode`, not a worklet. A WebAssembly VAD would need `'wasm-unsafe-eval'`: not in V1.
- API host: `request_body max_size 100MB`; JSON CSP `default-src 'none'`.

---

## 2. User experience, end to end

### 2.1 What the mic does depends on the task's target language

The server decides the mode (the frontend shows what it is told). Target = `task.data.output_language`, falling back
to `project.tgt_language`.

| Target language | Mode | Recognizer language | Text in the draft | Audio kept |
|---|---|---|---|---|
| Bengali | **dictate** | `bn-IN` (switchable to `bn-BD` in the bar's menu) | yes | yes (with consent) |
| Hindi | **dictate** | `hi-IN` | yes | yes |
| English | **dictate** | `en-IN` (switchable to `en-US`, `en-GB`) | yes | yes |
| Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh, Dhakaiya | **record** | none in V1 (V2 opt-in hint: `bn-IN`) | no (V2: collapsed hint, insert on tap) | yes, the point of the feature |
| Kokborok, Chakma, Mog, Mizo, Garo, Bishnupriya, Halam, Reang, Jamatia, Noatia, Darlong, Kuki, Orang, Uchai | **record** | none | no | yes |
| Any other language | **off** by default | | | |

A project editor can switch a project to `off` or `record_only` (never to dictation for a language without a
recognizer). The mode is shown in the bar as words, not only as an icon: "Dictate · Bengali" or "Record · Sylheti".

### 2.2 Entry points

1. **Mic button** in the voice bar (2.4). Always visible on enabled tasks; the primary control on phones.
2. **`/voice` typed in the translation box.** The token counts only when `/` is at the start of a line or after
   whitespace, and the token is a prefix of a known command (`/v`, `/vo`, … `/voice`), with nothing between the token
   and the caret (GitHub `text-expander-element` rule [R deep-dive 5]). `1/2`, `and/or`, URLs and Bengali text that
   contains `/` mid-word never trigger. On `/v…` a one-item menu ("voice: Dictate in Bengali" or "voice: Record a voice
   note") appears under the box. Enter or Tab runs it, Escape closes it and keeps the typed text, any other key keeps
   typing. Typing the full `/voice` followed by Space or Enter runs it directly. Running it **removes the token** from
   the box (native setter, 3.3) and starts at that position (the insertion anchor).
3. **IME rules.** Nothing is evaluated while a composition is open (`compositionstart` to `compositionend`), and key
   handling is skipped when `event.isComposing || event.keyCode === 229` (BlockNote's guard [R deep-dive 5]). After
   `compositionend` the token check runs once. The field is never written while a composition is open; a draft
   inserted during one waits for `compositionend`.

### 2.3 States

| State | Entered by | What the person sees | Leaves to |
|---|---|---|---|
| hidden | voice disabled for this task (project off, global off, not assigned, hold-out, no target field, field read-only) | nothing, or in hold-out: "Dictation is off for this task. We switch it off on a few tasks to measure how much it helps." | |
| idle | task loaded and enabled | bar: mic button "Dictate" (or "Record"), language, small "?" help | consent, requesting |
| consent | first use, or consent version changed | consent dialog (5.10) | requesting, idle |
| requesting | mic pressed, permission prompt open | "Allow the microphone in your browser." | listening, error |
| listening | microphone and engine running | button "Stop" (`aria-pressed=true`), red recording dot + "Listening 0:12" (or "Recording 0:12"), level bar, interim text in grey under the final text | stopping |
| stopping | Stop, Escape, time limit, page hidden, engine end | "Finishing…" | draft, saved, error |
| draft | final text received (dictate) | the draft card (2.4) | idle (after Insert, Edit+Insert or Discard) |
| saved | record mode, clip stored | "Recording saved · Play · Delete" | idle |
| error:* | see 2.8 | one line, one action | idle |

Clip upload runs in the background from `stopping` on and has its own small status ("Saving recording…", "Recording
saved", "Waiting to upload (1)"), so a slow upload never blocks reading or inserting the draft.

### 2.4 The voice bar and the pending-draft card

- **Voice bar** (desktop): a paper strip directly above the LS box, inside the task card, full width of the LS box.
  Left: mic key button (2.14). Middle: state text and timer (live region). Right: language chip with a menu (`bn-IN` /
  `bn-BD`, "Hide dictation for me", "Voice settings and consent") and the help button. It never overlaps LS.
- **Draft card**: directly under the bar, pushing the LS box down (no overlap, so LS's **Add** button under the field is
  never covered). Title "Dictated text, not in your answer yet". Body: the draft text in a paragraph with
  `lang="<bcp47>"` and `dir="auto"`, final text in ink, interim text after it in placeholder grey italics with "…"
  (interim is `aria-hidden`). Dashed field-border outline marks "pending". Footer buttons: **Insert** (primary),
  **Edit**, **Discard**; a "Recent dictations" disclosure lists the person's earlier drafts for this task (last 7 days,
  from the server) with "Insert" each, so a reload never loses dictated words.
- **Edit** turns the body into a plain textarea inside the card (same IME rules, `lang` set) with **Insert** and
  **Cancel**. The edited text is the person's own; only its length and its edit distance to the raw draft are logged.
- **Keyboard**: Tab order bar → card buttons. From the translation box, **Ctrl+Shift+Enter** (macOS
  **Cmd+Shift+Enter**) inserts the pending draft (`aria-keyshortcuts` on Insert); it is intercepted in the capture
  phase so LS's Shift+Enter (Add) and keymaster never see it. Escape while listening stops (keeps the draft); Escape
  never discards. Every keydown that starts inside the voice bar or card has its propagation stopped, so LS hotkeys
  (for example macOS `alt+enter` = skip) cannot fire from our buttons.
- **Touch**: all targets at least 48 x 48 px on phones (44 px minimum on desktop, the Atlas key height).

### 2.5 Insert and undo

- **Where**: at the anchor = the caret (or selection) when dictation started, or where `/voice` was typed. If the box
  text before the anchor changed meanwhile, insert at the current caret if the box has focus, else append at the end
  with one separating space (or a newline if the box text ends with one). A selection at start is **replaced** ("Select
  the words you want to replace, then dictate."). That is how a translator replaces a machine translation.
- **How**: focus the box, set the value with the native setter, dispatch a bubbling `InputEvent('input')`, place the
  caret after the inserted text (3.3). Shape B (committed line) saves to LS on blur, which every LS or Shoonya submit
  button causes first.
- **Undo**: a status line "Inserted 23 words · Undo" for 15 s. Undo restores the previous value if the box still holds
  exactly the post-insert value; else removes the inserted substring if it is still at the same offset; else the
  Undo link explains "Can't undo: the text has changed". Logged as `insert_undone`. Browser undo is not relied on.
- **Never** auto-insert, auto-submit or auto-accept. Dictated text is data from a machine and from the browser.

### 2.6 Long passages (multi-sentence dictation)

One listening session can run up to 5 minutes (configurable). Web Speech runs with `continuous = true` and
`interimResults = true`; final segments are appended to the draft separated by a space; no punctuation is invented.
When the recognizer ends by itself (Android Chrome ends after each utterance [U, V0-2]), the adapter restarts it while
the person has not pressed Stop (at most 20 restarts, 250 ms apart). The clip of the whole session is one audio file.
The translator can dictate several sessions; each becomes its own draft (insert one, then start the next).

### 2.7 Record-and-attach mode (dialects, Kokborok, other Tripura languages)

The mic button reads "Record". The translator types the translation as today and records themselves saying it ("say it
as you would say it"), before or after typing. After Stop: "Recording saved · Play · Delete · Record again". Several
recordings per task are allowed (each its own clip). The box is never touched. The recordings are linked to the final
approved text exactly like dictation clips (5.4), so every reviewed dialect sentence can become an audio+text pair.
In V2 an opt-in "Show a standard-Bengali hint" switch (per project, default off, owner decision D-V7) adds a collapsed
hint under the recording: "Hint from a standard-Bengali recognizer (often wrong for dialects)", inserted only by tapping
"Use hint".

### 2.8 Consent, permission and error states

| Situation | Detected by | Copy (exact) | Effect |
|---|---|---|---|
| Consent missing or outdated | settings answer `consent.given=false` | dialog (5.10) | nothing recorded until "I agree" |
| Mic blocked by the person | `NotAllowedError` from `getUserMedia`, or `not-allowed` from the recognizer | "Microphone blocked. Allow it in your browser's site settings, then try again." + "How" link | box untouched |
| Mic blocked by the site policy | same error with `microphone=()` | same text; logged as `permission_policy` | ops alert in the report |
| No microphone | `NotFoundError` | "No microphone found." | |
| Browser cannot dictate this language | no `SpeechRecognition`, or `language-not-supported` | "Dictation isn't available in this browser. Use Chrome, or record instead." + "Record instead" | record-only session |
| In-app browser (WebView) | user agent (`; wv)`, `FBAN`, `Instagram`) | "Open this page in Chrome to use the microphone." | |
| No speech | `no-speech` twice, or silent clip (peak level under threshold) | "No speech heard. Try again closer to the microphone." | clip not uploaded |
| Too short | under 1 s | "Too short. Hold on a little longer." | clip not uploaded |
| Time limit | 5 min reached | "Stopped at the 5-minute limit." | draft kept |
| Left the page | `visibilitychange` to hidden | "Stopped because you left the page." | mic released, draft kept |
| Offline, dictate mode | `network` error or `navigator.onLine === false` | "You're offline. Dictation needs the internet; you can still record." + "Record instead" | |
| Recognition and recording conflict (phone) | conflict probe (4.4) | "On this phone, dictation can't save your voice at the same time. Text only." | text kept, clip not saved |
| Upload failed | network or 5xx | "Couldn't save the recording yet. Retrying…" then "Waiting to upload (1)" | retried (2.9) |
| Daily limit | 429 with `daily` | "Daily recording limit reached." | |
| Server full | 507 | "Recording storage is full. Your text is not affected." | ops alert |

Every error leaves the translation box exactly as it was.

### 2.9 Offline and slow networks

- Web Speech needs a connection in Chrome; offline switches the session to record-only.
- Clip uploads start at Stop and retry with backoff (1, 3, 9, 27 s, then every 60 s) and on the `online` event.
- **Submit waits** for pending uploads up to 8 s ("Saving your recording before submitting…"). If they are still
  pending, the clip bytes go to a small IndexedDB outbox (stored as `ArrayBuffer`, since Safari does not reliably store
  `Blob`s in IndexedDB [R vendors 4.3]) and upload on the next page load, then submit proceeds: the annotation always
  wins over the clip. Full offline work (queueing whole tasks) is V2.

### 2.10 Submit guard

If a draft is pending (not inserted, not discarded) when the person presses Submit, Update or Draft, the submit stops
with "Insert or discard your dictated text before submitting." and focus moves to the card. Implemented in Shoonya's
own `onSubmitAnnotation`, `onUpdateAnnotation` and `handleDraftAnnotationClick`. Side effect (accepted): LS's
`beforeSend` has already committed shape-A text as a line, so the box switches to shape B; nothing is lost.

### 2.11 Hold-out tasks

During a measurement window (D-V5) a random 10% of (annotator, task) pairs get voice switched off (2.3 "hidden" with
the explanation). The server enforces it (uploads and suggestions for a held-out pair answer 403).

### 2.12 Accessibility

- The bar is a `region` labelled "Dictation". The mic is a `<button aria-pressed>` with a text label ("Dictate",
  "Stop"); its accessible name includes the language ("Dictate in Bengali").
- One polite live region announces state changes only: "Listening", "Stopped. Draft ready, 23 words", "Inserted",
  "Recording saved", errors. The timer and the level bar are `aria-hidden` (no ticking announcements).
- The draft card is a `group` labelled by its title; the slash menu follows the combobox pattern (`role="listbox"`,
  `aria-activedescendant`); the `aria-expanded` and `aria-controls` attributes are set on LS's textarea only while the
  menu is open and removed after.
- Focus: Insert returns focus to the box with the caret after the text; Discard returns focus to the mic button; the
  consent dialog traps focus and returns it to the mic; nothing steals focus when a draft arrives.
- Reduced motion (`useReducedMotion`, `src/ui/pages/container/Landing/useReducedMotion.js`): no pulse, no animated
  level; the level shows as a static "sound detected" dot that changes at most twice a second.
- Keyboard-only path: Tab to mic, Space, speak, Escape (or Space on the focused Stop), Tab to Insert, Enter. Tested.
- Two-ring focus (`tokens.focusRing`) on every control; colour is never the only signal (the red dot always has text).
- Text sizes in rem; the bar wraps at a 32 px root without clipping (3.0-6 large-text check style).

### 2.13 The 360 px phone layout

- Below 600 px the voice bar becomes **sticky at the bottom** of the task card (`position: sticky; bottom: 0`), full
  width, 64 px tall plus `env(safe-area-inset-bottom)`, mic 48 x 48 on the left, state text in the middle, language chip
  on the right. While the on-screen keyboard is open the bar is offset by `window.visualViewport`
  (`innerHeight - visualViewport.height - visualViewport.offsetTop`) so it stays above the keyboard.
- The draft card opens as a bottom sheet above the bar (max 50% of the visual viewport, scrolls inside), buttons in one
  row (three 48 px buttons fit in 328 px), Edit opens full width.
- The page must not scroll sideways at 360 px (the e2e layout check). LS's own three-column translation grid is already
  cramped on phones; that is phase 4-5 work, not this feature's.

### 2.14 How it looks in the Language Atlas system (fonts unchanged)

- Surfaces: the bar and the card are **paper** (`tokens.color.paper`) with **ink** text, 4 px corner
  (`tokens.radius.sm`), the Blurred Lift shadow for the bottom sheet only. Body text Roboto with Anek Bangla in the
  stack (Bengali renders in Anek Bangla); labels in the label font (Bricolage Grotesque).
- Mic button: the existing map-key button (`src/ui/pages/container/Landing/KeyButton.jsx`, deep forest fill, white
  label, paper frame, 44 px; 48 px on phones). Idle swatch: water tint with contour outline ("open"); listening
  swatch: the new **recording** colour with a paper outline. KeyButton gets a backwards-compatible `...rest` pass-through
  (for `aria-pressed`, `aria-label`, `data-*`).
- One new token, kept outside `tokens.color` (whose every entry `index.css` must mirror, per `tokens.test.js`), like
  `tokens.field`: `tokens.voice = { recording: "#C62828" }` (the same hex as `field.error`), with the pair "Recording
  dot on paper (graphic), 3:1" in `tokens.pairs`, and a named rule in `DESIGN.md`: "The Recording Dot Rule: red means
  the microphone is on; it always comes with the word Listening or Recording."
- Pending marker: 1.5 px dashed `tokens.field.border` outline (4.21:1 on paper, already a declared pair). Interim text:
  `tokens.field.placeholder` (5.00:1 on paper). Never vermilion (Atlas: vermilion means data) and never ochre on paper.
- Motion: listening ring pulse 1.2 s using `tokens.motion.base` easing; off under reduced motion.

### 2.15 Copy deck (English UI; all strings in `src/voice/copy.js` so a Bengali UI translation is one file later)

Dictate · Record · Stop · Listening · Recording · Finishing… · Dictated text, not in your answer yet · Insert · Edit ·
Discard · Cancel · Inserted 23 words · Undo · Recent dictations · Recording saved · Play · Delete · Record again ·
Saving your recording before submitting… · Insert or discard your dictated text before submitting. · Hide dictation for
me · Voice settings and consent · plus the error lines in 2.8 and the consent text in 5.10.

---

## 3. Where the hook lives

### 3.1 Options

| Option | How | Cost now | Cost on an LSF upgrade | Verdict |
|---|---|---|---|---|
| Patch the LS build | edit `node_modules/@heartexlabs/label-studio` (minified 2 MB) with patch-package, or rebuild LSF from source | high; translation screens use the npm package, not the vendored `lsf-build` | very high (re-patch) | rejected |
| Custom LS tag (`<VoiceTextArea>`) | register a tag and change the server label configs | high: the 1.4.0 npm build does not expose its tag registry to the host [U]; label configs are now derived server-side and policy-checked (wave 5) | high | rejected |
| React wrapper replacing the TextArea | render our own editor and write LS results through MST internals | high; MST internals are not a public API [R deep-dive 2.2] | high | rejected |
| **DOM overlay (chosen)** | our React layer next to the LS root; event delegation on a wrapper; find the field by stable attributes; native setter + `input` event | low (about 150 lines for target and insert) | low: two selectors and one contract test | **chosen** |

### 3.2 Finding the field, per screen

Algorithm (`src/voice/lsf/target.js`), run on demand (never cached across renders):

1. Control names come from the label config the screen already holds (`labelConfig` state, `LSF.jsx:191, 700`): parse
   with `DOMParser`, collect `TextArea@name`. V1 requires exactly one TextArea (the translation types in 1.2).
2. Shape A: `root.querySelector('textarea[name="' + CSS.escape(name) + '"], input[name="' + CSS.escape(name) + '"]')`.
3. Shape B (only when the config has one TextArea): `root.querySelectorAll('[data-testid="textarea-region"]
   textarea, [data-testid="textarea-region"] input')`: the focused one, else the last one.
4. Skip elements that are `disabled` or `readOnly` (LS sets `disabled` when the annotation is not editable, for example a
   prediction tab or a read-only review copy). If more than one enabled candidate remains and none is focused: no
   target, and the bar says "Click in the translation box first."

| Screen | Route | File | What is in the DOM | Voice |
|---|---|---|---|---|
| Annotator | `projects/:projectId/task/:taskId` | `LSF.jsx` | shape A on a fresh task; shape B after Add or when a saved draft loads | **V1** |
| Reviewer | `projects/:projectId/review/:taskId` | `ReviewLSF.jsx` | shape B (the annotator's or the reviewer's draft result) | V2 |
| Super checker | `projects/:projectId/SuperChecker/:taskId` | `SuperCheckerLSF.jsx` | shape B | V2 |
| All tasks | `projects/:projectId/Alltask/:taskId` | `AllTaskLSF.jsx` | read-only view: no submit or update interface for open tasks; `annotations:view-all` can show several copies of the same field | never |

### 3.3 Writing the value so LS sees it

```js
// src/voice/lsf/insert.js (sketch)
const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
const setValue = Object.getOwnPropertyDescriptor(proto, "value").set;
setValue.call(el, next);                       // bypasses React's value tracker on the element
el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
el.setSelectionRange(caret, caret);
```

React 17 (bundled in LSF) listens for `input` at its root container and calls the antd `onChange`: shape A runs
`item.setValue(value)` (MST store); shape B runs `HtxTextBox`'s `setValue` (local state, saved to the store on blur).
`document.execCommand('insertText')` would keep the browser undo stack but is deprecated and browser-dependent; V1 uses
the deterministic setter and its own Undo (2.5). [U at runtime: V0-1 proves it end to end, the value reaching
`POST /annotation/`.]

### 3.4 Surviving re-renders

- Our layer is a **sibling** of the LS root, rendered by the app's React 18 into the same `Box`; LS (React 17) owns
  everything inside `rootRef`. Nothing is injected into LS's DOM except, while the slash menu is open, two ARIA
  attributes on the field.
- Listeners (`keydown`, `beforeinput`, `input`, `compositionstart/update/end`, `focusin`) are attached **once, in the
  capture phase, on the wrapper `div[data-voice-scope]`** that contains `rootRef`. Capture runs ancestors first, so our
  handler always runs before React 17's listeners on the LS root container, whatever order the roots were created in.
  A field that LS re-creates (task change, Add, annotation switch) needs no re-binding.
- A `MutationObserver` on the root (child list, subtree), throttled to one check per animation frame, only updates
  whether a target exists (enables or disables the mic).

### 3.5 Key handling order

Capture at the wrapper handles: Enter/Tab/Escape/arrows **only while our slash menu is open**; Escape **only while
listening**; Ctrl/Cmd+Shift+Enter **only while a draft is pending**. Each handled key calls `preventDefault()` and
`stopPropagation()`; everything else passes through untouched (LS's Shift+Enter Add, the OCR handler, typing). The
`document` capture handler for OCR formulas runs before ours (document is an ancestor); after the V1-F6 `fix:` it only
runs on OCR project types.

### 3.6 Maintenance on an LSF upgrade

The hook depends on four things: (1) the TextArea keeps `name=<tag name>` on its input (true in 1.4.0 and in the
current monorepo editor [R deep-dive 2.2]); (2) committed lines carry `data-testid="textarea-region"` (true in 1.4.0;
[U] in the tip); (3) inputs are React-controlled (`onChange` on `input`); (4) Shoonya owns the submit callbacks. A
Playwright **contract spec** (`e2e/voice-lsf-contract.spec.js`, from V0-1) renders the real LS build with a translation
config and asserts each of the four by inserting text and reading the `POST /annotation/` body; an upgrade that breaks
any of them fails CI with a clear message. Expected upgrade cost: one session.

### 3.7 Spike

V0-1 proves 3.2-3.5 on the real annotator screen (mocked API, production build) before any UI is built. V0-2 proves
capture on devices (4.3-4.5).

---

## 4. Engines

### 4.1 Interfaces (`src/voice/engine/types.js`, JSDoc)

```js
/** @typedef {"interim"|"final"|"error"|"state"|"end"} EngineEvent */
/**
 * DictationEngine
 *   id: "webspeech" | "server" | "record-only" | "fake"
 *   produces: "text" | "none"
 *   isSupported({ lang }) -> Promise<{ supported: boolean, reason?: "no-api"|"language"|"insecure"|"webview" }>
 *   start({ lang, stream?, continuous, interim }) -> void       // never called without a user gesture
 *   stop() -> Promise<void>     // graceful: emits the last "final", then "end"
 *   abort() -> void             // drops pending text
 *   on(event, handler) -> unsubscribe
 *     "interim": { text }            "final": { text, confidence? }
 *     "error": { code: "permission"|"no-speech"|"network"|"language"|"audio-capture"|"aborted"|"unknown", raw }
 *     "state": { state: "starting"|"listening"|"restarting"|"stopped" }
 *
 * AudioCapture
 *   start() -> Promise<{ stream, mimeType }>   // getUserMedia + MediaRecorder
 *   level() -> number                           // 0..1 RMS, from an AnalyserNode
 *   stop() -> Promise<{ blob, mimeType, durationMs, peakLevel }>
 *   release() -> void                           // stops tracks, closes the AudioContext
 */
```

`useVoice` (the orchestrator hook) runs one `AudioCapture` and one `DictationEngine` per session, driven by a pure
reducer (`machine.js`, states of 2.3). Engines are chosen by `engine/select.js` from the server's policy and the
browser's support: dictate + Web Speech available → `webspeech`; dictate + not available → offer `record-only` (V2:
`server`); record mode → `record-only`.

### 4.2 Web Speech adapter (`engine/webSpeech.js`)

- `window.SpeechRecognition || window.webkitSpeechRecognition`; `continuous = true`, `interimResults = true`,
  `maxAlternatives = 1`, `lang` from policy. `processLocally` only if the API offers it and an on-device pack for the
  language exists (feature-detected; not expected for Bengali [R 3.1]).
- Results: read from `event.resultIndex`; append only new finals; de-duplicate the Android pattern where a new final
  repeats the previous final as its prefix [U, V0-2].
- Restart on `end` while not stopped (2.6). Error mapping: `not-allowed`, `service-not-allowed` → permission;
  `no-speech` → no-speech (continue once); `audio-capture` → audio-capture (conflict probe); `network` → network;
  `language-not-supported` → language; `aborted` → ignored when we aborted.
- **Privacy**: Chrome's recognizer sends audio to Google's servers (MDN: server-based recognition) [R]; this is why
  consent has a separate "browser speech service" switch and why record mode never runs Web Speech in V1.

| Browser | `SpeechRecognition` | Bengali | V1 behaviour |
|---|---|---|---|
| Chrome desktop (Windows, macOS, Linux) | yes (`webkit` prefix) | expected [U, V0-2] | dictate |
| Chrome Android | yes | expected [U] | dictate (conflict probe, 4.4) |
| Edge desktop | yes | [U] | dictate if supported, else record |
| Safari macOS and iOS (14.5+) | `webkitSpeechRecognition` present [R caniuse: partial] | **no evidence found** [R] | V1: record-only; V2: server engine |
| Firefox desktop and Android | no | | record-only; V2: server engine |
| In-app WebViews (WhatsApp, Facebook links) | unreliable | | "Open in Chrome" |

### 4.3 Audio capture (`capture/audioCapture.js`), after Common Voice [R deep-dive 4.1]

- `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })`
  inside the user gesture; HTTPS only (or `localhost`).
- Container: if not an Apple browser and `MediaRecorder.isTypeSupported("audio/webm;codecs=opus")` →
  `{ mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 24000 }`; Firefox `audio/ogg;codecs=opus`; **Safari: no
  options at all** (browser default, MP4/AAC [U]); read `recorder.mimeType`, fall back to `blob.type`.
- `start(1000)` (one-second chunks), so a crash loses at most a second and size is known while recording.
- Level: `AudioContext` + `AnalyserNode` RMS sampled at 10 Hz (no worklet: CSP); `audioContext.resume()` on start
  (iOS creates it suspended).
- Limits: minimum 1 s, maximum 300 s (auto-stop), silence (peak RMS below 0.01 for the whole clip) → not uploaded.
- Release the microphone (stop every track, close the context) on Stop, on `visibilitychange` to hidden, on unmount
  and on task change, so the browser's mic indicator turns off. Screen Wake Lock requested while recording (best
  effort; ignored where unsupported).

### 4.4 Recognition and recording at the same time

Chrome Android may not let `SpeechRecognition` and a `getUserMedia` stream share the microphone: one side can get
silence or `audio-capture` errors [R 13.2: "possible but unverified"; U, V0-2 measures on three phones]. Design:

1. If the recognizer accepts a `MediaStreamTrack` (`start(track)`, a recent spec addition [U]), open the mic once and
   feed the same track to both. Feature-detected; used only if V0-2 confirms it works.
2. Otherwise start the recorder first, then the recognizer, and run a **conflict probe** in the first 4 s of the first
   session on a device: conflict if the recognizer reports `audio-capture`/`not-allowed` after the recorder started, or
   the recorder's level stays flat (under 0.005 for 3 s) while results arrive. The verdict is stored per browser
   profile (`localStorage["voice.capability"]`, with the date) and re-checked every 30 days.
3. On conflict, the owner's preference (D-V4, default "text") applies: keep the recognizer, stop the recorder, tell the
   person "Text only on this phone", log `audio_status=conflict`. Record-mode projects never run the recognizer, so
   audio is never at risk there.

### 4.5 Server path (V2): `POST /assist/voice/clips/<id>/transcribe/`

- **Asynchronous only**: the web worker stores the clip and queues `assist.asr.transcribe_clip(clip_id)` on a new
  Celery queue `asr` served by its own worker (concurrency 1, its own memory cap). The client polls
  `GET /assist/voice/clips/<id>/transcript/` every 1.5 s for up to 60 s and shows "Transcribing…". Gunicorn's 3 x 4
  threads are never held by ASR.
- **Engines** (`backend/assist/asr/engines.py`): `NullEngine` (default: the route answers 409 "transcription is off"),
  `FakeEngine` (tests), `OpenAICompatEngine` (any `/v1/audio/transcriptions` server: speaches, faster-whisper or
  whisper.cpp servers on the owner's Mac or an on-demand RunPod pod [R deep-dive 4.2]), `SarvamEngine` (hosted, Rs 0.49
  per minute [R 13.1], only with D-V2/D-V6 approval and a monthly cap), `SherpaOnnxEngine` (in-process CPU, IndicConformer
  Bengali int8, about 131 MB reported [R vendors 3.1]) only after a benchmark. Selected by `VOICE_ASR_ENGINE`
  (default `none`). Each returns `text`, `model_version`, `duration_ms`, `rtf`; the result is stored as an immutable
  `Suggestion(origin="asr_server")`.
- **Bengali quality**: Whisper is weak on Bengali (large-v3 about 30-37% CER zero-shot; fine-tunes 19-37% WER) [R 1.3,
  vendors 3.2]; treat Whisper Bengali output as a rough draft. IndicConformer and Omnilingual have no independent Bengali
  numbers we could check [R]. Web Speech Bengali has no published WER either [R]. V2-8 measures all candidates on 100 of
  the owner's own clips before anything is enabled.
- **Sizing on the 8 GB box**: caps already sum to about 6.3 GB (1.6). faster-whisper small int8 is about 1 GB RAM and
  RTF 0.3-0.6 on 4 shared vCPUs (estimate), medium is not real-time [R 3.2]. A 1 GB `asr` worker fits only by lowering
  `celery-low` to 1 GB or after a week of `docker stats` shows headroom. Recommendation: no model on the box in V2 by
  default; the OpenAI-compatible endpoint on the Mac or a RunPod pod for evaluation; the in-process CPU engine only if
  the benchmark shows CER at most 15% and RTF at most 0.5 at p95 with the app under load.

### 4.6 Phase 1 adds no server dependency

V1 needs no new Python package, no ffmpeg, no model and no outbound call from the server: Web Speech runs in the
browser, the server stores bytes after a hand-written magic-byte check (stdlib `hashlib`, `os`, `shutil`), and edit
distance uses the already installed `Levenshtein`/`jiwer`. Transcoding (for training exports) happens off the server.

---

## 5. Backend: data model, API, storage, privacy

### 5.1 The `assist` app and its tables (all new; named for reuse by V3's TM and glossary suggestions)

```
VoiceProjectSettings   one per project (row absent = off)
  project OneToOne(Project, CASCADE, related_name="voice_settings")
  mode            off | auto | record_only          default off  (auto = dictate where the language has a recognizer, else record)
  store_audio     bool default True
  recognizer_lang varchar(16) blank                 e.g. "bn-BD" to override the default "bn-IN"
  holdout_percent smallint default 0 (0..50); holdout_until timestamptz null
  updated_by FK(User, SET_NULL, null); updated_at

VoiceConsent           append-only; the latest row per user is current
  user FK(User, CASCADE); version varchar(20); text_sha256 char(64)
  store_audio bool; browser_speech bool; allow_training bool; withdrawn bool default False
  created_at;  INDEX(user, -created_at)

AudioClip              one per recording session
  id bigserial; client_clip_id uuid; UNIQUE(user, client_clip_id)
  user FK(User, CASCADE); task FK(Task, CASCADE); project FK(Project, CASCADE)   # project denormalised for scope and export
  purpose dictation | recording
  language varchar(50) (stored name); recognizer_lang varchar(16) blank
  container webm | ogg | mp4; content_type varchar(40); codec varchar(16) blank
  size_bytes int; duration_ms int; sha256 char(64); storage_key varchar(200) UNIQUE   # server-made path
  status uploaded | kept | discarded | withdrawn | purged
  consent FK(VoiceConsent, PROTECT); allow_training bool (copied at upload)
  capture_meta jsonb (whitelisted keys: ua_family, recorder_mime, sample_rate, channels, echo_cancellation; ≤ 1 KB)
  created_at; updated_at; delete_after timestamptz null
  INDEX(task, user); INDEX(status, delete_after); INDEX(project, created_at)

AudioTextLink          append-only history: which approved text a clip belongs to
  clip FK(AudioClip, CASCADE); annotation FK(Annotation, SET_NULL, null)
  stage annotator | reviewer | superchecker; target_field varchar(100)
  text text; text_sha256 char(64); is_final bool; created_at
  INDEX(clip, -created_at)          # current link = newest row; final = newest row with is_final

Suggestion             immutable; one row per proposed text (V1 origin = dictation)
  id bigserial; client_suggestion_id uuid; UNIQUE(user, client_suggestion_id)
  task FK(Task, CASCADE); user FK(User, CASCADE)        # a private draft of this user
  target_field varchar(100); origin dictation | asr_hint | asr_server | tm | glossary | mt
  engine varchar(40) ("webspeech", "server:openai_compat"); engine_detail varchar(80) blank (browser family, model id)
  model_version varchar(80) blank; recognizer_lang varchar(16) blank
  text text (≤ 20,000 chars); clip FK(AudioClip, SET_NULL, null)
  recording_ms int null; wait_ms int null; confidence float null
  redacted_at timestamptz null      # the only allowed change: text emptied on withdrawal
  created_at;  INDEX(task, user, -created_at)

SuggestionEvent        append-only log (sessions and suggestions)
  id bigserial; client_event_id uuid; UNIQUE(user, client_event_id)
  user FK; task FK; suggestion FK(null); clip FK(SET_NULL, null)
  kind session_started | session_stopped | permission_denied | unsupported | conflict_detected | network_error |
       draft_shown | draft_inserted | draft_edited_inserted | draft_discarded | insert_undone | submit_blocked |
       holdout_shown | recording_kept | recording_deleted | hint_shown | hint_used
  location slash_command | mic_button | shortcut | recent_list | system | blank
  t_client timestamptz null; created_at; ms_since_shown int null; position_in_session int null; chars int null
  payload jsonb (whitelisted keys only; never free text)
  INDEX(task, user); INDEX(kind, created_at)

AssistAssignment       hold-out arm, frozen at first draw
  user FK; task FK; feature varchar(20) default "voice"; arm voice | none; secret_id varchar(8); drawn_at
  UNIQUE(user, task, feature)
```

Why rows and not columns: Argilla overwrites one suggestion per record and keeps no history; INCEpTION and MateCat keep
the event log and the suggestion list [R deep-dive 1, 8]. Immutability is enforced three ways: no update routes; a
model `save()` that refuses to change an existing row except the redaction fields; a test.

`voice_ms` per (user, task) = sum of `Suggestion.recording_ms` + sum of `duration_ms` of `purpose=recording` clips +
sum of `Suggestion.wait_ms` (V2).

### 5.2 Migrations on Postgres 11 with live data

- Only `CREATE TABLE` and `CREATE INDEX` on the new (empty) tables, plus foreign keys from the new tables to
  `tasks_task`, `tasks_annotation`, `projects_project`, `users_user`. Adding those FKs takes a short lock on the
  referenced tables while the empty new table is validated: milliseconds; run the deploy at a quiet hour anyway.
- **No column is added to any existing table** in V1 (not even `Annotation`), so no rewrite and no
  `ADD COLUMN … DEFAULT` question arises. V3 may add nullable columns only.
- Test: `makemigrations --check --dry-run` is clean, and the SQL of every `assist` migration (`sqlmigrate`) contains no
  `ALTER TABLE` on a table outside `assist_*` other than `ADD CONSTRAINT … FOREIGN KEY` on the new tables themselves.
- Rollback: the frontend and the routes can be switched off; the tables stay (dropping them is a separate, deliberate
  migration).

### 5.3 Clip lifecycle

| Status | Set when | File | Deleted at |
|---|---|---|---|
| `uploaded` | upload accepted | kept | after 7 days if never kept (abandoned draft) |
| `kept` | `draft_inserted`/`draft_edited_inserted` event for its suggestion, or a `purpose=recording` upload not deleted | kept | never automatically; withdrawal or policy review |
| `discarded` | `DELETE` by the speaker, or `draft_discarded` | removed in the request | row kept (metadata only) |
| `withdrawn` | speaker withdraws consent | removed by the purge job within 24 h | row kept, suggestion text redacted |
| `purged` | purge job finished | none | row kept for counts |

### 5.4 Linking audio to the final approved text

- The final annotation of a task is decided by the **same rule as the export** (`projects/utils.py:634`
  `process_task`): `correct_annotation`; else the annotator's annotation when `annotated`; else the reviewer's when
  `reviewed`. A task is **final** when: stage 1 and status `annotated`/`exported`; stage 2 and status
  `reviewed`/`exported` with `correct_annotation` set; stage 3 and status `super_checked`/`exported` with
  `correct_annotation` set. [The B5 card re-reads every branch of `tasks/views.py partial_update` that sets
  `task_status` and `correct_annotation`, including the "to be revised" path, and adjusts this rule.] The rule lives in
  `backend/assist/final_text.py` with a parity test against `process_task` on the same fixtures.
- The text is the target field's lines from that annotation's `result` (`from_name == target_field`, `type ==
  "textarea"`, `value.text` joined with newlines).
- A nightly Celery job `assist.tasks.reconcile_voice_links` appends an `AudioTextLink` for every `kept` clip whose
  current (annotation, text hash) differs from its newest link: `is_final=False` with the speaker's own annotation
  while the task is open, `is_final=True` once final. When a reviewer or super checker changes the text later, a new
  final row is appended; nothing is overwritten, so the history of annotator text → reviewer text → super-checker text
  stays.
- The export recomputes the final text at export time and is the authority; links are history and protection against
  later deletion of annotations. No signal is hooked into `tasks/views.py` (less coupling; up to 24 h lag accepted).

### 5.5 Endpoints (all under `/assist/`, all JSON except the upload and the audio)

| Method and path | Who | What | ViewSet (id kind) |
|---|---|---|---|
| `GET /assist/tasks/<task_id>/voice/` | any member who can see the task | policy for (caller, task): `enabled`, `mode`, `reason`, `target_field`, `language`, `bcp47`, `recognizer_langs`, `engine`, `store_audio`, `arm`, `consent{required_version, given, store_audio, browser_speech, allow_training}`, `limits{max_clip_seconds, max_clip_bytes, daily_seconds_left}`; draws the hold-out arm | `VoiceTaskViewSet` (task) |
| `GET /assist/tasks/<task_id>/drafts/` | the caller's own | own suggestions for the task, last 7 days, max 20 | same |
| `GET, POST /assist/voice/consent/` | self | current consent and text version; give, change or `{"withdraw": true}` (append-only) | `VoiceConsentViewSet` (no id) |
| `POST /assist/voice/clips/` | annotator assigned to the task (V1) | multipart upload (5.6) → 201 `{id, status, size_bytes, duration_ms}`; same `client_clip_id` again → 200 with the same row | `VoiceClipViewSet` (clip) |
| `GET /assist/voice/clips/<id>/audio/` | the speaker; editors of the project; superuser (V2: the task's reviewer and super checker) | the bytes, `Content-Type` from the sniffed container, `Cache-Control: private, no-store`, `Content-Disposition: inline` | same |
| `DELETE /assist/voice/clips/<id>/` | the speaker | discard: file removed now, status `discarded` | same |
| `POST /assist/suggestions/` | the speaker | create a dictation suggestion `{client_suggestion_id, task, target_field, origin:"dictation", engine, engine_detail, recognizer_lang, text, clip?, recording_ms}` | `SuggestionViewSet` (suggestion; no update, no delete) |
| `POST /assist/events/` | self | up to 50 events `{client_event_id, kind, task, suggestion?, clip?, location, t_client, ms_since_shown, position_in_session, chars, payload}` → `{accepted, duplicates}`; `draft_inserted` flips the clip to `kept` | `SuggestionEventViewSet` (no id) |
| `GET, PATCH /assist/projects/<project_id>/voice/` | editors (`can_edit_project`) | project voice settings; `mode` validated against the language policy | `VoiceProjectViewSet` (project) |

Permission rules (written in `scope.py` style, next to the existing helpers): `visible_audio_clips(user)` = own clips,
plus clips of `editable_projects(user)`, everything for a superuser. Upload and suggestion: `visible_tasks(user)`
contains the task, the caller is in `task.annotation_users`, the task is not `freezed`, the project's voice mode is not
`off`, `VOICE_ENABLED` is true, the arm is not `none`, and the needed consent switches are on. Out-of-scope ids answer
404 (not 403), like every other route. No list route exposes other people's clips or text in V1; editors get audio and
text only through the export command on the server.

### 5.6 Upload validation (in this order; first failure answers)

1. Throttles: `VoiceUploadMinuteThrottle` 12/min and `VoiceUploadHourThrottle` 240/hour per account, plus
   `GlobalUserThrottle` (429). Daily seconds per account (sum of `duration_ms` since local midnight, Asia/Kolkata)
   at most `VOICE_DAILY_SECONDS` = 14,400 (429 with `"code": "daily"`).
2. Scope and policy checks of 5.5 (404/403).
3. Body: multipart only (a JSON body answers 400, never 500: the body sweep sends JSON); `audio` present; size at most
   `VOICE_MAX_CLIP_BYTES` = 4 MiB (413; Caddy also caps this path at 5 MB); `duration_ms` an integer from 500 to
   300,000; `purpose` in the enum; `capture_meta` JSON at most 1 KB with whitelisted keys.
4. **Magic bytes** (first 64 bytes): WebM = EBML `1A 45 DF A3` and DocType `webm`; Ogg = `OggS` and `OpusHead`; MP4 =
   `ftyp` at offset 4 with a brand in an allowlist (`M4A `, `isom`, `mp42`, `iso5`, `iso6`; V0-2 records the brands
   Safari really writes). Anything else 415. The declared MIME must belong to the same family (`audio/webm` or
   `video/webm` with WebM, …) or 400. The stored `content_type` and extension come from the sniffed container, never
   from the client.
5. Plausibility: `size_bytes * 8 / seconds` between 3,000 and 400,000 bit/s, else 400.
6. Storage guards: free space on the volume under `VOICE_MIN_FREE_BYTES` (10 GiB), or the sum of `size_bytes` of
   non-purged clips over `VOICE_QUOTA_BYTES` (40 GiB) → 507 and a warning log line (no text).
7. Write: stream to `<VOICE_STORAGE_DIR>/tmp/<uuid>.part` while hashing (SHA-256), `fsync`, then `os.replace` to
   `<VOICE_STORAGE_DIR>/clips/<yyyy>/<mm>/<clip id>-<uuid4>.<ext>`. The path is built from server values only; the
   uploaded file name is ignored; the resolved path must stay inside the base directory (checked).

### 5.7 Storage, backups, retention, disk budget

- **Where**: a named Docker volume `voicedata` mounted at `/data/voice` in `web` (read-write) and `celery` (purge and
  reconcile jobs); the root-run `migrate` service creates `clips/` and `tmp/` and `chown`s them to 10001. Caddy never
  serves it; there is no public URL.
- **Backups**: a daily job tars the clips added since the last run, encrypts them with the existing `age` recipient and
  uploads them to the existing off-box bucket under a separate prefix, plus a weekly full archive. The bucket's current
  lifecycle deletes objects after 30 days, so the voice prefix needs its own rule (or a second bucket): owner decision
  D-V3. Restore drill added to the runbook.
- **Retention**: discarded clips immediately; abandoned (`uploaded`, never kept) after 7 days; withdrawn within 24 h;
  kept clips until withdrawal or the policy review proposed at 12 months.
- **Disk budget** (audio only):

| Bitrate | Per hour | 110 h/month (5 translators, 1 h of speech a day, 22 days) | 1,320 h/month (30 translators, 2 h a day) |
|---|---|---|---|
| 24 kbps Opus (Chrome, set by us) | 10.8 MB | 1.2 GB | 14.3 GB |
| 32 kbps | 14.4 MB | 1.6 GB | 19.0 GB |
| 64 kbps AAC (Safari default, assumed [U]) | 28.8 MB | 3.2 GB | 38.0 GB |
| 128 kbps (worst case) | 57.6 MB | 6.3 GB | 76.0 GB |

  The 8 GB shared plan has a 160 GB disk (provider's plan sheet; [U] not checked with `df -h`). A 40 GB quota holds
  about 3,700 hours at 24 kbps. Training needs 10-100 hours per variety [R 3.5, 12.6], about 0.1-1.1 GB each, so disk
  is a risk only through Safari bitrates or abuse; both are capped. At sustained scale (the right column) move to object
  storage in V3 (owner decision then).

### 5.8 Export for training (V1: management command; V4: pipeline)

`python manage.py export_voice_dataset --project <id> --out <dir>` (run in the `web` container, written to the tmpfs
then copied off the server) writes:

- `manifest.jsonl`, one line per clip: `clip_id, audio ("audio/<id>.<ext>"), sha256, duration_ms, content_type,
  codec, language, variety (BCP 47), script ("Beng"/"Latn"), text (final approved, NFC), text_stage, final_annotation_id,
  asr_text (raw dictation or null), asr_engine, recognizer_lang, speaker ("spk_" + HMAC(VOICE_SPEAKER_SECRET, user id)
  [:10]), task_id, project_id, source_text, source_language, consent_version, recorded_at`.
- `audio/` copies; `datasheet.md` (counts, hours per language and speaker, licence placeholder, consent version,
  exclusions); `excluded.txt` (clip ids left out and why: no training consent, withdrawn, not final).
- Only clips with `allow_training`, current consent not withdrawn, status `kept` and a final text now. No names, e-mail
  addresses or free-text notes. Exports are snapshots: a later withdrawal is honoured by re-exporting; exports stay
  private until the release decision (5.10).

### 5.9 Withdrawal and deletion

`POST /assist/voice/consent/ {"withdraw": true}` appends a withdrawn consent; every clip of the person becomes
`withdrawn` with `delete_after = now`; the nightly purge (and an immediate queued run) deletes the files and redacts the
text of their suggestions (`text = ""`, `redacted_at`). Annotation text (their translation work) is not touched: it is
the task output, not voice data. A person can also delete one recording at any time from the card ("Delete").

### 5.10 Privacy and consent design

**Consent screen** (first use; again when the version changes). Title "Before you use your voice". Plain bullets:
1. "We record your voice while the microphone is on and save the recording on this project's server, with the task."
2. "To turn speech into text, Chrome sends your voice to Google. If you don't agree, you can still record, without
   text." (only on dictation projects)
3. "With your permission, recordings and the approved text are used to build speech tools for Tripura languages. They
   are not published without a separate decision and notice."
4. "You can delete a recording, or withdraw and have all your recordings deleted, at any time from Voice settings."
Switches: "Save my recordings" (required to record), "Use Chrome's speech service for text" (required to dictate),
"Use my recordings to build speech tools" (optional). Buttons "I agree" / "Not now". Stored as an append-only
`VoiceConsent` row with the text's SHA-256 and version.

**Disclosure in the data policy and runbook**: a row in `docs/DEPLOY_LINODE.md` "What still leaves the server":
"Browser speech recognition (Chrome Web Speech): the annotator's voice, sent by the browser to Google, only on
dictation projects, only with that person's consent" (D-V2). Record-only projects send nothing to third parties.

**Community data governance (Indigenous and minority languages)**, for the owner (D-V1): who controls the recordings
(the speakers keep their rights; the project holds a licence to use them; a community body such as a Kokborok language
society is consulted before any release, following the CARE principles: collective benefit, authority to control,
responsibility, ethics); which licence a release would use (CC BY 4.0 is the default proposal; NC or a community
licence are alternatives); whether withdrawal after a release only affects future releases; adults only (18+); storage
in India; how speakers learn about uses of their data.

---

## 6. Security

| Threat | Control | Test |
|---|---|---|
| Microphone blocked by policy, or used by an embedded frame | app host `Permissions-Policy: microphone=(self)`; API host `microphone=()`; no third-party frames | Caddy config check (`caddy adapt` + header assertions) in the backend repo; e2e `cspServer` mirrors the header |
| Upload abuse: size | Caddy `request_body` 5 MB on `/assist/voice/clips*`; Django 4 MiB check | `test_upload` 413 |
| Upload abuse: rate, disk exhaustion | per-account minute/hour throttles, daily seconds, quota, free-space guard (507) | `test_upload` 429, 507 with mocked `disk_usage` |
| Content sniffing / polyglots | magic-byte allowlist; stored type from the sniff; `X-Content-Type-Options: nosniff` (Caddy); `Content-Disposition: inline`; never served from the app origin | `test_upload` 415 for HTML/SVG/ZIP bytes with an audio MIME |
| Path traversal | server-made storage key; file name ignored; resolved path inside the base dir | `test_upload` with `../../x.webm` file name |
| IDOR on audio | integer ids through `ScopedViewSetMixin`; `visible_audio_clips`; 404 out of scope; no public URL; audio fetched with the JWT and played from a `blob:` URL | route sweep (`foreign_ids()` gains the four ViewSets), body sweep, `test_audio_read` |
| XSS from ASR text | ASR text rendered only as React text; inserted with `.value`; never `innerHTML` (ESLint rules and `securitySinks.test.js` already enforce) | Jest: a draft `<img src=x onerror=…>` renders as text; e2e `__pwned` check |
| Prompt or data injection | ASR text is data; V1 sends it to no model; V3 quotes it as data in any prompt | review checklist |
| Transcripts or tokens in logs | no request bodies logged; ids and sizes only; text never in query strings | `test_logging`: distinctive transcript string absent from all captured log records |
| Consent bypass | server checks consent switches on upload and suggestion; frontend only mirrors | `test_consent` |
| Hold-out bypass | server refuses uploads and suggestions for arm `none` | `test_policy` |
| Mass assignment | serializers whitelist fields; `user`, `project`, `status`, `storage_key`, `sha256` never writable | `test_wave3_mass_assignment` style test |
| Celery jobs with foreign ids | jobs take only ids the view already scoped; the body sweep captures queued jobs | body sweep |
| Third-party egress | Web Speech only on dictation projects with consent; documented | runbook row; e2e asserts no request leaves to unknown hosts (existing `privacyGuard` pattern) |

---

## 7. Quality and measurement

### 7.1 Metrics (per project, language, engine, arm, annotator; computed server-side)

| Metric | Definition |
|---|---|
| Acceptance rate | `draft_inserted + draft_edited_inserted` / `draft_shown` |
| As-is rate | `draft_inserted` / `draft_shown` (inserted without editing in the card) |
| Discard rate | `draft_discarded` / `draft_shown` |
| Undo rate | `insert_undone` / inserted |
| Post-edit CER | `Levenshtein(dictated, final) / max(1, len(final))` on NFC text with zero-width characters removed and `|` → `।` for Bengali, where `dictated` = the inserted drafts of the task concatenated; reported only where dictation coverage ≥ 0.8 |
| Dictation coverage | inserted characters / final text length (capped at 1) |
| Post-edit WER | `jiwer` WER on whitespace tokens, same filter (less meaningful for dialect spelling; CER is primary [R 12.8]) |
| Seconds per source word | `Annotation.lead_time` (wall clock) / words in `task.data.input_text`; tasks with lead time over 30 min trimmed |
| Voice share of time | `voice_ms / (lead_time * 1000)` |
| Review outcome | share of the annotator's submissions accepted as is, with minor changes, with major changes, or sent back; reviewer CER annotator → final |
| Reliability | sessions, error kinds, conflict rate, upload failures and retries, p95 upload time |

### 7.2 Hold-out design

- Arm draw: `HMAC-SHA256(VOICE_HOLDOUT_SECRET, "voice:<project id>:<user id>:<task id>") mod 100 < holdout_percent` →
  `none`, else `voice`; stored in `AssistAssignment` at the first settings call, so it never changes for that pair
  (Potato's salted per-pair draw [R deep-dive 2.3]). The secret lives in the server environment only.
- Default window 4 weeks at 10%; Shoonya has no gold tasks, so no gold items to force into the control group (noted).
- Comparisons: seconds per source word (median, bootstrap 95% CI of the ratio voice/none), review outcomes, reviewer
  CER, per language; reported only when each arm has at least 50 tasks.
- Anchoring is weaker for dictation than for MT pre-fill (the translator speaks the content), but voice drafts can
  still pull toward standard spellings in dialect hint mode: V2-5 measures it with the same arms.
- Log `position_in_session` (first-three-items effects [R deep-dive 1, item 15]).

### 7.3 Report

V1: `python manage.py voice_report --project <id> [--since YYYY-MM-DD] [--json]` prints the 7.1 table and the hold-out
comparison. V2: `GET /assist/projects/<id>/voice/report/` (editors) and an Operate-style report page in the app.

### 7.4 Phase 1 success criteria (proposed; owner may change them)

Measured over the 4-week window on Bengali projects, tasks with at least 15 source words:

1. **Speed**: median seconds per source word in the voice arm ≤ 0.80 x the hold-out arm, bootstrap 95% CI upper bound
   below 1.0, with at least 200 voice-arm and 50 hold-out tasks.
2. **Usefulness**: acceptance rate ≥ 60% of shown drafts; median post-edit CER ≤ 25% where coverage ≥ 0.8.
3. **No quality loss**: the share of voice-arm submissions accepted with major changes or sent back is not more than 3
   percentage points above the hold-out arm.
4. **Integrity**: zero drafts saved without Insert; zero clips stored without consent; zero foreign-data findings in the
   sweeps.
5. **Reliability**: ≥ 99% of clips uploaded within 24 h; conflict rate and error rate reported per browser.
6. **Dialect record mode**: at least 2 hours of kept dialect audio linked to final text in the window (flywheel
   started).

---

## 8. Testing strategy (test-first, per repo)

### 8.1 Frontend unit and integration (Jest + Testing Library, `npm run test:ci`, CI job `unit`)

| Suite | Proves |
|---|---|
| `src/voice/lsf/target.test.js` | shape A and B found from DOM fixtures copied from the 1.4.0 markup; names needing `CSS.escape`; disabled and read-only skipped; several candidates → focused or none; config parsing |
| `src/voice/lsf/insert.test.js` | a React-controlled textarea's state follows the native setter + `input`; anchor, selection replace, append fallback; Undo rules |
| `src/voice/slash/trigger.test.js` | token rules (line start, after space; not `1/2`, `a/voice`); composition guard (`compositionstart` … `end`, `keyCode 229`); Enter/Tab/Escape/arrows only while the menu is open; token removal |
| `src/voice/machine.test.js` | the 2.3 table, transition by transition |
| `src/voice/engine/webSpeech.test.js` | with `FakeSpeechRecognition`: interim/final, Android duplicate de-dup, restart, error mapping, stop flush |
| `src/voice/capture/audioCapture.test.js` | with `FakeMediaRecorder` and a fake `getUserMedia`: container choice (Apple UA → no options), chunks, min/max/silence, release on `visibilitychange` and unmount |
| `src/voice/capture/conflictProbe.test.js` | conflict verdicts and storage |
| `src/voice/api.test.js` | exact request bodies; idempotent retry with the same `client_clip_id`; flush timeout; outbox through an injectable storage |
| `src/voice/ui/*.test.jsx` | bar, card, slash menu, consent: labels, states, keyboard-only path, reduced motion, XSS-as-text, 360 px variant (`setViewportWidth` from the 3a-1 kit) |

Fakes live in `src/voice/testing/fakes.js` (jsdom has no `MediaRecorder`, `getUserMedia`, `AudioContext` or
`SpeechRecognition`).

### 8.2 Playwright (mocked API, production build, CI job `e2e`)

- Two new projects in `playwright.config.js`: `voice-desktop` (Desktop Chrome) and `voice-mobile` (Pixel 7 at
  360 x 740), `testMatch: /voice.*\.spec\.js/`, `permissions: ["microphone"]`, launch args
  `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`, where the
  WAV (a few seconds of 16-bit PCM tone) is generated at config load into `test-results/`, so no binary is committed.
- Web Speech is stubbed with `page.addInitScript` (a fake `webkitSpeechRecognition` that emits scripted Bengali
  results); no test hook ships in the production bundle.
- `e2e/voice-lsf-contract.spec.js` (V0-1): insertion reaches `POST /annotation/` (shape A) and `PATCH /annotation/<id>/`
  (shape B), after Add and after a task change.
- `e2e/voice.spec.js` (V1-F6): dictate → consent → listening → stop → draft → Insert → Submit (annotation body has the
  text; clip upload body starts with WebM magic; suggestion and event bodies exact); `/voice` + Enter; Discard (DELETE
  called, box unchanged); pending draft blocks submit; record mode on a Sylheti project (clip uploaded, box unchanged);
  permission denied (mocked `getUserMedia` rejection); no Web Speech → record instead; upload failure then retry and
  flush at submit; page hidden → mic tracks ended; hold-out → hidden with the message; keyboard-only path; at 360 px:
  sticky bar, no horizontal scroll, targets ≥ 44 px.
- Axe (`@axe-core/playwright`, WCAG 2 A and AA) **scoped to `[data-voice-root]`** in idle, listening, draft and consent
  states (LS's own screen has pre-existing violations that are phase 4-5 work and must not mask ours).
- CSP: the voice flow added to `e2e/csp.spec.js` under the enforced policy (zero violations: no inline script, no
  worklet, `blob:` playback); `e2e/support/cspServer.js` also sends the app host's `Permissions-Policy`.

### 8.3 Backend (Django `TestCase`, `docker compose -f docker-compose-test.yml run --rm web python manage.py test assist shoonya_backend --noinput`)

| Suite | Proves |
|---|---|
| `assist/tests/test_models.py` | immutability of `Suggestion` (only redaction allowed), append-only events and links, unique keys, cascades |
| `assist/tests/test_migrations.py` | `makemigrations --check` clean; `sqlmigrate` of each `assist` migration touches no other app's table |
| `assist/tests/test_policy.py` | language → mode table; project override; kill switch; hold-out determinism, persistence, secret dependence; arm enforced on upload |
| `assist/tests/test_consent.py` | append-only; version change re-asks; switches enforced; withdrawal effects |
| `assist/tests/test_upload.py` | WebM, Ogg and MP4 header fixtures accepted; wrong magic 415; MIME mismatch 400; 413; duration and plausibility 400; idempotent repeat; not assigned 404; frozen 403; mode off 403; path traversal; quota and free-space 507; throttles 429; daily seconds 429; JSON body 400 |
| `assist/tests/test_audio_read.py` | speaker yes; another annotator 404; editor yes; other organisation 404; withdrawn 404; headers |
| `assist/tests/test_events.py` | batch limits, idempotency, unknown kinds 400, foreign suggestion ids 404, `draft_inserted` keeps the clip |
| `assist/tests/test_linking.py` | open task → non-final link; review accept → final link to the reviewer's annotation; super-check change → new final row; parity with `process_task` |
| `assist/tests/test_retention.py` | purge of abandoned, discarded and withdrawn clips; redaction; time mocked through `django.utils.timezone.now` (no `freezegun` in the image) |
| `assist/tests/test_export.py` | manifest fields; only consented, final, not withdrawn; pseudonymous speakers; no e-mail anywhere in the output |
| `assist/tests/test_logging.py` | no transcript or token in captured logs |
| `shoonya_backend/tests/test_wave3_route_sweep.py`, `test_wave4_body_sweep.py` | the four new ViewSets classified and swept; no new `KNOWN_500` |
| (V2) `assist/tests/test_asr.py` | the Celery transcribe task with `FakeEngine`: success, timeout, engine error, queue routing to `asr`, result stored as an immutable suggestion |

### 8.4 What runs in CI

| Layer | Where | Required check |
|---|---|---|
| Jest (voice suites) | frontend `unit` | yes (existing) |
| Playwright `voice-desktop`, `voice-mobile`, contract spec, scoped axe | frontend `e2e` (mocked) | yes (existing job; new projects added to its command) |
| CSP voice test | frontend `e2e` CSP step | yes |
| Real backend flow (upload and settings against the pinned backend) | frontend `e2e-real` after stage 3.0-5 and a pin bump | yes, once 3.0-5 exists |
| Backend tests incl. sweeps | backend: new job from V1-B0 running the docker-compose test stack | yes (owner adds it to the required checks, D8 pattern) |
| `black --check` | backend `linters.yml` | existing |
| Caddy config check | backend: V1-O1 job (`caddy adapt` + `jq` assertions) | yes |
| Manual device checklist | owner, at V0-2 and V1-R1 | no |

### 8.5 Manual device checklist (V0-2 and V1-R1)

| Device | Checks |
|---|---|
| Android Chrome, mid-range (owner's phone) | Bengali dictation quality on 5 passages; simultaneous recording (conflict probe verdict); restart beeps; sticky bar above the keyboard; screen lock mid-recording; Gboard Bengali typing with `/voice` |
| Android Chrome, low-end (about Rs 8,000) | same, plus CPU heat and lag during a 5-minute session; upload on a throttled network (DevTools remote "Slow 3G") |
| iPhone Safari (latest iOS) | `webkitSpeechRecognition` present? Bengali? MediaRecorder container and bitrate; record mode end to end; consent dialog; VoiceOver names |
| Desktop Chrome (Windows with Avro, macOS) | `/voice` with Avro phonetic (composition guard), Ctrl/Cmd+Shift+Enter, Escape, Add after Insert, TalkBack/NVDA smoke |
| Desktop Firefox | record-only path, playback |
| Slow or no network | offline message, record instead, outbox upload after reload |

Phones need a secure context: Android over USB with `adb reverse tcp:3010 tcp:3010` (the phone then opens
`http://localhost:3010`); iPhone needs HTTPS (a locally trusted certificate made with `mkcert` on the LAN, or the live
server after V1-O1).

---

## 9. Phasing and rollout (details, efforts and card order: `voice-implementation-plan.md`)

| Phase | Scope | Exit criteria | Sessions |
|---|---|---|---|
| V0 spike | hook on the real annotator screen (contract spec); capture lab and device matrix; behind a build flag | insertion reaches the annotation POST/PATCH in both shapes; device matrix filled; D-V4 answered | 2 |
| V1 MVP | mic + `/voice`; Web Speech; pending draft; audio + event log; consent; Bengali/Hindi/English dictation; record-and-attach for dialects and Tripura languages; backend app, storage, export and report commands; deploy; rollout | 7.4 criteria measured; owner go after the pilot | 16 |
| V2 | server ASR path (default off) + iOS/Firefox via server; reviewer and super-checker screens; dialect hint (opt-in); report page; offline outbox; CPU engine benchmark | server path working with one engine; iOS dictation via server; report page used by the owner | 9 |
| V3 | TM and glossary suggestions in the same draft card; multi-field targeting (QA, conversation, summary, audit); dialect hints from evaluated models | TM acceptance measured with hold-out; at least one more project type with voice | 7 |
| V4 | self-hosted fine-tuned dialect and Kokborok ASR from collected pairs | per-variety CER on held-out speakers beats the standard-Bengali scaffold by an agreed margin; served behind the server engine | 6-10 (plus GPU hours, and only after 10-50 h of audio per variety) |

Rollout: `VOICE_ENABLED` server switch (default false) → per-project `mode` (default off) → per-person consent and a
"Hide dictation for me" switch. The deployment serves the owner's own organisation [U: not counted on the live database],
so the server switch acts as the organisation-wide flag; if a second organisation is added, an additive `VoiceOrganizationSettings` row (enabled, default off) sits
between the two. Stages: owner pilot on a test project (1 week, desktop Chrome and Android Chrome);
3-5 Bengali translators plus one dialect project in record mode, hold-out on (4 weeks); then every Bengali, Hindi and
English translation project. Rollback: project mode off or `VOICE_ENABLED=false` (instant, no deploy); a frontend
release rollback with the puller (stage 3.0-8); migrations are additive and stay. Monitoring: the daily report command
(errors by kind, upload failures, conflicts, disk usage), 4xx/5xx counts on `/assist/` in the gunicorn access log, the
disk check added to the existing freshness timer.

---

## 10. Open decisions for the owner (ordered by when they block work)

| ID | Question | Recommended default | Why | Blocks |
|---|---|---|---|---|
| D-V1 | What do annotators consent to, and who controls the recordings? | Opt-in per person with three switches (5.10); audio kept privately on the project's server; used to build and evaluate speech tools for Tripura languages; no public release without a separate decision with community consultation (CARE); a release would use CC BY 4.0 with pseudonymous speakers; withdrawal at any time deletes audio within 24 h (affects only future releases after a release); adults only | Voice is personal data, the languages are community heritage, and consent cannot be added after collection | V1-B2 (consent model and text), V1-F5 (copy) |
| D-V2 | May Chrome's speech service (audio goes to Google) be used for standard Bengali, Hindi and English projects? | Yes, only on those projects, only with each person's "browser speech service" consent, disclosed in the UI and in the runbook's "What still leaves the server"; never for dialect, Kokborok or other Tripura-language projects | It is the only free, fast, phone-ready engine today; dialect and Indigenous-language audio stays on our server | V1-F2 (engine enabled), V1-R1 |
| D-V3 | Where is audio stored and for how long? | Local disk volume on the server, 40 GB quota, 10 GB minimum free; encrypted daily copy plus weekly full archive to the existing off-box bucket under its own prefix and lifecycle (not the 30-day rule of the database dumps); abandoned clips 7 days, discarded at once, kept clips until withdrawal or a 12-month review | Small volumes (about 11 MB per hour); no new cloud dependency; durable | V1-B3, V1-O1 |
| D-V4 | On phones that cannot recognise and record at once, prefer text or audio? | Text (dictation works; that phone does not save audio in dictation projects); record mode is unaffected | The translator's speed is the feature's first value; dialect audio, the scarce data, is never affected | V1-F2 (ask with the V0-2 device results) |
| D-V5 | Run a hold-out measurement? | Yes: 10% of (annotator, task) pairs without voice for the first 4 weeks; annotators are told "some tasks have dictation off" (not which); success criteria 7.4 | Without it, time savings cannot be separated from task length and self-selection | V1-R1 |
| D-V6 | Which server ASR engine first (V2)? | None on the 8 GB server by default; evaluate an OpenAI-compatible endpoint on the Mac or an on-demand RunPod pod; enable the CPU IndicConformer-Bengali engine only if the 100-clip benchmark gives CER ≤ 15% and RTF ≤ 0.5; a paid API (Sarvam) only with your approval of the egress and a monthly cap (Rs 2,000) | Bengali Whisper is weak; memory is tight; paid APIs send audio out | V2-1, V2-2 |
| D-V7 | Show a standard-Bengali hint in dialect projects (V2)? | Off; pilot on one dialect project with 2 native translators for a week; keep only if it saves time without standard spellings creeping into reviewed text (measured with edit distance and the hold-out) | Standardising bias would contaminate the dialect corpus [R 12.4] | V2-5 |

Planner defaults (not owner decisions, open to correction): `bn-IN` as the default Bengali recognizer with a `bn-BD`
switch; maximum session 5 minutes; Escape stops but never discards; English UI copy kept in one file for a later
Bengali translation.

## 11. Not designed here: Hugging Face integration

Importing datasets from and exporting them to the Hugging Face Hub is a **different feature** (dataset sync, not voice).
Pointer only: the V1 export (5.8: `manifest.jsonl` + `audio/` + `datasheet.md`) is shaped so that a later Hub export can
wrap it (an `audiofolder`-style layout), but no Hub calls, tokens or design belong to this feature.

## 12. What could not be verified (and who verifies it)

| Item | Card |
|---|---|
| The native-setter insert reaching LS's store and the annotation POST/PATCH at runtime (source read only) | V0-1 |
| The OCR formula handler firing in translation shape-B textareas (code reading says yes) | V0-1 |
| Web Speech Bengali support and quality on Chrome desktop and Android; iOS Safari Bengali; Edge | V0-2 |
| Simultaneous recognition and recording on Android; `start(MediaStreamTrack)` availability; Android duplicate finals and restart behaviour | V0-2 |
| MediaRecorder container, MP4 brand and bitrate on iOS; Chrome's real Opus bitrate at 24 kbps | V0-2 |
| Web Speech traffic not being subject to the page's CSP `connect-src` | V0-2 (CSP-enforced lab run on Chrome) |
| Caddy nested `request_body` limits with a matcher; snippet arguments | V1-O1 (`caddy adapt`, curl) |
| Backend `tests.yml` failing in GitHub Actions (only the missing file was seen) | V1-B0 |
| Server disk size (plan sheet says 160 GB) | V1-O1 (`df -h`) |
| The exact task statuses after "to be revised" and super-check paths (final-text rule) | V1-B5 |
| LS tip still marking committed lines with `data-testid="textarea-region"` (upgrade path) | at the LSF upgrade |
| CPU speed and Bengali accuracy of faster-whisper, IndicConformer, Omnilingual on the server | V2-8 |
| Bhashini and Sarvam terms for production use | V2-2 |
