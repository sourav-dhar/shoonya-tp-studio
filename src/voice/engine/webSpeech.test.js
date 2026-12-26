import { createWebSpeechEngine, mapSpeechError } from "./webSpeech";
import { FakeSpeechRecognition } from "../testing/fakes";

// Spec 4.2. The recognizer is scripted through FakeSpeechRecognition; time is faked for the restart delay.
beforeEach(() => {
  jest.useFakeTimers();
  FakeSpeechRecognition.reset();
});
afterEach(() => jest.useRealTimers());

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";

function setup(options = {}) {
  const engine = createWebSpeechEngine({ SpeechRecognition: FakeSpeechRecognition, ...options });
  const events = [];
  for (const name of ["interim", "final", "error", "state", "end"]) engine.on(name, (payload) => events.push([name, payload]));
  const of = (name) => events.filter(([n]) => n === name).map(([, payload]) => payload);
  return { engine, events, of, recognizer: () => FakeSpeechRecognition.last };
}

describe("results", () => {
  it("interim then final", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    expect(recognizer().lang).toBe("bn-IN");
    expect(recognizer().continuous).toBe(true);
    expect(recognizer().interimResults).toBe(true);
    expect(recognizer().maxAlternatives).toBe(1);

    recognizer().emitResults([["আমি", false]], 0);
    recognizer().emitResults([["আমি বাংলায়", false]], 0);
    recognizer().emitResults([["আমি বাংলায় কথা বলছি", true]], 0);

    expect(of("interim")).toEqual([{ text: "আমি" }, { text: "আমি বাংলায়" }]);
    expect(of("final")).toEqual([{ text: "আমি বাংলায় কথা বলছি", confidence: 0.9 }]);
  });

  it("only new finals are appended", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["এক", true]], 0);
    // The recognizer sends the whole list again with resultIndex pointing at what changed.
    recognizer().emitResults([["এক", true], ["দুই", false]], 1);
    recognizer().emitResults([["এক", true], ["দুই", true]], 1);
    recognizer().emitResults([["এক", true], ["দুই", true], ["তিন", true]], 2);
    expect(of("final").map((f) => f.text)).toEqual(["এক", "দুই", "তিন"]);
  });

  it("does not repeat a final when the same event arrives with the old resultIndex", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["এক", true]], 0);
    recognizer().emitResults([["এক", true]], 0);
    expect(of("final")).toHaveLength(1);
  });

  it("Android-style repeated final is de-duplicated", () => {
    const { engine, of, recognizer } = setup({ userAgent: ANDROID });
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["আমি বাংলায়", true]], 0);
    // Chrome on Android sends a new final that repeats the previous one and adds the tail.
    recognizer().emitResults([["আমি বাংলায়", true], ["আমি বাংলায় কথা বলছি", true]], 1);
    recognizer().emitResults([["আমি বাংলায়", true], ["আমি বাংলায় কথা বলছি", true], ["আমি বাংলায় কথা বলছি আজ", true]], 2);
    expect(of("final").map((f) => f.text)).toEqual(["আমি বাংলায়", "কথা বলছি", "আজ"]);
  });

  it("a final identical to the previous one adds nothing", () => {
    const { engine, of, recognizer } = setup({ userAgent: ANDROID });
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["হ্যাঁ", true]], 0);
    recognizer().emitResults([["হ্যাঁ", true], ["হ্যাঁ", true]], 1);
    expect(of("final").map((f) => f.text)).toEqual(["হ্যাঁ"]);
  });

  // Only the Android recognizer repeats itself. On a computer every final is a phrase of its own.
  it("on a computer a phrase that starts with the last one's words is kept whole", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["আমি", true]], 0);
    recognizer().emitResults([["আমি", true], ["আমি যাব", true]], 1);
    recognizer().emitResults([["আমি", true], ["আমি যাব", true], ["আমি যাব", true]], 2);
    expect(of("final").map((f) => f.text)).toEqual(["আমি", "আমি যাব", "আমি যাব"]);
  });

  it("on Android only whole words are taken as repeated, never part of a word", () => {
    const { engine, of, recognizer } = setup({ userAgent: ANDROID });
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["আমি", true]], 0);
    recognizer().emitResults([["আমি", true], ["আমিও যাব", true]], 1);
    expect(of("final").map((f) => f.text)).toEqual(["আমি", "আমিও যাব"]);
  });

  it("interim text covers every unfinished result", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["এক", true], ["দুই", false], ["তিন", false]], 1);
    expect(of("interim")).toEqual([{ text: "দুই তিন" }]);
  });
});

describe("restarts", () => {
  it("restarts on end until stopped, at most 20 times", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    const r = recognizer();
    expect(r.startCalls).toBe(1);

    for (let i = 1; i <= 20; i += 1) {
      r.emitEnd();
      expect(r.startCalls).toBe(i); // not before the delay
      jest.advanceTimersByTime(250);
      expect(r.startCalls).toBe(i + 1);
    }
    expect(of("state").map((s) => s.state)).toContain("restarting");

    // the 21st end gives up
    r.emitEnd();
    jest.advanceTimersByTime(1000);
    expect(r.startCalls).toBe(21);
    expect(of("end")).toHaveLength(1);
    expect(of("state").pop()).toEqual({ state: "stopped" });
  });

  it("after stop() there is no restart, and stop resolves on end", async () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    const r = recognizer();
    const stopped = engine.stop();
    expect(r.stopCalls).toBe(1);
    r.emitResults([["শেষ", true]], 0); // the last final arrives after stop() and before end
    r.emitEnd();
    await stopped;
    jest.advanceTimersByTime(2000);
    expect(r.startCalls).toBe(1);
    expect(of("final").map((f) => f.text)).toEqual(["শেষ"]);
    expect(of("end")).toHaveLength(1);
  });

  it("stop() does not hang when the recognizer never ends", async () => {
    const { engine, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    const stopped = engine.stop();
    jest.advanceTimersByTime(2000);
    await stopped;
    expect(recognizer().abortCalls).toBe(1);
  });

  it("a restart does not repeat finals: a new session starts its result list at 0", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitResults([["প্রথম", true]], 0);
    recognizer().emitEnd();
    jest.advanceTimersByTime(250);
    recognizer().emitResults([["দ্বিতীয়", true]], 0);
    expect(of("final").map((f) => f.text)).toEqual(["প্রথম", "দ্বিতীয়"]);
  });

  it("does not restart after an error that cannot be fixed by trying again", () => {
    for (const code of ["not-allowed", "service-not-allowed", "language-not-supported", "audio-capture", "network"]) {
      FakeSpeechRecognition.reset();
      const { engine, recognizer } = setup();
      engine.start({ lang: "bn-IN" });
      recognizer().emitError(code);
      recognizer().emitEnd();
      jest.advanceTimersByTime(1000);
      expect({ code, starts: recognizer().startCalls }).toEqual({ code, starts: 1 });
    }
  });

  it("no-speech is reported and the session continues", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitError("no-speech");
    recognizer().emitEnd();
    jest.advanceTimersByTime(250);
    expect(of("error").map((e) => e.code)).toEqual(["no-speech"]);
    expect(recognizer().startCalls).toBe(2);
  });
});

describe("errors", () => {
  it("error codes are mapped", () => {
    expect(mapSpeechError("not-allowed")).toBe("permission");
    expect(mapSpeechError("service-not-allowed")).toBe("permission");
    expect(mapSpeechError("no-speech")).toBe("no-speech");
    expect(mapSpeechError("network")).toBe("network");
    expect(mapSpeechError("language-not-supported")).toBe("language");
    expect(mapSpeechError("audio-capture")).toBe("audio-capture");
    expect(mapSpeechError("aborted")).toBe("aborted");
    expect(mapSpeechError("something-new")).toBe("unknown");
  });

  it("emits the mapped code with the raw error, and ignores an abort we asked for", () => {
    const { engine, of, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    recognizer().emitError("language-not-supported");
    expect(of("error")).toEqual([{ code: "language", raw: "language-not-supported" }]);

    engine.abort();
    recognizer().emitError("aborted");
    expect(of("error")).toHaveLength(1);
  });

  it("abort drops pending text and does not restart", () => {
    const { engine, recognizer } = setup();
    engine.start({ lang: "bn-IN" });
    const r = recognizer();
    engine.abort();
    expect(r.abortCalls).toBe(1);
    r.emitEnd();
    jest.advanceTimersByTime(1000);
    expect(r.startCalls).toBe(1);
  });
});

describe("support and options", () => {
  it("isSupported explains why not", async () => {
    expect(await createWebSpeechEngine({ SpeechRecognition: undefined }).isSupported({ lang: "bn-IN" })).toEqual({
      supported: false,
      reason: "no-api",
    });
    expect(
      await createWebSpeechEngine({ SpeechRecognition: FakeSpeechRecognition, secureContext: false }).isSupported({ lang: "bn-IN" })
    ).toEqual({ supported: false, reason: "insecure" });
    expect(
      await createWebSpeechEngine({
        SpeechRecognition: FakeSpeechRecognition,
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
      }).isSupported({ lang: "bn-IN" })
    ).toEqual({ supported: false, reason: "webview" });
    expect(await createWebSpeechEngine({ SpeechRecognition: FakeSpeechRecognition }).isSupported({ lang: "bn-IN" })).toEqual({
      supported: true,
    });
  });

  it("a handler can be removed", () => {
    const engine = createWebSpeechEngine({ SpeechRecognition: FakeSpeechRecognition });
    const seen = [];
    const off = engine.on("final", (payload) => seen.push(payload));
    engine.start({ lang: "bn-IN" });
    FakeSpeechRecognition.last.emitResults([["এক", true]], 0);
    off();
    FakeSpeechRecognition.last.emitResults([["এক", true], ["দুই", true]], 1);
    expect(seen).toHaveLength(1);
  });

  it("hands a MediaStreamTrack to start() only when the recognizer accepts one", () => {
    class WithTrack extends FakeSpeechRecognition {
      start(track) {
        super.start(track);
      }
    }
    const track = { kind: "audio" };
    const withTrack = createWebSpeechEngine({ SpeechRecognition: WithTrack });
    withTrack.start({ lang: "bn-IN", track });
    expect(FakeSpeechRecognition.last.startArguments[0]).toEqual([track]);

    FakeSpeechRecognition.reset();
    const plain = createWebSpeechEngine({ SpeechRecognition: FakeSpeechRecognition });
    plain.start({ lang: "bn-IN", track });
    expect(FakeSpeechRecognition.last.startArguments[0]).toEqual([]);
  });

  it("a start() that throws is reported as an error, not thrown", () => {
    class Throws extends FakeSpeechRecognition {
      start() {
        throw new DOMException("already started", "InvalidStateError");
      }
    }
    const engine = createWebSpeechEngine({ SpeechRecognition: Throws });
    const errors = [];
    engine.on("error", (e) => errors.push(e));
    expect(() => engine.start({ lang: "bn-IN" })).not.toThrow();
    expect(errors).toEqual([{ code: "unknown", raw: "InvalidStateError" }]);
  });
});
