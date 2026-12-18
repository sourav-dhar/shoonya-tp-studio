// Init scripts for the voice lab e2e tests. They run in the page before the app, so the production bundle needs no
// test hook (design spec 8.2).

/** Records every MediaStream getUserMedia hands out in window.__streams, so a test can check the tracks ended. */
function trackStreams() {
  window.__streams = [];
  const devices = navigator.mediaDevices;
  if (!devices || !devices.getUserMedia) return;
  const original = devices.getUserMedia.bind(devices);
  devices.getUserMedia = async (constraints) => {
    const stream = await original(constraints);
    window.__streams.push(stream);
    return stream;
  };
}

/**
 * Installs a fake webkitSpeechRecognition. `options.script` is the list of [text, isFinal] results one session
 * emits 100 ms after start(); with `options.endAfterResults` the session also ends by itself, like the Android
 * recognizer does after an utterance.
 */
function stubSpeechRecognition(options) {
  const script = (options && options.script) || [["আমি বাংলায় কথা বলছি", true]];
  const endAfterResults = Boolean(options && options.endAfterResults);
  window.__speechStarts = 0;
  class FakeRecognition {
    constructor() {
      this.lang = "";
      this.continuous = false;
      this.interimResults = false;
    }

    start() {
      window.__speechStarts += 1;
      window.__speechLang = this.lang;
      setTimeout(() => {
        if (this.onstart) this.onstart({});
        const results = [];
        script.forEach(([text, isFinal], index) => {
          const alternatives = [{ transcript: text, confidence: 0.9 }];
          alternatives.isFinal = isFinal;
          results.push(alternatives);
          if (this.onresult) this.onresult({ resultIndex: index, results: results.slice() });
        });
        if (endAfterResults && window.__speechStarts === 1 && this.onend) setTimeout(() => this.onend({}), 50);
      }, 100);
    }

    stop() {
      setTimeout(() => this.onend && this.onend({}), 20);
    }

    abort() {
      setTimeout(() => this.onend && this.onend({}), 20);
    }
  }
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechRecognition = FakeRecognition;
}

/** Pretends the page went to the background (what a locked screen or a tab switch does). */
function hidePage() {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

module.exports = { trackStreams, stubSpeechRecognition, hidePage };
