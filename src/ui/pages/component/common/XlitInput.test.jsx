import fs from "fs";
import path from "path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IndicTransliterate } from "@ai4bharat/indic-transliterate";
import { installPrivacyGuard } from "../../../../utils/privacyGuard";
import { resetXlitTransport } from "../../../../utils/xlit/xlitTransport";
import XlitInput from "./XlitInput";

const XLIT = "https://xlit-api.ai4bharat.org";

const Box = ({ lang, onValue }) => {
  const [value, setValue] = useState("");
  return (
    <XlitInput
      lang={lang}
      value={value}
      onChangeText={(text) => {
        setValue(text);
        if (onValue) onValue(text);
      }}
      renderComponent={(props) => <textarea aria-label="typing" {...props} />}
    />
  );
};

const answer = (suggestions) => ({ ok: true, status: 200, json: async () => ({ success: true, result: suggestions }) });

// Every request the app makes, with the headers it carried.
const requests = [];
const headerNames = (init) => {
  const headers = (init && init.headers) || {};
  if (typeof Headers === "function" && headers instanceof Headers) return [...headers.keys()].map((k) => k.toLowerCase());
  return Object.keys(headers).map((k) => k.toLowerCase());
};

describe("XlitInput", () => {
  let originalFetch;
  let handler;
  let uninstall;

  beforeEach(() => {
    originalFetch = global.fetch;
    requests.length = 0;
    handler = async () => answer([]);
    global.fetch = jest.fn(async (url, init) => {
      requests.push({ url: String(url), init });
      return handler(String(url), init);
    });
    uninstall = installPrivacyGuard();
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    resetXlitTransport();
    uninstall();
    global.fetch = originalFetch;
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  const lookups = () => requests.filter((r) => r.url.startsWith(`${XLIT}/tl/`));

  it("shows native-script suggestions for what is typed and inserts the one picked", async () => {
    handler = async () => answer(["नमस्ते", "नमस्कार"]);
    const user = userEvent.setup();
    render(<Box lang="hi" />);
    const box = screen.getByLabelText("typing");

    await user.type(box, "namaste");
    const suggestion = await screen.findByText("नमस्ते");
    expect(screen.getByText("नमस्कार")).toBeInTheDocument();
    await user.click(suggestion);

    await waitFor(() => expect(box.value).toBe("नमस्ते "));
    expect(lookups().map((r) => r.url)).toContain(`${XLIT}/tl/hi/namaste`);
  });

  it("takes the selected suggestion with the space key", async () => {
    handler = async () => answer(["घर"]);
    const user = userEvent.setup();
    render(<Box lang="Hindi" />);
    const box = screen.getByLabelText("typing");
    await user.type(box, "ghar");
    await screen.findByText("घर");
    await user.type(box, " ");
    await waitFor(() => expect(box.value).toBe("घर "));
  });

  it("gives Kokborok Bengali-script suggestions through the Bengali model", async () => {
    handler = async () => answer(["আমি"]);
    const user = userEvent.setup();
    render(<Box lang="trp" />);
    await user.type(screen.getByLabelText("typing"), "ami");
    await user.click(await screen.findByText("আমি"));
    await waitFor(() => expect(screen.getByLabelText("typing").value).toBe("আমি "));
    expect(lookups().map((r) => r.url)).toEqual([`${XLIT}/tl/bn/ami`]);
  });

  it.each(["ccp", "lus", "grt", "en", "klingon"])(
    "makes no request at all for %s: it is plain typing",
    async (lang) => {
      const user = userEvent.setup();
      const seen = [];
      render(<Box lang={lang} onValue={(text) => seen.push(text)} />);
      const box = screen.getByLabelText("typing");
      await user.type(box, "kotha bolo ");
      expect(box.value).toBe("kotha bolo ");
      expect(seen[seen.length - 1]).toBe("kotha bolo ");
      expect(screen.queryByTestId("rt-suggestions-list")).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 250)); // longer than the debounce
      expect(requests).toEqual([]);
    }
  );

  it("does not fetch the language list or fonts when it mounts", async () => {
    render(<Box lang="hi" />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toEqual([]);
    expect(document.querySelector('link[href*="fonts.googleapis.com"]')).toBeNull();
  });

  it("keeps typing and saving when the service is down", async () => {
    handler = async () => {
      throw new TypeError("Failed to fetch");
    };
    const user = userEvent.setup();
    const seen = [];
    render(<Box lang="hi" onValue={(text) => seen.push(text)} />);
    const box = screen.getByLabelText("typing");

    await user.type(box, "khabar ");
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(box.value).toBe("khabar ");
    expect(seen[seen.length - 1]).toBe("khabar ");
    expect(screen.queryByTestId("rt-suggestions-list")).toBeNull();
    expect(lookups().length).toBeGreaterThan(0); // it did try
    await user.type(box, "aur");
    expect(box.value).toBe("khabar aur");
  });

  it("keeps typing when the service answers an error page, and when it answers garbage", async () => {
    const user = userEvent.setup();
    render(<Box lang="hi" />);
    const box = screen.getByLabelText("typing");

    handler = async () => ({ ok: false, status: 503, json: async () => ({}) });
    await user.type(box, "pehla ");
    await new Promise((resolve) => setTimeout(resolve, 250));
    handler = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("<html>"); } });
    await user.type(box, "dusra ");
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(box.value).toBe("pehla dusra ");
  });

  it("does not hang typing on a service that never answers", async () => {
    handler = () => new Promise(() => {});
    const user = userEvent.setup();
    render(<Box lang="hi" />);
    const box = screen.getByLabelText("typing");
    await user.type(box, "intezaar ");
    expect(box.value).toBe("intezaar ");
  });

  it("sends one request for a quickly typed word, not one per letter", async () => {
    handler = async () => answer(["शब्द"]);
    const user = userEvent.setup({ delay: null });
    render(<Box lang="hi" />);
    await user.type(screen.getByLabelText("typing"), "tezabcdef");
    await screen.findByText("शब्द");
    expect(lookups().map((r) => r.url)).toEqual([`${XLIT}/tl/hi/tezabcdef`]);
  });

  it("never sends our token, any header or a cookie, and nothing goes to Shoonya's backend", async () => {
    localStorage.setItem("shoonya_access_token", "very-secret-token");
    document.cookie = "csrftoken=abc123";
    handler = async () => answer(["शब्द"]);
    const user = userEvent.setup();
    render(<Box lang="hi" />);
    const box = screen.getByLabelText("typing");
    // the library logs the session after 6 selected words
    for (const word of ["aam", "baat", "chai", "dost", "ghar", "jal", "khel"]) {
      await user.type(box, word);
      await screen.findByText("शब्द");
      await user.type(box, " ");
    }
    expect(lookups().length).toBeGreaterThanOrEqual(7);
    for (const request of requests) {
      expect(new URL(request.url).hostname).toBe("xlit-api.ai4bharat.org");
      expect(headerNames(request.init)).toEqual([]);
      expect(request.init.credentials).toBe("omit");
      expect(JSON.stringify(request)).not.toMatch(/very-secret-token|csrftoken|JWT/);
    }
    expect(requests.filter((r) => /shoonya\.ai4bharat\.org/.test(r.url))).toEqual([]);
    localStorage.removeItem("shoonya_access_token");
  });

  it("even the raw library, given an api key, sends no Authorization header once the guard is on", async () => {
    handler = async () => answer(["शब्द"]);
    const Raw = () => {
      const [value, setValue] = useState("");
      return (
        <IndicTransliterate
          lang="hi"
          value={value}
          onChangeText={setValue}
          apiKey="JWT very-secret-token"
          renderComponent={(props) => <textarea aria-label="raw" {...props} />}
        />
      );
    };
    sessionStorage.setItem("indic_transliterate__supported_languages", JSON.stringify([{ LangCode: "hi", Direction: "ltr" }]));
    const user = userEvent.setup();
    render(<Raw />);
    await user.type(screen.getByLabelText("raw"), "rawword");
    await screen.findByText("शब्द");
    expect(lookups().length).toBeGreaterThan(0);
    for (const request of lookups()) {
      expect(headerNames(request.init)).not.toContain("authorization");
      expect(JSON.stringify(request)).not.toMatch(/very-secret-token/);
    }
  });
});

describe("transliteration inputs in the app", () => {
  const root = path.join(__dirname, "../../../..");
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "lsf-build" ? [] : walk(full);
      return /\.(jsx?|js)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
    });
  const sources = walk(root).map((file) => [path.relative(root, file), fs.readFileSync(file, "utf8")]);

  it("all go through XlitInput: none renders the library component itself", () => {
    const direct = sources
      .filter(([file]) => !file.endsWith("XlitInput.jsx"))
      .filter(([, text]) => /<IndicTransliterate\b/.test(text))
      .map(([file]) => file);
    expect(direct).toEqual([]);
    expect(sources.filter(([, text]) => /<XlitInput\b/.test(text)).length).toBe(9);
  });

  it("no longer point at the backend's missing xlit route or pass our token as an API key", () => {
    const bad = sources
      .filter(
        ([, text]) =>
          /tasks\/xlit-api\/generic\/transliteration/.test(text) || (/<XlitInput\b/.test(text) && /\bapiKey=/.test(text))
      )
      .map(([file]) => file);
    expect(bad).toEqual([]);
  });
});
