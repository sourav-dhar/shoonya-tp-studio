import {
  DEFAULT_XLIT_API_URL,
  XLIT_API_URL,
  getXlitApiUrl,
  isXlitUrl,
} from "./xlitConfig";

describe("getXlitApiUrl", () => {
  it("defaults to AI4Bharat's public service", () => {
    expect(DEFAULT_XLIT_API_URL).toBe("https://xlit-api.ai4bharat.org/tl/");
    expect(getXlitApiUrl(undefined)).toBe(DEFAULT_XLIT_API_URL);
    expect(getXlitApiUrl("")).toBe(DEFAULT_XLIT_API_URL);
    expect(getXlitApiUrl("   ")).toBe(DEFAULT_XLIT_API_URL);
  });

  it("is overridable, for example to a self-hosted instance", () => {
    expect(getXlitApiUrl("https://xlit.example.org/tl/")).toBe("https://xlit.example.org/tl/");
  });

  it("always ends with a slash, because the library appends <lang>/<word>", () => {
    expect(getXlitApiUrl("https://xlit.example.org/tl")).toBe("https://xlit.example.org/tl/");
    expect(getXlitApiUrl("  https://xlit.example.org/tl  ")).toBe("https://xlit.example.org/tl/");
  });

  it("falls back to the default for something that is not an http(s) URL", () => {
    for (const bad of ["not a url", "ftp://example.org/tl/", "javascript:alert(1)", "//example.org/tl/"]) {
      expect(getXlitApiUrl(bad)).toBe(DEFAULT_XLIT_API_URL);
    }
  });

  it("falls back to the default for a URL with credentials or a query string", () => {
    expect(getXlitApiUrl("https://user:pass@example.org/tl/")).toBe(DEFAULT_XLIT_API_URL);
    expect(getXlitApiUrl("https://example.org/tl/?key=1")).toBe(DEFAULT_XLIT_API_URL);
  });

  it("is the module's constant in a build without the variable", () => {
    expect(XLIT_API_URL).toBe(DEFAULT_XLIT_API_URL);
  });
});

describe("isXlitUrl", () => {
  it("recognises the configured service and AI4Bharat's xlit host", () => {
    expect(isXlitUrl("https://xlit-api.ai4bharat.org/tl/hi/namaste")).toBe(true);
    expect(isXlitUrl("https://xlit-api.ai4bharat.org/languages")).toBe(true);
    expect(isXlitUrl(`${XLIT_API_URL}bn/ami`)).toBe(true);
  });

  it("recognises an overridden service", () => {
    expect(isXlitUrl("https://xlit.example.org/tl/hi/x", "https://xlit.example.org/tl/")).toBe(true);
    expect(isXlitUrl("https://xlit.example.org/languages", "https://xlit.example.org/tl/")).toBe(true);
  });

  it("does not match other hosts", () => {
    expect(isXlitUrl("https://api.example.org/tl/hi/x")).toBe(false);
    expect(isXlitUrl("https://xlit-api.ai4bharat.org.evil.test/tl/hi/x")).toBe(false);
    expect(isXlitUrl("https://glossary-api.ai4bharat.org/x")).toBe(false);
    expect(isXlitUrl(undefined)).toBe(false);
    expect(isXlitUrl("nope")).toBe(false);
  });
});
