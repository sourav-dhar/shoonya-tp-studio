// Pure helpers of the voice lab (V0-2): what the browser is, which MIME types it records, and the JSON report the
// tester copies. The report holds facts and counts only: never audio, never a blob: URL, never the transcript.

export const CANDIDATE_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/aac",
  "audio/mpeg",
  "audio/wav",
];

/** "Chrome 126 on Android": the browser family, major version and platform, from the user agent. */
export function userAgentFamily(userAgent = "") {
  const browsers = [
    ["Edge", /Edg(?:e|A|iOS)?\/(\d+)/],
    ["Opera", /OPR\/(\d+)/],
    ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /Version\/(\d+)[\d.]*.*Safari/],
  ];
  const found = browsers.find(([, pattern]) => pattern.test(userAgent));
  const browser = found ? `${found[0]} ${userAgent.match(found[1])[1]}` : "Unknown browser";
  let platform = "unknown platform";
  if (/Android/.test(userAgent)) platform = "Android";
  else if (/iPhone|iPad|iPod/.test(userAgent)) platform = "iOS";
  else if (/Macintosh/.test(userAgent)) platform = "macOS";
  else if (/Windows/.test(userAgent)) platform = "Windows";
  else if (/Linux|X11/.test(userAgent)) platform = "Linux";
  const webview = /; wv\)|FBAN|FBAV|Instagram/.test(userAgent) ? " (in-app browser)" : "";
  return `${browser} on ${platform}${webview}`;
}

/** What the page can see of the browser. `win` is injectable for tests. */
export function probeEnvironment(win = window) {
  const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
  const Recorder = win.MediaRecorder;
  return {
    userAgentFamily: userAgentFamily(win.navigator.userAgent),
    secureContext: Boolean(win.isSecureContext),
    getUserMedia: Boolean(win.navigator.mediaDevices && win.navigator.mediaDevices.getUserMedia),
    mediaRecorder: Boolean(Recorder),
    speechRecognition: Boolean(Recognition),
    speechPrefixed: Boolean(!win.SpeechRecognition && win.webkitSpeechRecognition),
    // Does start() take an argument? (a MediaStreamTrack, spec 4.4 step 1)
    startLength: Recognition ? Recognition.prototype.start.length : null,
    audioContext: Boolean(win.AudioContext || win.webkitAudioContext),
    wakeLock: Boolean(win.navigator.wakeLock),
    visualViewport: Boolean(win.visualViewport),
    mimeSupport: Object.fromEntries(
      CANDIDATE_MIME_TYPES.map((type) => [type, Boolean(Recorder && Recorder.isTypeSupported && Recorder.isTypeSupported(type))])
    ),
  };
}

/** Plain facts of one finished clip. */
export function describeClip(clip) {
  if (!clip) return null;
  const seconds = clip.durationMs / 1000;
  const bytesPerSecond = seconds > 0 ? Math.round(clip.blob.size / seconds) : 0;
  return {
    mimeType: clip.mimeType,
    bytes: clip.blob.size,
    durationMs: clip.durationMs,
    bytesPerSecond,
    bytesPerMinute: bytesPerSecond * 60,
    peakLevel: Number(clip.peakLevel.toFixed(3)),
    tooShort: clip.tooShort,
    silent: clip.silent,
  };
}

/**
 * The verdict of spec 4.4 step 2. Conflict when the recognizer reports audio-capture or permission after the
 * recorder started, or the recorder stays flat (under 0.005 for 3 s) while results arrive.
 */
export function conflictVerdict({ speechAvailable, errors, results, flatMs }) {
  if (!speechAvailable) return "not tested: no speech recognition in this browser";
  if (errors.includes("audio-capture") || errors.includes("permission")) return "conflict: the recognizer was refused the microphone";
  if (flatMs >= 3000 && results > 0) return "conflict: the recorder went silent while recognition worked";
  if (results === 0) return "inconclusive: no recognition results arrived (speak, or check the language)";
  return "no conflict";
}

/** The report the tester copies. */
export function buildReport({ environment, recording, speech, both, errors, tester }) {
  return {
    generatedAt: new Date().toISOString(),
    userAgentFamily: environment.userAgentFamily,
    environment,
    recording,
    speech,
    both,
    errors,
    verdicts: {
      recording: recording ? (recording.silent ? "silent" : recording.tooShort ? "too short" : "ok") : "not tested",
      dictation: speech ? (speech.finalCount > 0 ? "ok" : speech.errors.length ? "errors" : "no results") : "not tested",
      simultaneous: both ? both.verdict : "not tested",
    },
    tester,
  };
}
