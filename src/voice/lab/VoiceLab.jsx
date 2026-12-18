import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createAudioCapture, mapMediaError } from "../capture/audioCapture";
import { createWebSpeechEngine } from "../engine/webSpeech";
import { buildReport, conflictVerdict, describeClip, probeEnvironment } from "./labReport";

// V0-2: the voice lab (docs/voice/tasks/V0-2.md, docs/voice/device-checklist.md). A page a tester opens on a phone
// or a laptop to measure what the browser really does: microphone capture, MediaRecorder container and bitrate,
// Web Speech dictation, and both at once. Dev and test builds only (REACT_APP_VOICE_LAB=1). It calls no API, needs
// no login, and sends nothing anywhere: the recording is played back from a blob: URL and leaves the device only if
// the tester presses "Download recording"; the report holds facts and counts, no audio and no transcript.

const LANGUAGES = ["bn-IN", "bn-BD", "hi-IN", "en-IN", "en-US"];
const BOTH_WINDOW_MS = 4000;
const FLAT_LEVEL = 0.005;
const QUALITY = ["", "1", "2", "3", "4", "5"];

const box = { border: "1px solid #888", padding: 12, margin: "12px 0", overflowWrap: "anywhere" };
const button = { minHeight: 48, minWidth: 48, padding: "8px 16px", margin: "4px 8px 4px 0", fontSize: "1rem" };
const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 };

const yesNo = (value) => (value ? "yes" : "no");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function Fact({ label, id, value, dataValue }) {
  return (
    <div>
      {label}:{" "}
      <strong data-testid={id} data-value={dataValue}>
        {value}
      </strong>
    </div>
  );
}

export default function VoiceLab() {
  const environment = useMemo(() => probeEnvironment(window), []);
  const [lang, setLang] = useState("bn-IN");
  const [micState, setMicState] = useState("idle"); // idle | recording | released
  const [level, setLevel] = useState(0);
  const [recording, setRecording] = useState(null); // facts about the last clip
  const [recordingNote, setRecordingNote] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [errors, setErrors] = useState([]);

  const [dictState, setDictState] = useState("idle");
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [dictRestarts, setDictRestarts] = useState(0);
  const [dictLog, setDictLog] = useState([]);
  const [speechFacts, setSpeechFacts] = useState(null);

  const [bothRunning, setBothRunning] = useState(false);
  const [both, setBoth] = useState(null);
  const [trackProbe, setTrackProbe] = useState("not run");

  const [tester, setTester] = useState({ device: "", bengali1: "", bengali2: "", bengali3: "", hindi: "", english: "", beeps: false, notes: "" });
  const [copyNote, setCopyNote] = useState("");

  const capture = useRef(null);
  const engine = useRef(null);
  const speechRun = useRef(null); // counters of the running dictation
  const urlRef = useRef("");

  const addError = useCallback((text) => setErrors((list) => [...list, text]), []);
  const log = useCallback((text) => setDictLog((list) => [...list.slice(-39), `${new Date().toISOString().slice(11, 19)} ${text}`]), []);

  const showClip = useCallback((clip) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = clip ? URL.createObjectURL(clip.blob) : "";
    setAudioUrl(urlRef.current);
    setRecording(describeClip(clip));
  }, []);

  const newCapture = useCallback(
    () =>
      createAudioCapture({
        onReleased: (reason, clip) => {
          // the page was hidden: the browser may take the microphone anyway; we let go and keep what we had
          showClip(clip);
          setMicState("released");
          setRecordingNote("Stopped because you left the page.");
        },
      }),
    [showClip]
  );

  // ---- recording ----------------------------------------------------------------------------------------
  const startRecording = async () => {
    setRecordingNote("");
    capture.current = newCapture();
    try {
      await capture.current.start();
      setMicState("recording");
    } catch (error) {
      addError(`recording: ${mapMediaError(error)} (${error.name})`);
      setRecordingNote(`Could not start: ${mapMediaError(error)} (${error.name}).`);
      setMicState("idle");
    }
  };

  const stopRecording = async () => {
    const clip = await capture.current.stop();
    showClip(clip);
    setMicState("released");
  };

  useEffect(() => {
    if (micState !== "recording") return undefined;
    const timer = setInterval(() => setLevel(capture.current ? capture.current.level() : 0), 100);
    return () => {
      clearInterval(timer);
      setLevel(0);
    };
  }, [micState]);

  // ---- dictation ----------------------------------------------------------------------------------------
  const startDictation = () => {
    setFinalText("");
    setInterimText("");
    setDictRestarts(0);
    setDictLog([]);
    speechRun.current = { interim: 0, final: 0, finalChars: 0, restarts: 0, errors: [], firstResultMs: null, startedAt: performance.now() };
    const run = speechRun.current;
    const speech = createWebSpeechEngine();
    engine.current = speech;
    speech.on("interim", ({ text }) => {
      run.interim += 1;
      if (run.firstResultMs === null) run.firstResultMs = Math.round(performance.now() - run.startedAt);
      setInterimText(text);
      log(`interim (${text.length} chars)`);
    });
    speech.on("final", ({ text }) => {
      run.final += 1;
      run.finalChars += text.length;
      if (run.firstResultMs === null) run.firstResultMs = Math.round(performance.now() - run.startedAt);
      setFinalText((previous) => (previous ? `${previous} ${text}` : text));
      setInterimText("");
      log(`final (${text.length} chars)`);
    });
    speech.on("error", ({ code, raw }) => {
      run.errors.push(code);
      addError(`dictation: ${code} (${raw})`);
      log(`error ${code} (${raw})`);
    });
    speech.on("state", ({ state }) => {
      setDictState(state);
      log(`state ${state}`);
      if (state === "restarting") {
        run.restarts += 1;
        setDictRestarts(run.restarts);
      }
    });
    speech.on("end", () => {
      setSpeechFacts({
        lang,
        interimCount: run.interim,
        finalCount: run.final,
        finalChars: run.finalChars,
        restarts: run.restarts,
        firstResultMs: run.firstResultMs,
        errors: run.errors,
      });
    });
    setDictState("starting");
    speech.start({ lang });
  };

  const stopDictation = async () => {
    await engine.current.stop();
  };

  // ---- both at once -------------------------------------------------------------------------------------
  const startBoth = async () => {
    setBothRunning(true);
    setBoth(null);
    setRecordingNote("");
    const problems = [];
    let results = 0;
    let flatMs = 0;
    let peak = 0;
    const speech = createWebSpeechEngine();
    const support = await speech.isSupported({ lang });
    const microphone = newCapture();
    capture.current = microphone;
    try {
      await microphone.start(); // the recorder first, then the recognizer (spec 4.4 step 2)
      setMicState("recording");
    } catch (error) {
      problems.push(mapMediaError(error));
      addError(`both: microphone ${mapMediaError(error)} (${error.name})`);
      setBoth({ verdict: `not tested: microphone ${mapMediaError(error)}`, results: 0, peak: 0, flatMs: 0, errors: problems });
      setBothRunning(false);
      return;
    }
    if (support.supported) {
      speech.on("interim", () => (results += 1));
      speech.on("final", () => (results += 1));
      speech.on("error", ({ code }) => {
        problems.push(code);
        addError(`both: ${code}`);
      });
      speech.start({ lang });
    }
    const started = performance.now();
    while (performance.now() - started < BOTH_WINDOW_MS) {
      await sleep(100);
      const current = microphone.level();
      peak = Math.max(peak, current);
      flatMs = current < FLAT_LEVEL ? flatMs + 100 : 0;
    }
    if (support.supported) await speech.stop();
    const clip = await microphone.stop();
    showClip(clip);
    setMicState("released");
    setBoth({
      verdict: conflictVerdict({ speechAvailable: support.supported, errors: problems, results, flatMs }),
      results,
      peak: Number(peak.toFixed(3)),
      flatMs,
      errors: problems,
      speechSupport: support.supported ? "yes" : support.reason,
    });
    setBothRunning(false);
  };

  // Feature probe for spec 4.4 step 1: does start() accept a MediaStreamTrack?
  const probeTrackStart = async () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setTrackProbe("no speech recognition in this browser");
      return;
    }
    const microphone = createAudioCapture();
    try {
      const { stream } = await microphone.start();
      const recognizer = new Recognition();
      recognizer.lang = lang;
      try {
        recognizer.start(stream.getAudioTracks()[0]);
        setTrackProbe(`start(track) did not throw (start.length = ${Recognition.prototype.start.length})`);
        recognizer.abort();
      } catch (error) {
        setTrackProbe(`start(track) threw ${error.name}`);
      }
    } catch (error) {
      setTrackProbe(`microphone ${mapMediaError(error)}`);
    } finally {
      microphone.dispose();
    }
  };

  // ---- leaving the page --------------------------------------------------------------------------------
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && engine.current) {
        engine.current.stop();
        log("page hidden: dictation stopped");
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [log]);

  useEffect(
    () => () => {
      if (capture.current) capture.current.dispose();
      if (engine.current) engine.current.abort();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  // ---- the report --------------------------------------------------------------------------------------
  const report = useMemo(
    () =>
      JSON.stringify(
        buildReport({
          environment: { ...environment, trackProbe },
          recording,
          speech: speechFacts,
          both: both && { verdict: both.verdict, results: both.results, peakLevel: both.peak, flatMs: both.flatMs, errors: both.errors },
          errors,
          tester,
        }),
        null,
        2
      ),
    [environment, trackProbe, recording, speechFacts, both, errors, tester]
  );

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopyNote("Copied.");
    } catch (error) {
      setCopyNote("The browser did not allow copying. Select the text below and copy it by hand.");
    }
  };

  const setNote = (key) => (event) => setTester((t) => ({ ...t, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 16, boxSizing: "border-box" }}>
      <h1>Voice lab</h1>
      <p>
        Test page for dictation and recording. Nothing here is sent anywhere: the recording stays on this device (it is
        played back from this page) unless you press Download. Say a test phrase from the checklist; do not say
        private things.
      </p>

      <section style={box} aria-labelledby="env-h">
        <h2 id="env-h">This browser</h2>
        <Fact label="Browser" id="env-family" value={environment.userAgentFamily} />
        <Fact label="Secure context (needed for the microphone)" id="env-secure" value={yesNo(environment.secureContext)} />
        <Fact label="getUserMedia" id="env-getusermedia" value={yesNo(environment.getUserMedia)} />
        <Fact label="MediaRecorder" id="env-mediarecorder" value={yesNo(environment.mediaRecorder)} />
        <Fact
          label="Speech recognition"
          id="env-speech"
          value={environment.speechRecognition ? (environment.speechPrefixed ? "yes (webkit prefix)" : "yes") : "no"}
        />
        <Fact label="SpeechRecognition.start() length" id="env-start-length" value={String(environment.startLength)} />
        <Fact label="Wake lock" id="env-wakelock" value={yesNo(environment.wakeLock)} />
        <Fact label="Visual viewport" id="env-viewport" value={yesNo(environment.visualViewport)} />
        <h3>Recording formats this browser accepts</h3>
        {Object.entries(environment.mimeSupport).map(([type, ok]) => (
          <Fact key={type} label={type} id={`env-mime-${type}`} value={yesNo(ok)} />
        ))}
      </section>

      <section style={box} aria-labelledby="rec-h">
        <h2 id="rec-h">Recording test</h2>
        <div style={row}>
          {micState === "recording" ? (
            <button type="button" style={button} onClick={stopRecording}>
              Stop recording
            </button>
          ) : (
            <button type="button" style={button} onClick={startRecording} disabled={bothRunning}>
              Test recording
            </button>
          )}
          <span>
            Microphone: <strong data-testid="mic-state">{micState}</strong>
          </span>
        </div>
        <div aria-hidden="true" style={{ height: 12, background: "#ddd", margin: "8px 0" }}>
          <div data-testid="level-meter" style={{ height: "100%", width: `${Math.round(level * 100)}%`, background: "#2e7d32" }} />
        </div>
        {recordingNote && <p data-testid="rec-note">{recordingNote}</p>}
        {recording && (
          <div>
            <Fact label="Type" id="rec-type" value={recording.mimeType} />
            <Fact label="Size (bytes)" id="rec-size" value={String(recording.bytes)} dataValue={recording.bytes} />
            <Fact label="Duration (ms)" id="rec-duration" value={String(recording.durationMs)} dataValue={recording.durationMs} />
            <Fact label="Bytes per second" id="rec-bytes-per-second" value={String(recording.bytesPerSecond)} dataValue={recording.bytesPerSecond} />
            <Fact label="Bytes per minute" id="rec-bytes-per-minute" value={String(recording.bytesPerMinute)} dataValue={recording.bytesPerMinute} />
            <Fact label="Peak level (0 to 1)" id="rec-peak" value={String(recording.peakLevel)} dataValue={recording.peakLevel} />
            <Fact label="Too short (under 1 s)" id="rec-tooshort" value={yesNo(recording.tooShort)} />
            <Fact label="Silent" id="rec-silent" value={yesNo(recording.silent)} />
          </div>
        )}
        {audioUrl && (
          <div>
            <audio data-testid="rec-audio" controls src={audioUrl} style={{ width: "100%" }} />
            <a href={audioUrl} download="voice-lab-test.audio" style={{ display: "inline-block", minHeight: 48, lineHeight: "48px" }}>
              Download recording (test data, stays on this device unless you share it)
            </a>
          </div>
        )}
      </section>

      <section style={box} aria-labelledby="dict-h">
        <h2 id="dict-h">Dictation test</h2>
        <label>
          Language{" "}
          <select value={lang} onChange={(event) => setLang(event.target.value)} style={{ minHeight: 48 }}>
            {LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <div style={row}>
          {dictState === "listening" || dictState === "starting" || dictState === "restarting" ? (
            <button type="button" style={button} onClick={stopDictation}>
              Stop dictation
            </button>
          ) : (
            <button type="button" style={button} onClick={startDictation} disabled={bothRunning}>
              Test dictation
            </button>
          )}
          <span>
            State: <strong data-testid="dict-state">{dictState}</strong>, restarts: <strong data-testid="dict-restarts">{dictRestarts}</strong>
          </span>
        </div>
        <p>
          Final: <span data-testid="dict-final" lang={lang.split("-")[0]} dir="auto">{finalText}</span>
        </p>
        <p style={{ color: "#666", fontStyle: "italic" }}>
          Interim: <span data-testid="dict-interim" lang={lang.split("-")[0]} dir="auto">{interimText}</span>
        </p>
        <details>
          <summary>Event log</summary>
          <pre data-testid="dict-log" style={{ whiteSpace: "pre-wrap", margin: 0 }}>
            {dictLog.join("\n")}
          </pre>
        </details>
      </section>

      <section style={box} aria-labelledby="both-h">
        <h2 id="both-h">Both at once</h2>
        <p>Starts the recorder, then the recognizer, and reports the first 4 seconds. Speak a phrase while it runs.</p>
        <button type="button" style={button} onClick={startBoth} disabled={bothRunning || micState === "recording"}>
          Test both at once
        </button>
        <button type="button" style={button} onClick={probeTrackStart} disabled={bothRunning}>
          Probe start(track)
        </button>
        <Fact label="start(track) probe" id="track-probe" value={trackProbe} />
        {bothRunning && <p>Running... speak now.</p>}
        {both && (
          <div>
            <Fact label="Verdict" id="both-verdict" value={both.verdict} />
            <Fact label="Recognition results" id="both-results" value={String(both.results)} dataValue={both.results} />
            <Fact label="Recorder peak level" id="both-peak" value={String(both.peak)} dataValue={both.peak} />
            <Fact label="Recorder flat for (ms)" id="both-flat" value={String(both.flatMs)} dataValue={both.flatMs} />
            <Fact label="Errors" id="both-errors" value={both.errors.length ? both.errors.join(", ") : "none"} />
          </div>
        )}
      </section>

      <section style={box} aria-labelledby="report-h">
        <h2 id="report-h">Report</h2>
        <p>Tester notes (optional, do not enter personal details):</p>
        <label>
          Device (model and Android or iOS version){" "}
          <input value={tester.device} onChange={setNote("device")} style={{ minHeight: 48, maxWidth: "100%" }} />
        </label>
        <div style={row}>
          {[
            ["bengali1", "Bengali 1"],
            ["bengali2", "Bengali 2"],
            ["bengali3", "Bengali 3"],
            ["hindi", "Hindi"],
            ["english", "English"],
          ].map(([key, label]) => (
            <label key={key}>
              {label} (1 to 5){" "}
              <select value={tester[key]} onChange={setNote(key)} style={{ minHeight: 48 }}>
                {QUALITY.map((q) => (
                  <option key={q} value={q}>
                    {q || "-"}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label style={{ display: "block", margin: "8px 0" }}>
          <input type="checkbox" checked={tester.beeps} onChange={setNote("beeps")} /> I heard beeps when dictation restarted
        </label>
        <label style={{ display: "block" }}>
          Notes
          <textarea value={tester.notes} onChange={setNote("notes")} rows={3} style={{ width: "100%", boxSizing: "border-box" }} />
        </label>
        <button type="button" style={button} onClick={copyReport}>
          Copy report
        </button>
        {copyNote && <span data-testid="copy-note">{copyNote}</span>}
        <textarea data-testid="report-json" readOnly value={report} rows={12} style={{ width: "100%", boxSizing: "border-box", fontFamily: "monospace" }} aria-label="Report JSON" />
      </section>
    </main>
  );
}
