// Test double for the browser's SpeechRecognition: jsdom has none (design spec 8.1). Used by the Jest tests only;
// nothing here ships in a build.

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
