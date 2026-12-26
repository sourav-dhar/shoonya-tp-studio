// A fake speech recognizer for the voice typing specs: the browser under test has no real one to talk to. It runs in
// the page before the app, so the production bundle needs no test hook.

/**
 * `window.__say(text, isFinal)` delivers a result to the running recognizer; `window.__speech` says what was started.
 */
function stubSpeechRecognition() {
  window.__speech = { starts: 0, lang: null };
  class FakeRecognition {
    start() {
      window.__speech.starts += 1;
      window.__speech.lang = this.lang;
      const results = [];
      window.__say = (transcript, isFinal) => {
        const alternatives = [{ transcript, confidence: 0.9 }];
        alternatives.isFinal = isFinal;
        // as a browser does: a final result takes the place of the interim one before it
        if (results.length && !results[results.length - 1].isFinal) results.pop();
        results.push(alternatives);
        if (this.onresult) this.onresult({ resultIndex: results.length - 1, results: results.slice() });
      };
      if (this.onstart) this.onstart({});
    }

    stop() {
      setTimeout(() => this.onend && this.onend({}), 20);
    }

    abort() {
      this.stop();
    }
  }
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechRecognition = FakeRecognition;
}

module.exports = { stubSpeechRecognition };
