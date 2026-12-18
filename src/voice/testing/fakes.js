// Test doubles for the browser APIs the voice layer uses. jsdom has no MediaRecorder, getUserMedia, AudioContext
// or SpeechRecognition (design spec 8.1). Used by the Jest tests; nothing here ships in a normal build.

// ---- getUserMedia -------------------------------------------------------------------------------------------

export class FakeMediaStreamTrack {
  constructor(kind = "audio") {
    this.kind = kind;
    this.readyState = "live";
  }

  stop() {
    this.readyState = "ended";
  }
}

export class FakeMediaStream {
  constructor(tracks = [new FakeMediaStreamTrack()]) {
    this.tracks = tracks;
  }

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === "audio");
  }
}

/**
 * A navigator.mediaDevices.getUserMedia stand-in. `calls` records the constraints, `streams` the streams handed out.
 * `rejectWith` (an error name such as "NotAllowedError") makes it reject like a browser would.
 */
export function createFakeGetUserMedia({ rejectWith } = {}) {
  const fake = async (constraints) => {
    fake.calls.push(constraints);
    if (rejectWith) {
      const error = new Error(rejectWith);
      error.name = rejectWith;
      throw error;
    }
    const stream = new FakeMediaStream();
    fake.streams.push(stream);
    return stream;
  };
  fake.calls = [];
  fake.streams = [];
  return fake;
}

// ---- MediaRecorder ------------------------------------------------------------------------------------------

/**
 * `FakeMediaRecorder.supported` is the set of MIME types isTypeSupported answers true for.
 * `FakeMediaRecorder.instances` lists every recorder built; `instance.constructorArgs` is the exact argument list
 * (so a test can tell `new MediaRecorder(stream)` from `new MediaRecorder(stream, {})`).
 */
export class FakeMediaRecorder {
  static supported = new Set();
  static instances = [];
  static reset(supported = []) {
    FakeMediaRecorder.supported = new Set(supported);
    FakeMediaRecorder.instances = [];
  }

  static isTypeSupported(type) {
    return FakeMediaRecorder.supported.has(type);
  }

  constructor(...args) {
    this.constructorArgs = args;
    [this.stream, this.options] = args;
    // Browsers report the container they chose; with no options Safari answers audio/mp4.
    this.mimeType = this.options?.mimeType ?? FakeMediaRecorder.defaultMimeType ?? "";
    this.state = "inactive";
    this.timeslice = undefined;
    this.ondataavailable = null;
    this.onstop = null;
    this.onerror = null;
    FakeMediaRecorder.instances.push(this);
  }

  start(timeslice) {
    this.state = "recording";
    this.timeslice = timeslice;
  }

  /** Delivers one chunk of `size` bytes, as the browser does every `timeslice` ms. */
  emitData(size, type = this.mimeType) {
    const data = new Blob([new Uint8Array(size)], { type });
    this.ondataavailable?.({ data });
  }

  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.emitData(0); // the final (usually small) chunk
    this.onstop?.();
  }
}

// ---- AudioContext and AnalyserNode -------------------------------------------------------------------------

/** getByteTimeDomainData fills a square wave around 128 whose RMS equals `level` (0..1). */
export class FakeAnalyser {
  constructor() {
    this.fftSize = 2048;
    this.level = 0;
  }

  get frequencyBinCount() {
    return this.fftSize / 2;
  }

  getByteTimeDomainData(array) {
    const amplitude = Math.round(this.level * 128);
    for (let i = 0; i < array.length; i += 1) array[i] = 128 + (i % 2 === 0 ? amplitude : -amplitude);
  }
}

export class FakeAudioContext {
  static instances = [];

  constructor() {
    this.state = "suspended"; // iOS creates it suspended
    this.analyser = new FakeAnalyser();
    FakeAudioContext.instances.push(this);
  }

  createMediaStreamSource(stream) {
    this.source = stream;
    return { connect: () => {} };
  }

  createAnalyser() {
    return this.analyser;
  }

  async resume() {
    this.state = "running";
  }

  async close() {
    this.state = "closed";
  }
}

// ---- SpeechRecognition --------------------------------------------------------------------------------------

/** One SpeechRecognitionResult: an array-like of alternatives with `isFinal`. */
const result = (transcript, isFinal, confidence = 0.9) => {
  const alternatives = [{ transcript, confidence }];
  alternatives.isFinal = isFinal;
  return alternatives;
};

/**
 * A scriptable recognizer. The engine under test constructs it; the test finds it with
 * `FakeSpeechRecognition.last` and drives it: emitResults / emitError / emitEnd.
 * `emitResults([["আমি", false]], 0)` sends one interim result at index 0; `[text, true]` is a final.
 * `results` is the whole list for the session, as in a continuous recognizer, and `resultIndex` the first changed one.
 */
export class FakeSpeechRecognition {
  static instances = [];
  static get last() {
    return FakeSpeechRecognition.instances[FakeSpeechRecognition.instances.length - 1];
  }

  static reset() {
    FakeSpeechRecognition.instances = [];
  }

  constructor() {
    this.lang = "";
    this.continuous = false;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.startCalls = 0;
    this.stopCalls = 0;
    this.abortCalls = 0;
    this.running = false;
    this.startArguments = [];
    FakeSpeechRecognition.instances.push(this);
  }

  start(...args) {
    this.startCalls += 1;
    this.startArguments.push(args);
    this.running = true;
    this.onstart?.({});
  }

  stop() {
    this.stopCalls += 1;
  }

  abort() {
    this.abortCalls += 1;
  }

  emitResults(items, resultIndex = 0) {
    const results = items.map(([text, isFinal]) => result(text, isFinal));
    this.onresult?.({ resultIndex, results });
  }

  emitError(error) {
    this.onerror?.({ error, message: "" });
  }

  emitEnd() {
    this.running = false;
    this.onend?.({});
  }
}
