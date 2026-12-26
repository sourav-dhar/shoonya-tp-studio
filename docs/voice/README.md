# Voice typing (trial)

A microphone button under the text box on the annotator screen. The browser turns speech into text; the text waits as a draft until the
person presses **Insert**, which writes it into the box, so that Draft, Update, Submit and auto-save send it like
typed text. Edit and Discard work on the draft.

It is a trial: only builds with `REACT_APP_VOICE_LAB=1` have it. `.env` sets 0, `build:e2e` sets 1, and CI checks both
(`scripts/check-voice-lab.js`).

| Target language of the task | What the button does |
|---|---|
| Bengali, Hindi, English | listens (`bn-IN`, `hi-IN`, `en-IN`) |
| any other, including the Bengali dialects and Kokborok | says voice typing is not available yet |
| none set | says the project has no target language |

The dialects get no recognizer on purpose: standard Bengali recognition would turn a dialect into the standard
language.

Screens: the annotator screen (`LSF.jsx`) of translation projects and of custom forms with a text question. With
several text boxes, the button sits under the first one and moves to the box the person clicks in.

**Privacy.** Chrome sends the voice to Google to turn it into text, and the screen says so next to the button. This
app records, uploads and stores no audio.

**Code.** `src/voice/`: `VoiceTyping.jsx` (button and draft), `useHomeBox.js` (keeps them under the box, inside
Label Studio's block for the question), `engine/webSpeech.js` (the recognizer), `lsf/` (finding
Label Studio's box and writing into it), `language.js`, `copy.js`.

**Not built yet:** review and super-check screens, audio recording and upload, consent records, a guard that stops
Submit while a draft is pending, Undo of an insert, typing `/voice`.

**Run it locally:** build with `REACT_APP_VOICE_LAB=1` and `REACT_APP_BASE_URL` set to a local backend, and serve the
build on `localhost` (a browser gives the microphone only to `localhost` or HTTPS).
