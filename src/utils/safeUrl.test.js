import { openSafeUrl, safeAppPath, safeHttpUrl } from "./safeUrl";

describe("safeHttpUrl", () => {
  it("accepts http and https URLs and returns the normalised href", () => {
    expect(safeHttpUrl("https://example.org/a b.png?x=1#f")).toBe("https://example.org/a%20b.png?x=1#f");
    expect(safeHttpUrl("http://example.org")).toBe("http://example.org/");
    expect(safeHttpUrl("HTTPS://Example.ORG/Path")).toBe("https://example.org/Path");
    expect(safeHttpUrl("https://user:pw@example.org:8443/x")).toBe("https://user:pw@example.org:8443/x");
  });

  it("trims surrounding whitespace the way a browser does", () => {
    expect(safeHttpUrl("  https://example.org/x \n")).toBe("https://example.org/x");
  });

  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "JaVaScRiPt:alert(1)",
    "  javascript:alert(1)",
    "\tjavascript:alert(1)",
    "\n\r javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "java\r\nscript:alert(1)",
    "jav&#x09;ascript:alert(1)",
    "\u0000javascript:alert(1)",
    "\u0001javascript:alert(1)",
    "\u001fjavascript:alert(1)",
    "javascript://example.org/%0aalert(1)",
    "javascript:/*https://example.org*/alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "DATA:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "  data:text/html,x",
    "vbscript:msgbox(1)",
    "VBScript:msgbox(1)",
    "vb\tscript:msgbox(1)",
    "blob:https://example.org/uuid",
    "file:///etc/passwd",
    "ftp://example.org/x",
    "mailto:a@example.org",
    "tel:+100",
    "ws://example.org",
    "about:blank",
    "chrome://settings",
    "//example.org/x",
    "/relative/path.png",
    "relative.png",
    "http:",
    "https:",
    "https://",
    "",
    "   ",
  ])("rejects %j", (value) => {
    expect(safeHttpUrl(value)).toBeNull();
  });

  it.each([undefined, null, 0, 1, true, {}, [], ["https://example.org"], () => "https://example.org"])(
    "rejects a value that is not a string (%p)",
    (value) => {
      expect(safeHttpUrl(value)).toBeNull();
    }
  );

  it("never returns anything that does not start with http: or https:", () => {
    const attempts = [
      "javascript:alert(1)", " JavaScript:1", "java\tscript:1", "data:,1", "vbscript:1",
      "https://example.org", "http://example.org/%0d%0a",
    ];
    for (const attempt of attempts) {
      const out = safeHttpUrl(attempt);
      if (out !== null) expect(out).toMatch(/^https?:\/\//);
    }
  });
});

describe("openSafeUrl", () => {
  let openSpy;
  beforeEach(() => {
    openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
  });
  afterEach(() => openSpy.mockRestore());

  it("opens a safe URL in a new tab without giving the page access to this window", () => {
    expect(openSafeUrl("https://example.org/page.png")).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith("https://example.org/page.png", "_blank", "noopener,noreferrer");
  });

  it.each(["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "java\tscript:x", "", null, undefined])(
    "does not open %p",
    (value) => {
      expect(openSafeUrl(value)).toBe(false);
      expect(openSpy).not.toHaveBeenCalled();
    }
  );
});

describe("safeAppPath", () => {
  it.each(["/projects/12", "/projects/12/task/5?x=1#top", "/", "/progress/3", "/a%20b"])("keeps %j", (path) => {
    expect(safeAppPath(path)).toBe(path);
  });

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,x",
    "vbscript:x",
    "https://evil.test/",
    "http://evil.test/",
    "//evil.test/x",
    "/\\evil.test/x",
    "\\\\evil.test",
    "/\t/evil.test",
    "/\n/evil.test",
    "projects/12",
    "",
    "   ",
    null,
    undefined,
    {},
    42,
  ])("replaces %j with the home path", (value) => {
    expect(safeAppPath(value)).toBe("/");
  });
});
