import { escapeXml } from "./xmlEscape";

const parse = (xml) => new DOMParser().parseFromString(xml, "text/xml");

describe("escapeXml", () => {
  it("escapes the five XML special characters", () => {
    expect(escapeXml(`a & b < c > d " e '`)).toBe("a &amp; b &lt; c &gt; d &quot; e &apos;");
  });

  it("escapes the ampersand first, so entities are not double decoded", () => {
    expect(escapeXml("&lt;")).toBe("&amp;lt;");
  });

  it("turns null, undefined and numbers into text the way a template literal did", () => {
    expect(escapeXml(undefined)).toBe("undefined");
    expect(escapeXml(null)).toBe("null");
    expect(escapeXml(42)).toBe("42");
    expect(escapeXml(false)).toBe("false");
  });

  it("turns tabs and line breaks into one space each, as an XML parser did with the old unescaped output", () => {
    const text = "l1\nl2\r\nl3\rl4\tx";
    const doc = parse(`<a v="${escapeXml(text)}"/>`);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(doc.documentElement.getAttribute("v")).toBe("l1 l2 l3 l4 x");
    // Same text, written raw into the attribute the way the generators used to: identical result.
    expect(parse(`<a v="${text}"/>`).documentElement.getAttribute("v")).toBe("l1 l2 l3 l4 x");
    expect(escapeXml(text)).toBe("l1 l2 l3 l4 x");
  });

  it("drops characters that are not allowed in XML 1.0 so one bad byte cannot break the whole config", () => {
    const doc = parse(`<a v="${escapeXml("a\u0000b\u0008c\u000bd\u001fe￾f")}"/>`);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(doc.documentElement.getAttribute("v")).toBe("abcdef");
  });

  it("round-trips astral characters and Indic text", () => {
    const text = "\u{1F600} ককবরক \u{11124}";
    const doc = parse(`<a v="${escapeXml(text)}"/>`);
    expect(doc.documentElement.getAttribute("v")).toBe(text);
  });
});

describe("escapeXml lone surrogates", () => {
  it("drops a lone surrogate but keeps a valid pair", () => {
    expect(escapeXml("a\uD800b\uDC00c\u{1F600}")).toBe("abc\u{1F600}");
  });
});
