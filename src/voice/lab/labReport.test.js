import { buildReport, conflictVerdict, describeClip, probeEnvironment, userAgentFamily } from "./labReport";

describe("userAgentFamily", () => {
  it("names browser, version and platform", () => {
    expect(
      userAgentFamily("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36")
    ).toBe("Chrome 126 on Android");
    expect(
      userAgentFamily("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
    ).toBe("Safari 17 on iOS");
    expect(userAgentFamily("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/126.0.0.0 Mobile/15E148 Safari/604.1")).toBe(
      "Chrome 126 on iOS"
    );
    expect(userAgentFamily("Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0")).toBe("Firefox 127 on Linux");
    expect(userAgentFamily("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0")).toBe("Edge 126 on Windows");
  });

  it("marks an in-app browser and copes with nothing", () => {
    expect(userAgentFamily("Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36")).toContain("in-app browser");
    expect(userAgentFamily("")).toBe("Unknown browser on unknown platform");
  });
});

describe("conflictVerdict (spec 4.4 step 2)", () => {
  const base = { speechAvailable: true, errors: [], results: 3, flatMs: 0 };
  it("is no conflict when results arrived and the recorder heard sound", () => {
    expect(conflictVerdict(base)).toBe("no conflict");
  });
  it("is a conflict on audio-capture or permission errors", () => {
    expect(conflictVerdict({ ...base, errors: ["audio-capture"] })).toMatch(/^conflict/);
    expect(conflictVerdict({ ...base, errors: ["permission"] })).toMatch(/^conflict/);
  });
  it("is a conflict when the recorder is flat for 3 s while results arrive", () => {
    expect(conflictVerdict({ ...base, flatMs: 3000 })).toMatch(/^conflict/);
    expect(conflictVerdict({ ...base, flatMs: 2900 })).toBe("no conflict");
  });
  it("is inconclusive without results and not tested without the API", () => {
    expect(conflictVerdict({ ...base, results: 0 })).toMatch(/^inconclusive/);
    expect(conflictVerdict({ ...base, speechAvailable: false })).toMatch(/^not tested/);
  });
});

describe("describeClip and buildReport", () => {
  const clip = { blob: new Blob([new Uint8Array(6000)]), mimeType: "audio/webm;codecs=opus", durationMs: 2000, peakLevel: 0.25123, tooShort: false, silent: false };

  it("derives bytes per second and per minute", () => {
    expect(describeClip(clip)).toMatchObject({ bytes: 6000, bytesPerSecond: 3000, bytesPerMinute: 180000, peakLevel: 0.251 });
    expect(describeClip(null)).toBeNull();
  });

  it("holds facts only: no audio, no blob URL, no transcript", () => {
    const text = JSON.stringify(
      buildReport({
        environment: probeEnvironment(window),
        recording: describeClip(clip),
        speech: { finalCount: 1, finalChars: 20, errors: [] },
        both: null,
        errors: [],
        tester: { device: "test phone" },
      })
    );
    expect(text).not.toContain("blob:");
    expect(JSON.parse(text).verdicts).toEqual({ recording: "ok", dictation: "ok", simultaneous: "not tested" });
  });
});

describe("probeEnvironment", () => {
  it("lists every candidate MIME type and tolerates a browser without MediaRecorder", () => {
    const env = probeEnvironment({ navigator: { userAgent: "x" }, isSecureContext: true });
    expect(env.mediaRecorder).toBe(false);
    expect(env.speechRecognition).toBe(false);
    expect(Object.keys(env.mimeSupport)).toContain("audio/webm;codecs=opus");
    expect(Object.values(env.mimeSupport).every((v) => v === false)).toBe(true);
  });
});
