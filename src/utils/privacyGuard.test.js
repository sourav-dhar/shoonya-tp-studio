import axios from "axios";
import fs from "fs";
import path from "path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IndicTransliterate } from "@ai4bharat/indic-transliterate";
import {
  BLOCKED_MESSAGE,
  installPrivacyGuard,
  isBlockedUrl,
} from "./privacyGuard";

const LOGGING_URL = "https://backend.shoonya.ai4bharat.org/logs/transliteration_selection/";

describe("isBlockedUrl", () => {
  it("blocks AI4Bharat's Shoonya backend on any path", () => {
    expect(isBlockedUrl(LOGGING_URL)).toBe(true);
    expect(isBlockedUrl("https://backend.shoonya.ai4bharat.org/anything")).toBe(true);
    expect(isBlockedUrl("https://shoonya.ai4bharat.org/x")).toBe(true);
  });

  it("blocks every glossary call: the task's source text, the domain list, votes and edits", () => {
    const base = "https://glossary-api.ai4bharat.org/glossary-explorer/v1";
    ["sentence/phrases/search", "domain", "review", "glossary/create", "suggest"].forEach((path) => {
      expect([path, isBlockedUrl(`${base}/${path}`)]).toEqual([path, true]);
    });
  });

  it("is not fooled by another spelling of the same host", () => {
    expect(isBlockedUrl("//glossary-api.ai4bharat.org/glossary-explorer/v1/domain")).toBe(true);
    expect(isBlockedUrl("https://GLOSSARY-API.ai4bharat.org./glossary-explorer/v1/domain")).toBe(true);
    expect(isBlockedUrl("https://backend.shoonya.ai4bharat.org./logs/")).toBe(true);
  });

  it("leaves everything else alone", () => {
    expect(isBlockedUrl("/projects/1/")).toBe(false);
    expect(isBlockedUrl("https://xlit-api.ai4bharat.org/tl/hi/namaste")).toBe(false);
    expect(isBlockedUrl("https://api.example.org/projects/")).toBe(false);
    expect(isBlockedUrl(undefined)).toBe(false);
    expect(isBlockedUrl("not a url")).toBe(false);
  });
});

describe("installed guard", () => {
  let originalFetch;
  let baseFetch;
  let uninstall;

  beforeEach(() => {
    originalFetch = global.fetch;
    baseFetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    global.fetch = baseFetch;
  });

  afterEach(() => {
    if (uninstall) uninstall();
    uninstall = undefined;
    global.fetch = originalFetch;
  });

  it("never sends a fetch to the blocked host, and the caller still sees a successful answer", async () => {
    uninstall = installPrivacyGuard();
    const response = await fetch(LOGGING_URL, { method: "POST", body: "{}" });
    expect(response.ok).toBe(true);
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it("passes other fetches through untouched", async () => {
    uninstall = installPrivacyGuard();
    await fetch("https://xlit-api.ai4bharat.org/tl/hi/namaste", { method: "GET" });
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });

  it("refuses blocked axios requests with a readable message and sends nothing", async () => {
    uninstall = installPrivacyGuard();
    const adapter = jest.fn().mockResolvedValue({ status: 200, data: {}, headers: {}, config: {} });
    await expect(
      axios.post("https://glossary-api.ai4bharat.org/glossary-explorer/v1/suggest", { glossary: [] }, { adapter })
    ).rejects.toMatchObject({ response: { status: 403, data: { why: BLOCKED_MESSAGE } } });
    expect(adapter).not.toHaveBeenCalled();
    await expect(
      axios.post(
        "https://glossary-api.ai4bharat.org/glossary-explorer/v1/sentence/phrases/search",
        { inputs: ["The river is very wide."] },
        { adapter }
      )
    ).rejects.toMatchObject({ isPrivacyBlock: true });
    expect(adapter).not.toHaveBeenCalled();
    await axios.get("https://api.example.org/projects/", { adapter });
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("blocks a fetch given a URL object, a Request-like object or no scheme", async () => {
    uninstall = installPrivacyGuard();
    const url = "https://glossary-api.ai4bharat.org/glossary-explorer/v1/sentence/phrases/search";
    await fetch(new URL(url), { method: "POST" });
    await fetch({ url });
    await fetch(url.replace("https:", ""));
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it("refuses an axios request whose address has no scheme, with or without a base address", async () => {
    uninstall = installPrivacyGuard();
    const adapter = jest.fn().mockResolvedValue({ status: 200, data: {}, headers: {}, config: {} });
    const url = "//glossary-api.ai4bharat.org/glossary-explorer/v1/domain";
    await expect(axios.get(url, { adapter })).rejects.toMatchObject({ isPrivacyBlock: true });
    await expect(axios.get(url, { adapter, baseURL: "https://api.example.org" })).rejects.toMatchObject({
      isPrivacyBlock: true,
    });
    expect(adapter).not.toHaveBeenCalled();
  });

  it("never sends a raw XMLHttpRequest to a blocked host: the caller gets an error", async () => {
    const send = jest.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
    uninstall = installPrivacyGuard();
    const request = new XMLHttpRequest();
    const failed = new Promise((resolve) => {
      request.onerror = resolve;
    });
    request.open("POST", "https://glossary-api.ai4bharat.org/glossary-explorer/v1/review");
    request.setRequestHeader("Content-Type", "application/json");
    request.send("{}");
    await failed;
    expect(send).not.toHaveBeenCalled();

    // the same object, opened again for an allowed address, is sent
    request.open("GET", "https://api.example.org/projects/");
    request.send();
    expect(send).toHaveBeenCalledTimes(1);
    uninstall();
    uninstall = undefined;
    send.mockRestore();
  });

  it("blocks beacons to the blocked host", () => {
    const original = navigator.sendBeacon;
    navigator.sendBeacon = jest.fn().mockReturnValue(true);
    uninstall = installPrivacyGuard();
    expect(navigator.sendBeacon(LOGGING_URL, "x")).toBe(false);
    expect(navigator.sendBeacon("https://api.example.org/x", "x")).toBe(true);
    uninstall();
    uninstall = undefined;
    navigator.sendBeacon = original;
  });
});

describe("transliteration input", () => {
  const xlit = "http://xlit-api.test/tl/";

  const Box = () => {
    const [value, setValue] = useState("");
    return (
      <IndicTransliterate
        lang="hi"
        value={value}
        onChangeText={setValue}
        customApiURL={xlit}
        renderComponent={(props) => <textarea aria-label="typing" {...props} />}
      />
    );
  };

  // Types each word, waits for its suggestion list, then presses space to take the selected suggestion.
  // (The library caches suggestions per word for the whole test file, so each test uses its own words.)
  const typeSixWords = async (user, words) => {
    const box = screen.getByLabelText("typing");
    for (const word of words) {
      await user.type(box, word);
      await screen.findByText("शब्द");
      await user.type(box, " ");
    }
    return box;
  };

  let originalFetch;
  let calls;
  let uninstall;

  beforeEach(() => {
    originalFetch = global.fetch;
    calls = [];
    // The library keeps the supported-language list in sessionStorage (it would fetch it from AI4Bharat).
    sessionStorage.setItem(
      "indic_transliterate__supported_languages",
      JSON.stringify([{ LangCode: "hi", Direction: "ltr" }])
    );
    global.fetch = jest.fn(async (url) => {
      calls.push(String(url));
      if (String(url).startsWith(xlit)) {
        return { ok: true, status: 200, json: async () => ({ result: ["शब्द"] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    if (uninstall) uninstall();
    uninstall = undefined;
    global.fetch = originalFetch;
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  it("the library really does log typed text to AI4Bharat when nothing stops it (control)", async () => {
    const user = userEvent.setup();
    render(<Box />);
    await typeSixWords(user, ["ek", "do", "teen", "char", "paanch", "chhe", "saat"]);
    await waitFor(() => expect(calls.some((url) => url === LOGGING_URL)).toBe(true));
  });

  it("with the guard the logging call is never made, while suggestions and selection still work", async () => {
    uninstall = installPrivacyGuard();
    const user = userEvent.setup();
    render(<Box />);
    const box = await typeSixWords(user, ["aam", "baat", "chai", "dost", "ghar", "jal", "khel"]);

    // the suggestion lookups still go out and the selected suggestion lands in the box
    expect(calls.some((url) => url.startsWith(xlit))).toBe(true);
    await waitFor(() => expect(box.value).toContain("शब्द"));
    // and nothing is ever sent to the logging endpoint
    expect(calls.filter((url) => url.includes("backend.shoonya.ai4bharat.org"))).toEqual([]);
  });
});

describe("vendored Label Studio page", () => {
  it("does not preconnect to AI4Bharat's backend", () => {
    const html = fs.readFileSync(
      path.join(__dirname, "../ui/pages/container/Label-Studio/lsf-build/index.html"),
      "utf8"
    );
    expect(html).not.toMatch(/backend\.shoonya\.ai4bharat\.org/);
  });
});

describe("glossary requests", () => {
  it("do not carry our access token to AI4Bharat's host", () => {
    const dir = path.join(__dirname, "../redux/actions/api/Glossary");
    for (const file of fs.readdirSync(dir)) {
      const source = fs.readFileSync(path.join(dir, file), "utf8");
      expect(source).not.toMatch(/shoonya_access_token/);
      expect(source).not.toMatch(/Authorization/);
    }
  });
});
