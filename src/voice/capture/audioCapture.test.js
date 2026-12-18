import { createAudioCapture, isAppleWebKit, mapMediaError } from "./audioCapture";
import {
  FakeAudioContext,
  FakeMediaRecorder,
  createFakeGetUserMedia,
} from "../testing/fakes";

// Spec 4.3. User agents of the three families that matter for the container choice.
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const CHROME_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const CHROME_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1";
const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0";

function setup({ userAgent = CHROME_ANDROID, supported = [], rejectWith, clock = { t: 0 } } = {}) {
  FakeMediaRecorder.reset(supported);
  FakeMediaRecorder.defaultMimeType = undefined;
  FakeAudioContext.instances = [];
  const getUserMedia = createFakeGetUserMedia({ rejectWith });
  const capture = createAudioCapture({
    navigator: { userAgent, mediaDevices: { getUserMedia } },
    MediaRecorder: FakeMediaRecorder,
    AudioContext: FakeAudioContext,
    now: () => clock.t,
  });
  return { capture, getUserMedia, clock };
}

const lastRecorder = () => FakeMediaRecorder.instances[FakeMediaRecorder.instances.length - 1];
const analyser = () => FakeAudioContext.instances[FakeAudioContext.instances.length - 1].analyser;
const hide = () => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});

describe("container choice", () => {
  it("Chrome gets webm/opus at 24 kbps", async () => {
    const { capture, getUserMedia } = setup({ supported: ["audio/webm;codecs=opus"] });
    const { stream, mimeType } = await capture.start();
    expect(lastRecorder().constructorArgs).toEqual([
      stream,
      { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 24000 },
    ]);
    expect(mimeType).toBe("audio/webm;codecs=opus");
    expect(getUserMedia.calls[0]).toEqual({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    capture.release();
  });

  it("Safari gets no options, and the type comes from the recorder, then the blob, then the fallback", async () => {
    // 1. the recorder reports its container
    let s = setup({ userAgent: SAFARI_IPHONE, supported: ["audio/webm;codecs=opus"] });
    FakeMediaRecorder.defaultMimeType = "audio/mp4";
    let started = await s.capture.start();
    expect(lastRecorder().constructorArgs).toHaveLength(1); // new MediaRecorder(stream): no second argument
    expect(started.mimeType).toBe("audio/mp4");
    s.capture.release();

    // 2. the recorder reports nothing: the blob's type
    s = setup({ userAgent: SAFARI_IPHONE });
    started = await s.capture.start();
    lastRecorder().emitData(10, "audio/mp4;codecs=mp4a.40.2");
    s.clock.t = 2000;
    expect((await s.capture.stop()).mimeType).toBe("audio/mp4;codecs=mp4a.40.2");

    // 3. neither: the per-browser fallback
    s = setup({ userAgent: SAFARI_IPHONE });
    started = await s.capture.start();
    lastRecorder().emitData(10, "");
    s.clock.t = 2000;
    expect((await s.capture.stop()).mimeType).toBe("audio/mp4");
  });

  it("other iOS browsers use WebKit too, so they also get no options; desktop Chrome and Safari are told apart", () => {
    expect(isAppleWebKit(SAFARI_IPHONE)).toBe(true);
    expect(isAppleWebKit(CHROME_IPHONE)).toBe(true);
    expect(isAppleWebKit(SAFARI_MAC)).toBe(true);
    expect(isAppleWebKit(CHROME_DESKTOP)).toBe(false);
    expect(isAppleWebKit(CHROME_ANDROID)).toBe(false);
    expect(isAppleWebKit(FIREFOX)).toBe(false);
  });

  it("Firefox gets ogg/opus when it is supported", async () => {
    const { capture } = setup({ userAgent: FIREFOX, supported: ["audio/ogg;codecs=opus"] });
    await capture.start();
    expect(lastRecorder().constructorArgs[1]).toEqual({ mimeType: "audio/ogg;codecs=opus", audioBitsPerSecond: 24000 });
    capture.release();
  });

  it("a non-Apple browser that supports neither container gets no options", async () => {
    const { capture } = setup({ userAgent: CHROME_ANDROID, supported: [] });
    await capture.start();
    expect(lastRecorder().constructorArgs).toHaveLength(1);
    capture.release();
  });
});

describe("recording", () => {
  it("one-second chunks and the final blob", async () => {
    const s = setup({ supported: ["audio/webm;codecs=opus"] });
    await s.capture.start();
    const recorder = lastRecorder();
    expect(recorder.timeslice).toBe(1000);
    recorder.emitData(1000);
    recorder.emitData(2000);
    recorder.emitData(500);
    s.clock.t = 3000;
    const clip = await s.capture.stop();
    expect(clip.blob.size).toBe(3500);
    expect(clip.blob.type).toBe("audio/webm;codecs=opus");
    expect(clip.durationMs).toBe(3000);
    expect(recorder.state).toBe("inactive");
  });

  it("too short and silent clips are flagged", async () => {
    // 600 ms of sound: too short
    let s = setup({ supported: ["audio/webm;codecs=opus"] });
    await s.capture.start();
    analyser().level = 0.3;
    jest.advanceTimersByTime(300);
    s.clock.t = 600;
    let clip = await s.capture.stop();
    expect(clip.tooShort).toBe(true);
    expect(clip.silent).toBe(false);
    expect(clip.peakLevel).toBeGreaterThan(0.25);

    // 2 s of silence: silent, not too short
    s = setup({ supported: ["audio/webm;codecs=opus"] });
    await s.capture.start();
    analyser().level = 0.005;
    jest.advanceTimersByTime(2000);
    s.clock.t = 2000;
    clip = await s.capture.stop();
    expect(clip.tooShort).toBe(false);
    expect(clip.silent).toBe(true);
    expect(clip.peakLevel).toBeLessThan(0.01);

    // 2 s of speech: neither
    s = setup({ supported: ["audio/webm;codecs=opus"] });
    await s.capture.start();
    analyser().level = 0.1;
    jest.advanceTimersByTime(1000);
    s.clock.t = 2000;
    clip = await s.capture.stop();
    expect(clip.tooShort).toBe(false);
    expect(clip.silent).toBe(false);
  });

  it("level() is the RMS of the analyser, 0 to 1, and the context is resumed on start", async () => {
    const { capture } = setup();
    await capture.start();
    expect(FakeAudioContext.instances[0].state).toBe("running");
    analyser().level = 0.5;
    expect(capture.level()).toBeCloseTo(0.5, 1);
    analyser().level = 0;
    expect(capture.level()).toBe(0);
    capture.release();
  });
});

describe("releasing the microphone", () => {
  const allEnded = (getUserMedia) =>
    getUserMedia.streams.every((stream) => stream.getTracks().every((track) => track.readyState === "ended"));

  it("is done on stop", async () => {
    const s = setup();
    await s.capture.start();
    s.clock.t = 2000;
    await s.capture.stop();
    expect(allEnded(s.getUserMedia)).toBe(true);
    expect(FakeAudioContext.instances[0].state).toBe("closed");
  });

  it("is done when the page is hidden, and the clip so far is kept", async () => {
    const released = [];
    const s = setup();
    s.capture = createAudioCapture({
      navigator: { userAgent: CHROME_ANDROID, mediaDevices: { getUserMedia: s.getUserMedia } },
      MediaRecorder: FakeMediaRecorder,
      AudioContext: FakeAudioContext,
      now: () => s.clock.t,
      onReleased: (reason, clip) => released.push([reason, clip]),
    });
    await s.capture.start();
    s.clock.t = 2500;
    hide();
    await Promise.resolve();
    expect(allEnded(s.getUserMedia)).toBe(true);
    expect(FakeAudioContext.instances[FakeAudioContext.instances.length - 1].state).toBe("closed");
    for (let i = 0; i < 5; i += 1) await Promise.resolve(); // let the stop() promise settle
    expect(released).toHaveLength(1);
    expect(released[0][0]).toBe("hidden");
    expect(released[0][1].durationMs).toBe(2500);
  });

  it("is done on dispose (unmount), also when nothing was started, and twice is harmless", async () => {
    const idle = setup();
    expect(() => idle.capture.dispose()).not.toThrow();

    const s = setup();
    await s.capture.start();
    s.capture.dispose();
    s.capture.dispose();
    expect(allEnded(s.getUserMedia)).toBe(true);
    expect(FakeAudioContext.instances[0].state).toBe("closed");
  });

  it("does not leave the visibility listener behind", async () => {
    const remove = jest.spyOn(document, "removeEventListener");
    const s = setup();
    await s.capture.start();
    s.capture.dispose();
    expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    remove.mockRestore();
  });
});

describe("errors", () => {
  it("maps getUserMedia failures", async () => {
    expect(mapMediaError({ name: "NotAllowedError" })).toBe("permission");
    expect(mapMediaError({ name: "SecurityError" })).toBe("permission");
    expect(mapMediaError({ name: "NotFoundError" })).toBe("no-microphone");
    expect(mapMediaError({ name: "NotReadableError" })).toBe("audio-capture");
    expect(mapMediaError({ name: "Other" })).toBe("unknown");
  });

  it("start rejects with the browser's error and holds no microphone", async () => {
    const s = setup({ rejectWith: "NotAllowedError" });
    await expect(s.capture.start()).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(s.getUserMedia.streams).toHaveLength(0);
  });

  it("reports an insecure page instead of throwing a TypeError", async () => {
    FakeMediaRecorder.reset();
    const capture = createAudioCapture({
      navigator: { userAgent: CHROME_ANDROID }, // no mediaDevices on a plain-http origin
      MediaRecorder: FakeMediaRecorder,
      AudioContext: FakeAudioContext,
    });
    await expect(capture.start()).rejects.toMatchObject({ name: "NotSupportedError" });
  });
});
