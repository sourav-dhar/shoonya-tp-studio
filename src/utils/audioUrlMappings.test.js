import fs from "fs";
import path from "path";
import { AUDIO_URL_MAPPINGS, isPublicAudioUrl, resolveAudioRequest } from "./audioUrlMappings";
import configs from "../config/config";

const AUTH = { Authorization: "JWT secret-token", "Content-Type": "application/json" };
const BASE = configs.BASE_URL_AUTO;

describe("resolveAudioRequest", () => {
  it("sends the token to the backend proxy for a mapped private bucket", () => {
    for (const mapping of AUDIO_URL_MAPPINGS) {
      const { url, headers } = resolveAudioRequest(`${mapping.sourcePrefix}folder/a.mp3`, AUTH);
      expect(url).toBe(`${BASE}/task/get_audio_file/?audio_url=${mapping.audioUrlParam}folder/a.mp3`);
      expect(headers).toEqual(AUTH);
    }
  });

  it("sends no token for a public pattern, mapped or not", () => {
    expect(resolveAudioRequest("https://sarvam-benchmark.objectstore.e2enetworks.net/x.wav", AUTH)).toEqual({
      url: "https://sarvam-benchmark.objectstore.e2enetworks.net/x.wav",
      headers: {},
    });
    expect(resolveAudioRequest("https://objectstore.e2enetworks.net/b/x.wav", AUTH).headers).toEqual({});
  });

  it.each([
    "https://evil.test/a.mp3",
    "http://evil.test/a.mp3",
    "https://evil.test:8443/a.mp3?x=1",
    "//evil.test/a.mp3",
    "https://user:pw@evil.test/a.mp3",
    "javascript:alert(1)",
    "data:audio/mpeg;base64,AAAA",
    "undefined",
    "",
  ])("never sends the token to an unmapped URL (%j)", (audioUrl) => {
    const { url, headers } = resolveAudioRequest(audioUrl, AUTH);
    expect(url).toBe(audioUrl);
    expect(headers).toEqual({});
  });

  it.each([
    // A mapped prefix that is not at the start must not make the request go to the attacker's host.
    "https://evil.test/?https://asr-transcription.objectstore.e2enetworks.net/a.mp3",
    "https://evil.test/#https://indic-asr-public.objectstore.e2enetworks.net/a.mp3",
    "https://evil.test/x/https://sosnm1.shakticloud.ai:9024/iitmnewbkt/a.mp3",
    "https://evil.test/?sarvam-benchmark.objectstore.e2enetworks.net",
  ])("does not treat %j as a mapped or authenticated URL", (audioUrl) => {
    const { url, headers } = resolveAudioRequest(audioUrl, AUTH);
    expect(url).toBe(audioUrl);
    expect(headers).toEqual({});
  });

  it("still authenticates a URL on the backend's own origin", () => {
    const own = `${BASE}/task/get_audio_file/?audio_url=asr-transcription/a.mp3`;
    expect(resolveAudioRequest(own, AUTH)).toEqual({ url: own, headers: AUTH });
    // ...but not a look-alike host.
    const lookalike = `${BASE}.evil.test/a.mp3`;
    expect(resolveAudioRequest(lookalike, AUTH).headers).toEqual({});
    expect(resolveAudioRequest(`${BASE}@evil.test/a.mp3`, AUTH).headers).toEqual({});
  });

  it("copes with a non-string value", () => {
    expect(resolveAudioRequest(undefined, AUTH)).toEqual({ url: "undefined", headers: {} });
  });
});

describe("isPublicAudioUrl is only a hint for mapped URLs", () => {
  it("is still exported with its old behaviour", () => {
    expect(isPublicAudioUrl("https://objectstore.e2enetworks.net/x")).toBe(true);
    expect(isPublicAudioUrl("https://evil.test/x")).toBe(false);
  });
});

// Each audio screen must go through resolveAudioRequest and must not hand the token to the raw audio_url.
describe("the four audio screens and fetchAudioBlobUrl use resolveAudioRequest", () => {
  const dir = path.join(__dirname, "../ui/pages/container/CL-Transcription");
  const files = [
    path.join(dir, "AudioTranscriptionLandingPage.jsx"),
    path.join(dir, "AllAudioTranscriptionLandingPage.jsx"),
    path.join(dir, "ReviewAudioTranscriptionLandingPage.jsx"),
    path.join(dir, "SuperCheckerAudioTranscriptionLandingPage.jsx"),
    path.join(__dirname, "fetchAudioBlobUrl.js"),
  ];
  it.each(files.map((f) => [path.basename(f), f]))("%s", (_name, file) => {
    const text = fs.readFileSync(file, "utf8");
    expect(text).toMatch(/resolveAudioRequest\(/);
    expect(text).not.toMatch(/isPublicAudioUrl\(audioUrl\)\s*\?\s*\{\}\s*:\s*ProjectObj\.getHeaders/);
    expect(text).not.toMatch(/AUDIO_URL_MAPPINGS\.find\(\(m\) => (audioUrl|url)\.includes/);
  });
});
