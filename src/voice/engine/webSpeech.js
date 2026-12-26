// Browser speech recognition (Web Speech API) behind the DictationEngine events of design spec 4.1-4.2.
// First version, written for the V0-2 lab; V1-F2 hardens it.
//
//   const engine = createWebSpeechEngine();
//   engine.on("interim", ({ text }) => ...);  engine.on("final", ({ text, confidence }) => ...);
//   engine.on("error", ({ code, raw }) => ...); engine.on("state", ({ state }) => ...); engine.on("end", () => ...);
//   engine.start({ lang: "bn-IN" });  await engine.stop();  engine.abort();
//
// "final" carries only the NEW text of a final result. Chrome for Android can repeat an earlier final as the start of
// the next one; there, and only there, those words are not passed on twice.

const ANDROID = /Android/;
const WEBVIEW = /; wv\)|FBAN|FBAV|Instagram/;
// Errors after which starting again cannot help.
const FATAL = new Set(["permission", "audio-capture", "language", "network"]);

/** Recognizer error codes as the codes of design spec 4.1. */
export function mapSpeechError(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "permission";
    case "no-speech":
      return "no-speech";
    case "network":
      return "network";
    case "language-not-supported":
      return "language";
    case "audio-capture":
      return "audio-capture";
    case "aborted":
      return "aborted";
    default:
      return "unknown";
  }
}

const globalRecognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;

/**
 * @param {object} [options] SpeechRecognition (constructor), maxRestarts (20), restartDelayMs (250),
 *   stopTimeoutMs (1500), userAgent, secureContext: all injectable for tests.
 */
export function createWebSpeechEngine(options = {}) {
  const Recognition = options.SpeechRecognition ?? globalRecognition();
  const maxRestarts = options.maxRestarts ?? 20;
  const restartDelayMs = options.restartDelayMs ?? 250;
  const stopTimeoutMs = options.stopTimeoutMs ?? 1500;
  const userAgent = options.userAgent ?? window.navigator?.userAgent ?? "";
  const secureContext = options.secureContext ?? window.isSecureContext;

  const handlers = { interim: new Set(), final: new Set(), error: new Set(), state: new Set(), end: new Set() };
  const emit = (name, payload) => handlers[name].forEach((handler) => handler(payload));

  let recognition = null;
  let running = false;
  let stopping = false;
  let aborted = false;
  let fatal = false;
  let restarts = 0;
  let restartTimer = null;
  let stopTimer = null;
  let stopWaiters = [];
  let lastFinalIndex = -1;
  let lastFinalText = "";
  let session = { lang: "", track: undefined };

  const begin = () => {
    // A new recognition session numbers its results from 0 again.
    lastFinalIndex = -1;
    lastFinalText = "";
    try {
      if (session.track && recognition.start.length > 0) recognition.start(session.track);
      else recognition.start();
    } catch (error) {
      running = false;
      emit("error", { code: "unknown", raw: error?.name ?? String(error) });
      finish();
    }
  };

  const finish = () => {
    clearTimeout(restartTimer);
    clearTimeout(stopTimer);
    const wasRunning = running;
    running = false;
    emit("state", { state: "stopped" });
    if (wasRunning || stopWaiters.length) emit("end", {});
    const waiters = stopWaiters;
    stopWaiters = [];
    waiters.forEach((resolve) => resolve());
  };

  const onResult = (event) => {
    const { results } = event;
    for (let i = event.resultIndex; i < results.length; i += 1) {
      const result = results[i];
      if (!result.isFinal || i <= lastFinalIndex) continue;
      lastFinalIndex = i;
      const text = String(result[0].transcript).trim();
      // Whole words only: "the" is not a repeat at the start of "then".
      const repeats = ANDROID.test(userAgent) && lastFinalText && `${text} `.startsWith(`${lastFinalText} `);
      const tail = repeats ? text.slice(lastFinalText.length).trim() : text;
      lastFinalText = text;
      if (tail) emit("final", { text: tail, confidence: result[0].confidence });
    }
    const interim = [];
    for (let i = Math.max(0, lastFinalIndex + 1); i < results.length; i += 1) {
      if (!results[i].isFinal) interim.push(String(results[i][0].transcript).trim());
    }
    if (interim.length) emit("interim", { text: interim.join(" ") });
  };

  const onError = (event) => {
    const code = mapSpeechError(event.error);
    if (code === "aborted" && (aborted || stopping)) return; // we asked for it
    if (FATAL.has(code)) fatal = true;
    emit("error", { code, raw: event.error });
  };

  const onEnd = () => {
    if (aborted || stopping || fatal || restarts >= maxRestarts) {
      finish();
      return;
    }
    restarts += 1;
    emit("state", { state: "restarting" });
    restartTimer = setTimeout(() => {
      if (stopping || aborted) return;
      begin();
    }, restartDelayMs);
  };

  return {
    id: "webspeech",
    produces: "text",

    async isSupported() {
      if (!Recognition) return { supported: false, reason: "no-api" };
      if (secureContext === false) return { supported: false, reason: "insecure" };
      if (WEBVIEW.test(userAgent)) return { supported: false, reason: "webview" };
      return { supported: true };
    },

    /** Never call without a user gesture (the browser asks for the microphone). `track`: see spec 4.4 step 1. */
    start({ lang, continuous = true, interim = true, track } = {}) {
      if (!Recognition) {
        emit("error", { code: "unknown", raw: "no-api" });
        return;
      }
      stopping = false;
      aborted = false;
      fatal = false;
      restarts = 0;
      session = { lang, track };
      recognition = new Recognition();
      recognition.lang = lang;
      recognition.continuous = continuous;
      recognition.interimResults = interim;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => emit("state", { state: "listening" });
      recognition.onresult = onResult;
      recognition.onerror = onError;
      recognition.onend = onEnd;
      running = true;
      emit("state", { state: "starting" });
      begin();
    },

    /** Graceful: the last final is delivered, then "end". Resolves on end (or after a timeout, by aborting). */
    stop() {
      stopping = true;
      clearTimeout(restartTimer);
      if (!recognition || !running) {
        finish();
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        stopWaiters.push(resolve);
        recognition.stop();
        stopTimer = setTimeout(() => {
          recognition.abort();
          finish();
        }, stopTimeoutMs);
      });
    },

    /** Drops pending text. */
    abort() {
      aborted = true;
      clearTimeout(restartTimer);
      if (recognition && running) recognition.abort();
    },

    on(event, handler) {
      handlers[event].add(handler);
      return () => handlers[event].delete(handler);
    },
  };
}
