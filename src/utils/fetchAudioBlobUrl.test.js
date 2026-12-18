import fetchAudioBlobUrl from "./fetchAudioBlobUrl";
import configs from "../config/config";

describe("fetchAudioBlobUrl", () => {
  beforeEach(() => {
    localStorage.setItem("shoonya_access_token", "secret-token");
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 500 }));
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it("sends no request, and so no token, for a URL on an attacker's host", async () => {
    for (const url of [
      "https://evil.test/a.mp3",
      "https://evil.test/?https://asr-transcription.objectstore.e2enetworks.net/a.mp3",
    ]) {
      expect(await fetchAudioBlobUrl(url)).toBe(url);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("still fetches a mapped private bucket through the backend proxy with the token", async () => {
    const url = "https://asr-transcription.objectstore.e2enetworks.net/f/a.mp3";
    expect(await fetchAudioBlobUrl(url)).toBe(url); // proxy answered 500: falls back to the original
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [calledUrl, options] = global.fetch.mock.calls[0];
    expect(calledUrl).toBe(`${configs.BASE_URL_AUTO}/task/get_audio_file/?audio_url=asr-transcription/f/a.mp3`);
    expect(options.headers.Authorization).toBe("JWT secret-token");
  });

  it("sends the proxy request without the token for a public bucket", async () => {
    await fetchAudioBlobUrl("https://asr-transcription.objectstore.e2enetworks.net/f/a.mp3?sarvam-benchmark.objectstore.e2enetworks.net");
    const [, options] = global.fetch.mock.calls[0];
    expect(options.headers).toEqual({});
  });
});
