import { xlitFetch, resetXlitTransport } from "./xlitTransport";

const URL_HI = "https://xlit-api.ai4bharat.org/tl/hi/namaste";
const opts = { debounceMs: 10, timeoutMs: 200 };

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

describe("xlitFetch", () => {
  let base;
  beforeEach(() => {
    resetXlitTransport();
    base = jest.fn(async () => okResponse({ success: true, result: ["नमस्ते"] }));
  });

  it("sends a bare GET: no headers at all, no cookies, no referrer", async () => {
    await xlitFetch(base, URL_HI, { method: "GET", headers: { Authorization: "JWT secret", Cookie: "a=b", "X-Other": "1" } }, opts);
    expect(base).toHaveBeenCalledTimes(1);
    const [url, init] = base.mock.calls[0];
    expect(url).toBe(URL_HI);
    expect(init.headers).toBeUndefined();
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
  });

  it("drops an empty Authorization header as well (the library sends one when it has no key)", async () => {
    await xlitFetch(base, URL_HI, { method: "GET", headers: { Authorization: "" } }, opts);
    expect(base.mock.calls[0][1].headers).toBeUndefined();
  });

  it("drops Authorization given as a Headers object or a list", async () => {
    await xlitFetch(base, URL_HI, { headers: new Headers({ Authorization: "JWT x" }) }, opts);
    await xlitFetch(base, `${URL_HI}2`, { headers: [["Authorization", "JWT x"]] }, opts);
    for (const [, init] of base.mock.calls) expect(init.headers).toBeUndefined();
  });

  it("adds the shape the library reads for a custom API alongside the service's own", async () => {
    const res = await xlitFetch(base, URL_HI, {}, opts);
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.result).toEqual(["नमस्ते"]);
    expect(data.output).toEqual([{ target: ["नमस्ते"] }]);
  });

  it("leaves a non-list result alone (the service answers result: '' for an unsupported language)", async () => {
    base.mockResolvedValue(okResponse({ success: false, error: "x", result: "" }));
    const data = await (await xlitFetch(base, URL_HI, {}, opts)).json();
    expect(data.result).toBe("");
  });

  it("collapses a burst of keystrokes into the last request and cancels the earlier ones", async () => {
    const first = xlitFetch(base, "https://xlit-api.ai4bharat.org/tl/hi/n", {}, opts);
    const second = xlitFetch(base, "https://xlit-api.ai4bharat.org/tl/hi/na", {}, opts);
    const third = xlitFetch(base, "https://xlit-api.ai4bharat.org/tl/hi/nam", {}, opts);
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    await expect(third).resolves.toMatchObject({ ok: true });
    expect(base).toHaveBeenCalledTimes(1);
    expect(base.mock.calls[0][0]).toBe("https://xlit-api.ai4bharat.org/tl/hi/nam");
  });

  it("aborts a request that is already in flight when the next word arrives", async () => {
    let signal;
    base.mockImplementationOnce((url, init) => {
      signal = init.signal;
      return new Promise(() => {}); // never answers
    });
    const slow = xlitFetch(base, "https://xlit-api.ai4bharat.org/tl/hi/a", {}, opts);
    const slowSettled = slow.catch((error) => error);
    await new Promise((resolve) => setTimeout(resolve, 40)); // debounce passed, request is out
    expect(base).toHaveBeenCalledTimes(1);
    const next = xlitFetch(base, "https://xlit-api.ai4bharat.org/tl/hi/ab", {}, opts);
    expect(signal.aborted).toBe(true);
    expect((await slowSettled).name).toBe("AbortError");
    await next;
  });

  it("gives up on a slow service instead of waiting forever", async () => {
    base.mockImplementation((url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    }));
    await expect(xlitFetch(base, URL_HI, {}, { debounceMs: 1, timeoutMs: 30 })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects on an HTTP error so the caller shows no suggestions", async () => {
    base.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    await expect(xlitFetch(base, URL_HI, {}, opts)).rejects.toThrow(/500/);
  });

  it("rejects when the service answers something that is not JSON", async () => {
    base.mockResolvedValue({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token <"); } });
    await expect(xlitFetch(base, URL_HI, {}, opts)).rejects.toThrow();
  });

  it("rejects when the network fails", async () => {
    base.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(xlitFetch(base, URL_HI, {}, opts)).rejects.toThrow("Failed to fetch");
  });

  it("does not debounce the supported-language list", async () => {
    const lang = xlitFetch(base, "https://xlit-api.ai4bharat.org/languages", {}, opts);
    const word = xlitFetch(base, URL_HI, {}, opts);
    await expect(lang).resolves.toMatchObject({ ok: true });
    await expect(word).resolves.toMatchObject({ ok: true });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("refuses anything but GET: nothing is ever uploaded to the service", async () => {
    await expect(xlitFetch(base, URL_HI, { method: "POST", body: "typed text" }, opts)).rejects.toThrow(/GET/);
    expect(base).not.toHaveBeenCalled();
  });

  describe("after repeated failures", () => {
    const fast = { debounceMs: 1, timeoutMs: 200, maxFailures: 3, pauseMs: 60 };
    const word = (w) => `https://xlit-api.ai4bharat.org/tl/hi/${w}`;

    it("stops calling the service for a while, then tries again", async () => {
      base.mockRejectedValue(new TypeError("Failed to fetch"));
      for (const w of ["a", "b", "c"]) await expect(xlitFetch(base, word(w), {}, fast)).rejects.toThrow("Failed to fetch");
      expect(base).toHaveBeenCalledTimes(3);

      await expect(xlitFetch(base, word("d"), {}, fast)).rejects.toThrow(/paused/);
      expect(base).toHaveBeenCalledTimes(3); // nothing was sent

      await new Promise((resolve) => setTimeout(resolve, 80));
      base.mockResolvedValue(okResponse({ result: ["x"] }));
      await expect(xlitFetch(base, word("e"), {}, fast)).resolves.toMatchObject({ ok: true });
    });

    it("counts rate limiting and server errors, but not a request replaced by the next keystroke", async () => {
      base.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) });
      for (const w of ["a", "b", "c"]) await expect(xlitFetch(base, word(w), {}, fast)).rejects.toThrow(/429/);
      await expect(xlitFetch(base, word("d"), {}, fast)).rejects.toThrow(/paused/);

      resetXlitTransport();
      base.mockResolvedValue(okResponse({ result: ["x"] }));
      const burst = ["a", "ab", "abc", "abcd", "abcde"].map((w) => xlitFetch(base, word(w), {}, fast).catch((e) => e));
      const results = await Promise.all(burst);
      expect(results.slice(0, 4).every((r) => r.name === "AbortError")).toBe(true);
      await expect(xlitFetch(base, word("z"), {}, fast)).resolves.toMatchObject({ ok: true });
    });

    it("a success clears the count", async () => {
      base.mockRejectedValue(new TypeError("down"));
      for (const w of ["a", "b"]) await expect(xlitFetch(base, word(w), {}, fast)).rejects.toThrow();
      base.mockResolvedValue(okResponse({ result: ["x"] }));
      await xlitFetch(base, word("c"), {}, fast);
      base.mockRejectedValue(new TypeError("down"));
      for (const w of ["d", "e"]) await expect(xlitFetch(base, word(w), {}, fast)).rejects.toThrow("down");
      base.mockResolvedValue(okResponse({ result: ["x"] }));
      await expect(xlitFetch(base, word("f"), {}, fast)).resolves.toMatchObject({ ok: true });
    });
  });
});
