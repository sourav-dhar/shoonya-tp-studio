# V0-2: capture lab and device matrix

Card: `docs/voice/tasks/V0-2.md` (spec sections 4.1-4.4, 8.2, 8.5). Branch `voice/v0-2-device-lab` (the card's name was
`voice/v0-2-capture-lab`). Device protocol and printable checklist: `docs/voice/device-checklist.md`.

**Status: the lab, the adapters and the automated tests are done. The real-device matrix is NOT filled: it needs the
owner's phone (about 45 minutes).** Every cell below that says "not tested" is open on purpose. Nothing in this file about
phones, iOS, Bengali recognition quality or Chrome's real recognizer has been measured.

## What was built

| Piece | Where | What it does |
|---|---|---|
| Audio capture | `src/voice/capture/audioCapture.js` | `getUserMedia` (echo cancellation, noise suppression, auto gain, mono), `MediaRecorder` with the container chosen per browser (webm/opus at 24 kbps; ogg/opus on Firefox; **no options on any WebKit browser**), one-second chunks, an `AnalyserNode` level meter at 10 Hz (no AudioWorklet: CSP), too-short (under 1 s) and silent (peak under 0.01) flags, the microphone released on stop, on page hidden and on dispose. |
| Web Speech adapter | `src/voice/engine/webSpeech.js` | `interim` / `final` / `error` / `state` / `end` events; only new finals (an Android-style final that repeats the previous one as a prefix adds only its tail); restart on `end` up to 20 times 250 ms apart, none after `stop()` or a fatal error; error mapping; graceful `stop()`; optional `MediaStreamTrack` to `start()`. |
| Fakes | `src/voice/testing/fakes.js` | `FakeSpeechRecognition`, `FakeMediaRecorder`, a fake `getUserMedia`, `FakeAudioContext`/`FakeAnalyser`. |
| Lab page | `src/voice/lab/VoiceLab.jsx`, route `/#/voice-lab` in `src/web.route.js` | Panels: This browser (secure context, formats, `start()` length), Recording test (level bar, type, bytes per minute, peak, blob: playback, optional download), Dictation test (language, interim and final text, restart counter, event log), Both at once (recorder first, then recognizer; 4-second verdict per spec 4.4; a `start(track)` probe), Report (tester ratings and a copyable JSON of facts and counts). Only in builds with `REACT_APP_VOICE_LAB=1`; calls no API; sends nothing. |
| Fake microphone | `e2e/support/fakeAudio.js`, `playwright.config.js` | A 3 s, 48 kHz, 16-bit, 440 Hz WAV generated at config load (git-ignored `e2e/.generated/`; not `test-results/`, which Playwright empties before the run) fed to Chromium with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture`. New projects `voice-desktop`, `voice-mobile` (Pixel 7 at 360 x 740) and `voice-csp`. |
| Guards | `scripts/check-voice-lab.js`, CI job `production-build` | The normal bundle contains no lab strings and no lab chunk (checked: 63 files in the normal build, 65 in the lab build). |

## What is proven (automated, desktop Chromium, fake microphone)

| Claim | Evidence |
|---|---|
| Capture works end to end: the recorder produces `audio/webm;codecs=opus`, a non-empty blob, a measured level above silence, and a clip the browser can decode and play from a `blob:` URL | `voice-lab.spec.js` "recording test", projects `voice-desktop` and `voice-mobile` |
| Every track of every stream the page opened is `ended` after Stop, and after the page is hidden (the clip so far is kept and playable) | "the microphone is released when the page is hidden" |
| Dictation plumbing: a stubbed recognizer's interim and final events reach the page; `lang` is passed through; the adapter restarts a recognizer that ends by itself | "dictation test", "restarts when the recognizer ends by itself" |
| "Both at once" starts the recorder first, then the recognizer, and prints the verdict, result count, recorder peak and errors | "both at once" |
| The report is JSON with browser family, container, bytes per second, errors and verdicts, and contains no `blob:` URL and none of the dictated text | "copy report" |
| No horizontal scroll at 1440 and at 360 px, with results on screen | "no horizontal scroll" |
| Under the **enforced** Content-Security-Policy of `e2e/support/csp.js` (`script-src 'self'`, no inline script, no eval): recording with the analyser, `blob:` playback and the stubbed dictation produce **zero** violations and no page error | `voice-lab-enforced.spec.js`, project `voice-csp` |
| The container/option choice per browser, chunking, too-short and silent flags, release on stop/hidden/dispose, the Web Speech event logic and error map | 43 Jest tests (`audioCapture.test.js` 15, `webSpeech.test.js` 19, `labReport.test.js` 9) |

Measured on desktop Chromium 160 (headless shell, macOS) with the fake tone and the requested 24 kbps: a 9.9 s clip was
30,951 bytes = **3,125 bytes per second, 187,500 bytes per minute (about 25 kbps, 0.18 MB per minute)**. The same build
reports `MediaRecorder.isTypeSupported` yes for `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4` and
`audio/mp4;codecs=mp4a.40.2`, no for `audio/ogg;codecs=opus`, `audio/aac`, `audio/mpeg`, `audio/wav`; and
`SpeechRecognition.prototype.start.length` is **0** (so the `start(track)` argument path is, in this build, not
advertised). Chromium's real recognizer in this headless environment produced neither results nor an error in 4 seconds
("Both at once" verdict: inconclusive); it says nothing about a real Chrome with a microphone and network.

## Not proven until the owner runs the phone checklist

| Open question (spec section 12) | Why the automated run cannot answer it |
|---|---|
| Web Speech Bengali support and quality on Chrome desktop and Chrome Android; iOS Safari Bengali; Edge | The fake microphone plays a tone, and the recognizer is stubbed. Recognition quality needs a real voice and the real recognizer. |
| Recognition and recording at the same time on Android (the conflict verdict); whether `start(MediaStreamTrack)` exists; duplicate finals and restart behaviour on Android | Needs Chrome on a real Android phone; the stub emits the behaviour the adapter was written for (the Android duplicate is only a unit test). |
| MediaRecorder container, MP4 brand and bitrate on iOS Safari; whether `webkitSpeechRecognition` exists there and what it does with Bengali | No iPhone or WebKit browser was available. The code path (no options, `audio/mp4` fallback) is tested only on fakes. |
| Chrome's real bitrate at 24 kbps on a phone with speech (the 25 kbps above is a constant tone on desktop) | Speech is variable; phones may differ. |
| Beeps on recognizer restart, behaviour on screen lock and app switch, heat and lag in a 5-minute session, dictation on a slow network | Physical device behaviour. |
| Web Speech traffic and the page's CSP `connect-src` (expected: no violation) | Only the stubbed recognizer ran under the enforced policy. Run the lab on the enforced-policy server (`node e2e/support/cspServer.js 4174 build`) with real Chrome, or watch `chrome://inspect` for CSP errors during a dictation. |
| Everything on Firefox and Edge | Not run. |

## Device matrix (to fill from `docs/voice/device-checklist.md`)

| Device / browser | Secure route used | Dictation `bn-IN` (3 passages, 1-5) | `bn-BD` | Hindi | English | Recorder + recognizer at once | Container, MP4 brand | Bytes per minute | Restart behaviour, beeps | Screen lock, app switch | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Desktop Chromium 160, fake microphone (automated) | localhost | n/a (stub) | n/a | n/a | n/a | n/a (stub: no conflict) | `audio/webm;codecs=opus` | 187,500 (tone) | stub only | hidden page releases the microphone | proves wiring only |
| Android Chrome, owner's phone | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | |
| Android Chrome, second or low-end phone | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | optional |
| iPhone Safari | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | needs HTTPS (option C or B) |
| Desktop Chrome, real microphone (macOS, Windows) | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | n/a | |
| Desktop Firefox | not tested | n/a (no API) | n/a | n/a | n/a | n/a | not tested | not tested | n/a | n/a | record-only path |
| Edge | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | not tested | n/a | optional |

## Conclusions so far (provisional)

- **Spec 4.3 (capture)** is implementable as written: the capture module passes its tests and works against a real
  `MediaRecorder` in Chromium. The size caps (4 MiB, 5 minutes) fit Opus at about 25 kbps (5 minutes is about 0.94 MB;
  4 MiB would hold about 22 minutes); **MP4/AAC on iOS is unmeasured**, so the cap stays unconfirmed for Safari.
- **Spec 4.4 (conflict)** cannot be decided without a phone. The lab reports the verdict of step 2 and probes step 1;
  `start.length` is 0 in Chromium 160 desktop. Keep the V1 design (probe on first use, per-profile verdict).
- **Spec 8.2** is as written, with two corrections: the fake WAV is generated into `e2e/.generated/` (not
  `test-results/`), and `voice-csp` is a third project so the lab runs under the enforced policy.
- **Spec 12 rows for V0-2:** "Web Speech traffic and `connect-src`", the Bengali, Android, iOS and bitrate rows stay
  **open** (reasons above). Not answered: Chrome desktop and Android Bengali quality, iOS container and bitrate.

## D-V4 (to ask with the device results)

"On a phone where dictating and recording cannot run at the same time, keep the text or the audio?" Recommended and
**default (applied until the owner answers): text** (dictation works; that phone does not save audio in dictation
projects; record-mode projects are unaffected). State: **pending**, to be asked with the filled matrix.
