# Voice lab device checklist (V0-2)

For the owner, on their own devices. About 45 minutes for one Android phone, 20 for an iPhone, 10 for each laptop
browser. The automated tests prove the page and the plumbing with a fake microphone; **only this checklist shows what
real phones and the real Bengali recognizer do** (see `docs/voice/spike-v0-2-devices.md`, "Not proven").

Print this page or keep it open on the laptop. Tick boxes as you go, then fill the results template at the end.

## 0. Privacy: read once

- The lab page calls **no API**, needs **no login**, and sends **nothing** to any server of ours. A recording is played
  back from the device's own memory. It leaves the device only if you press "Download recording" and then share the file.
- The report you copy holds **facts and counts** (browser, formats, sizes, levels, error names). It never contains audio
  or what you said; only how many characters of text came back.
- **Chrome's dictation sends your voice to Google** while "Test dictation" or "Test both at once" runs (that is how
  Chrome's recognizer works; spec 4.2 and decision D-V2). Say only the test phrases below, not private things.
- The recordings are test data. Delete downloaded files when done; the page keeps nothing after you close it.
- If you use a tunnel (section 2, option B), the page's address is reachable by anyone who has it while the tunnel
  runs. The page holds no data and no secrets, but stop the tunnel (Ctrl+C) when you finish.
- Do not put names, phone numbers or e-mail addresses in the "Device" or "Notes" boxes; "Pixel 7, Android 14" is enough.

## 1. Build the lab on the laptop (once)

From the frontend repository (this branch):

```
npm ci --legacy-peer-deps          # only if node_modules is missing
npm run build:lab                  # a normal build with the voice lab switched on (REACT_APP_VOICE_LAB=1)
```

`npm run build` (the real build) does not contain the lab; `npm run check:voice-lab -- build --absent` proves it.
For laptop-only testing you can instead run `REACT_APP_VOICE_LAB=1 npm start` and open
`http://localhost:3000/#/voice-lab`.

## 2. Open the lab on a phone

The microphone needs a **secure context**: `https://`, or `http://localhost`. A plain `http://<laptop address>` URL does
**not** work: the lab shows "Secure context: no" and recording fails.

**Option A: Android over USB (simplest, no certificate).**

1. On the phone: Settings, About phone, tap "Build number" 7 times; Developer options, switch on USB debugging.
2. Plug the phone into the laptop; accept the debugging prompt on the phone.
3. On the laptop (only your own machine listens, nobody else can reach it):
   ```
   npx serve -s build -l tcp://127.0.0.1:3010
   adb reverse tcp:3010 tcp:3010
   ```
4. In Chrome on the phone open `http://localhost:3010/#/voice-lab`.

**Option B: any phone, through a temporary HTTPS tunnel that you start and stop.**

1. `npx serve -s build -l tcp://127.0.0.1:3010`
2. In a second terminal start a quick tunnel with a tool you already trust, for example `cloudflared tunnel --url
   http://localhost:3010` (or `ngrok http 3010`). It prints an `https://` address.
3. On the phone open that address followed by `/#/voice-lab`.
4. Press Ctrl+C in both terminals when finished. Do not leave a tunnel running unattended.

**Option C: iPhone (or any phone) on your home network, with a local certificate.**

1. Install `mkcert`; run `mkcert -install`, then `mkcert localhost <your-laptop-LAN-address>` in a folder **outside**
   the repository (the key files must never be committed).
2. `npx serve -s build -l 3010 --ssl-cert <cert.pem> --ssl-key <key.pem>` (this one listens on the network).
3. Put the mkcert root certificate (`mkcert -CAROOT` shows the folder, file `rootCA.pem`) on the iPhone (AirDrop),
   install the profile, then Settings, General, About, Certificate Trust Settings: switch on full trust.
4. In Safari open `https://<your-laptop-LAN-address>:3010/#/voice-lab`.
5. Afterwards remove the profile from the phone and stop `serve`.

On the page, the "This browser" panel must say **Secure context: yes**, **getUserMedia: yes**, **MediaRecorder: yes**.
If not, fix the access route first.

## 3. Test phrases

Say each phrase at normal speed, in a quiet room, phone about 20 cm from the mouth. Bengali, Hindi and English phrases
are for the dictation test; the dialect lines are for "Test recording" only (record-only: the recognizer is not used).

| # | Language (lab setting) | Phrase |
|---|---|---|
| B1 | Bengali (`bn-IN`, then `bn-BD`) | আমি আজ সকালে বাজারে গিয়েছিলাম এবং কিছু তাজা সবজি কিনেছি। |
| B2 | Bengali | দয়া করে আগামীকাল বিকেল তিনটার মধ্যে প্রতিবেদনটি জমা দিন। |
| B3 | Bengali | আজকের আবহাওয়া খুব সুন্দর, আকাশ পরিষ্কার এবং হালকা হাওয়া বইছে। |
| B4 (long, optional) | Bengali | Read three sentences of a news paragraph, about 30 seconds, without stopping. |
| H1 | Hindi (`hi-IN`) | मैं आज सुबह बाज़ार गया था और कुछ ताज़ी सब्ज़ियाँ खरीदीं। |
| H2 | Hindi | कृपया कल शाम तीन बजे तक रिपोर्ट जमा कर दीजिए। |
| H3 | Hindi | भारत में कई भाषाएँ बोली जाती हैं और हर भाषा की अपनी पहचान है। |
| E1 | English (`en-IN`, then `en-US`) | I went to the market this morning and bought some fresh vegetables. |
| E2 | English | Please submit the report by three o'clock tomorrow afternoon. |
| E3 | English | The weather is lovely today, the sky is clear and there is a light breeze. |

**Dialect lines, record-only (no recognizer).** The point is the recording, not the words. A native speaker should say
two or three sentences in their own natural way: what they did today; a question to a neighbour ("Where are you
going?"); counting one to ten. As a starting example for Sylheti (indicative spelling, the speaker should use their own
wording): "আপনে কিতা করইন? আইজ বাজারো গেছলাম।" Do the same for any other variety you have a speaker for (Chittagonian,
Noakhali, Mymensingh, Cumilla, Dhakaiya, Kokborok). Use "Test recording" for 20 to 30 seconds each; play it back and
note whether the voice is clear. Write "not tested" if no speaker is available.

## 4. What to do on each device

Do the steps in order. After each test note the result on the page itself (the numbers are on screen) and in the
template at the end. Press **Copy report** at the end of every device session and paste the JSON into the results.

### Android Chrome, the owner's phone (about 45 min)

- [ ] 1. Environment: note the browser version, Secure context, SpeechRecognition (yes/no), start() length, and which
      recording formats say "yes".
- [ ] 2. **Test recording**: record 60 seconds of speaking (read B4). Note Type (container), Size, **Bytes per minute**,
      Peak level, Silent (should be no). Play it back: is it clear?
- [ ] 3. **Test dictation**, language `bn-IN`: say B1, B2, B3 one at a time, pausing 3 seconds after each. Rate the text
      1 to 5 for each passage in the report boxes (1 = unusable, 5 = fully correct). Note: grey interim words appear
      while speaking? Does the recognizer stop by itself after a sentence ("restarts" counter goes up)? Do you hear a
      **beep** at each restart (tick the box in the report)?
- [ ] 4. Repeat step 3 with `bn-BD`. Same passages, ratings, restarts.
- [ ] 5. Repeat with Hindi (H1 to H3) and English `en-IN` (E1 to E3).
- [ ] 6. **Test both at once**, three times, `bn-IN`: press the button and speak B1 right away. Note the Verdict each
      time (the three answers should agree), the number of recognition results, the Recorder peak level, and any errors.
- [ ] 7. **Probe start(track)**: note the line it prints.
- [ ] 8. **Screen lock**: start "Test recording", speak, press the power button to lock the screen, wait 10 seconds,
      unlock. What does the lab say (microphone state, the note "Stopped because you left the page")? Does the playback
      contain what you said before locking?
- [ ] 9. **Switch app**: start "Test recording", switch to another app for 10 seconds, come back. Same questions.
- [ ] 10. Dialect lines (record-only): record one speaker, play back.
- [ ] 11. Press **Copy report**, paste it into a note, keep it.

### Android Chrome, a second or low-end phone (optional, same steps; add)

- [ ] During the 5-minute read (B4 repeated for 5 minutes in "Test recording"): does the phone get hot or lag?
- [ ] In Chrome on the laptop open `chrome://inspect`, choose the phone, DevTools, Network, throttle "Slow 3G": does
      dictation still return text? (Chrome's recognizer needs the network.)

### iPhone Safari (about 20 min; needs option C or B)

- [ ] 1. Environment: SpeechRecognition **yes or no** (look for "webkit prefix")? Which recording formats say "yes"?
- [ ] 2. **Test recording**, 60 seconds: Type (container, expect `audio/mp4`), Size, **Bytes per minute**, Peak level.
      Play it back inside the page: does it play?
- [ ] 3. If SpeechRecognition is yes: **Test dictation** with `bn-IN` (it may refuse, say "not allowed" or "language not
      supported"): note exactly what the page shows, and with `hi-IN` and `en-IN`.
- [ ] 4. Lock the screen during a recording (as in Android step 8).
- [ ] 5. **Copy report**. (If Copy is blocked, select the text in the box and copy by hand.)

### Desktop Chrome, macOS and Windows (about 10 min each)

- [ ] Open `http://localhost:3000/#/voice-lab` (or the built lab served locally). Do steps 2 to 7 of the Android list
      with the laptop microphone; note whether `bn-IN` and `bn-BD` give different text.
- [ ] Windows only, if you use Avro Phonetic: nothing to test in the lab (it is a typing test for the later slash
      command).

### Desktop Firefox (about 5 min)

- [ ] Environment: SpeechRecognition should say **no**. **Test recording**: Type should be `audio/ogg;codecs=opus`;
      note the size per minute and play it back.

### Edge (optional)

- [ ] Same as desktop Chrome; note whether Bengali works.

## 5. Results template

Copy this into `docs/voice/spike-v0-2-devices.md` (or send it to the planner), one block per device.

```
Device:               (model, Android or iOS version, browser and version; no personal details)
Date:
Access route used:    A USB / B tunnel / C local certificate / laptop
Secure context, getUserMedia, MediaRecorder:       yes / no
SpeechRecognition present (prefix?), start() length:
Recording formats that say "yes":
Recording: container (Type), bytes per minute (60 s clip), peak level, played back OK (yes/no):
Dictation bn-IN: quality B1 / B2 / B3 (1 to 5), interim shown (yes/no), restarts seen, beeps heard (yes/no), errors:
Dictation bn-BD: quality B1 / B2 / B3, notes:
Dictation hi-IN: quality H1 / H2 / H3:
Dictation en-IN: quality E1 / E2 / E3:
Both at once, three runs: verdicts, results counts, recorder peak, errors:
start(track) probe line:
Screen lock during recording: what the lab showed, playback has the earlier speech (yes/no):
Switch app during recording: same:
Dialect recording (variety, played back OK yes/no):
5-minute session: heat or lag (low-end phone only):
Slow 3G dictation (optional):
Anything surprising:
Report JSON:          (paste)
```

## 6. Then tell the planner

Send the filled blocks (or just the pasted report JSON plus the ratings) and answer the one open question,
**D-V4**: "On a phone where dictating and recording cannot run at the same time, keep the **text** (dictation works, that
phone does not save audio in dictation projects) or the **audio** (the phone records and dictation is off)?" Default
if you do not answer: **text**. Record-only dialect projects are not affected either way.
