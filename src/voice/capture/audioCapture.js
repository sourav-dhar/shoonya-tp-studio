// Microphone capture for the voice layer (design spec 4.3, after Common Voice). First version, written for the V0-2
// lab; V1-F2 hardens it. Everything the browser provides is injectable, so the Jest tests run on fakes.
//
//   const capture = createAudioCapture();
//   const { stream, mimeType } = await capture.start();   // getUserMedia + MediaRecorder + a level meter
//   capture.level();                                      // 0..1 RMS from an AnalyserNode (no AudioWorklet: CSP)
//   const clip = await capture.stop();                    // { blob, mimeType, durationMs, peakLevel, tooShort, silent }
//   capture.dispose();                                    // release everything (unmount, task change)

const CHUNK_MS = 1000;
const MIN_DURATION_MS = 1000;
const SILENCE_PEAK = 0.01;
const LEVEL_SAMPLE_MS = 100; // 10 Hz
const OPUS_BITRATE = 24000;
const CONSTRAINTS = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
};

/** Safari and every browser on iOS (they all use WebKit), also iPadOS in desktop mode. */
export function isAppleWebKit(userAgent = "") {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && /Safari/.test(userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(userAgent);
}

const isFirefox = (userAgent = "") => /Firefox|FxiOS/.test(userAgent) && !isAppleWebKit(userAgent);

/** What to try, in order, and the container to assume when the browser reports none. */
function containerPlan(userAgent, MediaRecorder) {
  if (isAppleWebKit(userAgent)) return { options: null, fallbackMime: "audio/mp4" }; // Safari: no options at all
  const wanted = isFirefox(userAgent) ? "audio/ogg;codecs=opus" : "audio/webm;codecs=opus";
  const fallbackMime = isFirefox(userAgent) ? "audio/ogg" : "audio/webm";
  if (typeof MediaRecorder?.isTypeSupported === "function" && MediaRecorder.isTypeSupported(wanted)) {
    return { options: { mimeType: wanted, audioBitsPerSecond: OPUS_BITRATE }, fallbackMime };
  }
  return { options: null, fallbackMime };
}

/** getUserMedia failures as the codes of design spec 2.8. */
export function mapMediaError(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "permission";
    case "NotFoundError":
    case "OverconstrainedError":
      return "no-microphone";
    case "NotReadableError":
    case "AbortError":
      return "audio-capture";
    default:
      return "unknown";
  }
}

const namedError = (name, message) => Object.assign(new Error(message), { name });

/**
 * @param {object} [deps] every browser API the capture touches, for tests: navigator, MediaRecorder, AudioContext,
 *   document, now (ms clock), onReleased(reason, clip) (called when the page was hidden and the microphone was let go).
 */
export function createAudioCapture(deps = {}) {
  const nav = deps.navigator ?? window.navigator;
  const MediaRecorderCtor = deps.MediaRecorder ?? window.MediaRecorder;
  const AudioContextCtor = deps.AudioContext ?? window.AudioContext ?? window.webkitAudioContext;
  const doc = deps.document ?? window.document;
  const now = deps.now ?? (() => performance.now());

  let stream = null;
  let recorder = null;
  let context = null;
  let analyser = null;
  let samples = null;
  let timer = null;
  let wakeLock = null;
  let chunks = [];
  let startedAt = 0;
  let peak = 0;
  let fallbackMime = "audio/webm";
  let finished = null; // the promise of the clip being finalised

  const sampleLevel = () => {
    if (!analyser) return 0;
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const v = (samples[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sum / samples.length));
    if (rms > peak) peak = rms;
    return rms;
  };

  /** Lets go of the microphone, the audio context, the timer, the wake lock and the listener. Idempotent. */
  const releaseResources = () => {
    if (timer) clearInterval(timer);
    timer = null;
    doc?.removeEventListener("visibilitychange", onVisibility);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (context && context.state !== "closed") {
      Promise.resolve(context.close()).catch(() => {});
    }
    context = null;
    analyser = null;
    wakeLock?.release?.().catch?.(() => {});
    wakeLock = null;
  };

  const buildClip = (durationMs) => {
    const first = chunks.find((chunk) => chunk.type)?.type;
    const mimeType = recorder?.mimeType || first || fallbackMime;
    const blob = new Blob(chunks, { type: mimeType });
    return {
      blob,
      mimeType,
      durationMs,
      peakLevel: peak,
      tooShort: durationMs < MIN_DURATION_MS,
      silent: peak < SILENCE_PEAK,
    };
  };

  function stop() {
    if (finished) return finished;
    if (!recorder) return Promise.resolve(null);
    const durationMs = Math.round(now() - startedAt);
    sampleLevel();
    const active = recorder;
    finished = new Promise((resolve) => {
      active.onstop = () => {
        const clip = buildClip(durationMs);
        recorder = null;
        resolve(clip);
      };
    });
    if (active.state !== "inactive") active.stop();
    else active.onstop();
    // The microphone goes off now, not when the final chunk has been delivered.
    releaseResources();
    return finished;
  }

  function onVisibility() {
    if (doc?.visibilityState !== "hidden") return;
    stop().then((clip) => deps.onReleased?.("hidden", clip));
  }

  async function start() {
    if (recorder || stream) dispose();
    if (!nav?.mediaDevices?.getUserMedia || !MediaRecorderCtor) {
      throw namedError("NotSupportedError", "This page cannot use the microphone (no getUserMedia or MediaRecorder).");
    }
    finished = null;
    chunks = [];
    peak = 0;
    stream = await nav.mediaDevices.getUserMedia(CONSTRAINTS);

    if (AudioContextCtor) {
      try {
        context = new AudioContextCtor();
        analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        context.createMediaStreamSource(stream).connect(analyser);
        samples = new Uint8Array(analyser.fftSize);
        await context.resume(); // iOS creates the context suspended
        timer = setInterval(sampleLevel, LEVEL_SAMPLE_MS);
      } catch (error) {
        analyser = null; // recording works without a level meter
      }
    }

    const plan = containerPlan(nav.userAgent ?? "", MediaRecorderCtor);
    fallbackMime = plan.fallbackMime;
    recorder = plan.options ? new MediaRecorderCtor(stream, plan.options) : new MediaRecorderCtor(stream);
    recorder.ondataavailable = (event) => {
      if (event?.data && event.data.size > 0) chunks.push(event.data);
    };
    startedAt = now();
    recorder.start(CHUNK_MS);

    doc?.addEventListener("visibilitychange", onVisibility);
    try {
      wakeLock = (await nav.wakeLock?.request?.("screen")) ?? null; // best effort; ignored where unsupported
    } catch (error) {
      wakeLock = null;
    }
    return { stream, mimeType: recorder.mimeType || plan.options?.mimeType || fallbackMime };
  }

  function dispose() {
    if (recorder && recorder.state !== "inactive") {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.stop();
    }
    recorder = null;
    releaseResources();
  }

  return {
    start,
    stop,
    level: sampleLevel,
    /** The highest level seen since start (0..1). */
    peak: () => peak,
    release: dispose,
    dispose,
    get recording() {
      return Boolean(recorder);
    },
  };
}
