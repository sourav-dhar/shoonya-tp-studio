import { convertDataToHtmlTable, escapeHtml, parseHtmlTableToData } from "./ocrTableHtml";

const columns = [
  { accessor: "col1", Header: "Name" },
  { accessor: "col2", Header: "Note" },
];

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("convertDataToHtmlTable", () => {
  it("escapes markup in cells and headers", () => {
    const html = convertDataToHtmlTable(
      [{ id: 1, col1: "<img src=x onerror=alert(1)>", col2: 'a & b "q"' }],
      [{ accessor: "col1", Header: "<b>H</b>" }, columns[1]]
    );
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("a &amp; b &quot;q&quot;");
    expect(html).toContain("<th>&lt;b&gt;H&lt;/b&gt;</th>");
    // The document is still a table of the right shape.
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("img, b, script")).toHaveLength(0);
    expect(doc.querySelectorAll("th")).toHaveLength(2);
    expect(doc.querySelectorAll("td")).toHaveLength(2);
  });

  it("escapes merged cells too", () => {
    const html = convertDataToHtmlTable(
      [{ id: 1, col1: "<i>x</i>", col2: "" }],
      columns,
      { "0-0": { isFirst: true, colSpan: 2, rowSpan: 1, startRow: 0, startCol: 0 }, "0-1": { hidden: true } }
    );
    expect(html).toContain('<td colSpan="2" rowSpan="1">&lt;i&gt;x&lt;/i&gt;</td>');
  });
});

describe("round trip", () => {
  const cases = [
    "<b>bold</b>",
    "a < b && c > d",
    '5 > 3 "quoted" \'single\'',
    "&lt;already escaped&gt;",
    "<script>alert(1)</script>",
    "plain",
    "line1\nline2",
    "ককবরক 𑄌𑄋𑄴𑄟𑄳𑄦",
  ];
  it.each(cases)("keeps %j as typed", (text) => {
    const html = convertDataToHtmlTable([{ id: 1, col1: text, col2: "x" }], columns);
    const { rows, columns: parsed } = parseHtmlTableToData(html);
    expect(rows[0].col1).toBe(text);
    expect(rows[0].col2).toBe("x");
    expect(parsed.map((c) => c.Header)).toEqual(["Name", "Note"]);
  });

  it("keeps a typed header as typed", () => {
    const html = convertDataToHtmlTable([{ id: 1, col1: "a", col2: "b" }], [{ accessor: "col1", Header: "<h1>" }, columns[1]]);
    expect(parseHtmlTableToData(html).columns[0].Header).toBe("<h1>");
  });
});

describe("parseHtmlTableToData still reads tables written before the escaping", () => {
  it("reads <br> as a line break, drops tags and decodes entities", () => {
    const html =
      "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>one<br>two</td><td><b>bold</b> &amp; more</td></tr></tbody></table>";
    const { rows } = parseHtmlTableToData(html);
    expect(rows[0].col1).toBe("one\ntwo");
    expect(rows[0].col2).toBe("bold & more");
  });

  it("reads merged cells", () => {
    const html =
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td colSpan="2" rowSpan="1">x</td></tr></tbody></table>';
    const { rows, mergedCells } = parseHtmlTableToData(html);
    expect(rows[0].col1).toBe("x");
    expect(mergedCells["0-0"]).toMatchObject({ isFirst: true, colSpan: 2 });
  });

  it("returns empty data for text that is not a table", () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseHtmlTableToData("just text")).toEqual({ rows: [], columns: [], mergedCells: {} });
  });
});

describe("escapeHtml", () => {
  it("handles non-strings", () => {
    expect(escapeHtml(5)).toBe("5");
    expect(escapeHtml(undefined)).toBe("undefined");
  });
});
