import { MAX_KEPT, filterOps, importBody, initialForm, isScalar, keyOf, problemsOf, slugKey } from "./importModel";
import { MAPPABLE_COLUMNS, MAPPABLE_ROWS, SHA } from "./__fixtures__/jobs";

// The rules of mapping, sampling and the request body. The server (backend hub/payload.py) checks every one again.

const form = (over = {}) => ({ ...initialForm(MAPPABLE_COLUMNS, MAPPABLE_ROWS, 42), language: "Kokborok", ...over });
const job = { repo_id: "a/b", revision_sha: SHA, config: "trp_Latn", split: "train" };

describe("keys are slugged as the server slugs them", () => {
  it.each([
    ["Lang Score", "lang_score"],
    ["=cmd", "cmd"],
    ["Éclair", "eclair"],
    ["বাংলা", "col"],
    ["1st", "c_1st"],
    ["__proto__", "proto"],
    ["x".repeat(70), "x".repeat(64)],
  ])("%s -> %s", (name, key) => expect(slugKey(name)).toBe(key));
});

describe("mapping defaults: scalar columns kept, primary text suggested, keys slugged", () => {
  it("keeps the scalar columns, not the lists", () => {
    const kept = form().columns.filter((column) => column.keep);
    expect(kept.map((column) => column.name)).toEqual(["url", "text", "language_score", "Top Label", "__proto__"]);
  });

  it.each([
    ["string", true],
    ["large_string", true],
    ["int64", true],
    ["float32", true],
    ["bool", true],
    ["class_label", true],
    ["timestamp[s]", true],
    ["list", false],
    ["struct", false],
    ["image", false],
    ["audio", false],
  ])("a %s column is scalar: %s", (type, scalar) => expect(isScalar(type)).toBe(scalar));

  it("suggests the column named text, stored under the key text", () => {
    const made = form();
    expect(made.text).toBe("text");
    expect(made.columns.map((column) => keyOf(column, made.text))).toEqual([
      "url",
      "text",
      "language_score",
      "tags",
      "top_label",
      "proto",
    ]);
  });

  it("without one, suggests the string column with the longest values", () => {
    const columns = [
      { name: "id", type: "string" },
      { name: "body", type: "string" },
      { name: "n", type: "int64" },
    ];
    const made = initialForm(columns, [{ id: "a1", body: "a much longer piece of writing", n: 123456789012 }], 1);
    expect(made.text).toBe("body");
    expect(keyOf(made.columns[1], made.text)).toBe("text");
    expect(keyOf(made.columns[0], made.text)).toBe("id");
  });

  it("gives colliding names their own keys, and leaves `text` to the main text", () => {
    const columns = ["a b", "a_b", "Text", "text"].map((name) => ({ name, type: "string" }));
    const made = initialForm(columns, [], 1);
    expect(made.text).toBe("text");
    expect(made.columns.map((column) => keyOf(column, made.text))).toEqual(["a_b", "a_b_2", "text_2", "text"]);
    // another column becomes the text: the column named text gets a key of its own
    expect(made.columns.map((column) => keyOf(column, "a b"))).toEqual(["text", "a_b_2", "text_2", "text_3"]);
  });

  it(`keeps at most ${64} columns, the main text among them`, () => {
    const columns = Array.from({ length: 80 }, (_, i) => ({ name: i === 70 ? "text" : `c${i}`, type: "string" }));
    const made = initialForm(columns, [], 1);
    const kept = made.columns.filter((column) => column.keep);
    expect(MAX_KEPT).toBe(64);
    expect(kept).toHaveLength(64);
    expect(kept.map((column) => column.name)).toContain("text");
  });

  it("suggests nothing when no column can hold text", () => {
    expect(initialForm([{ name: "n", type: "int64" }], [], 1).text).toBe("");
  });

  it("starts with 1,000 rows, spread blocks, the given seed, exact duplicates skipped", () => {
    expect(form()).toMatchObject({ rowCap: "1000", mode: "spread", seed: "42", filters: [], exact: true, near: false });
  });
});

it("offers the comparisons that fit a column's type", () => {
  expect(filterOps("float64")).toEqual(["min", "max", "equals"]);
  expect(filterOps("string")).toEqual(["len_min", "len_max", "equals"]);
  expect(filterOps("class_label")).toEqual(["len_min", "len_max", "equals"]);
  expect(filterOps("bool")).toEqual([]);
  expect(filterOps("list")).toEqual([]);
});

describe("what must be put right before the import can start", () => {
  const messages = (over) => [...problemsOf(form(over)).keys()];

  it("nothing, for the defaults and a language", () => expect(messages()).toEqual([]));

  it("a language and a main text", () => {
    expect(messages({ language: "", text: "" })).toEqual(["hub-text", "hub-language"]);
  });

  it("a key that is not one, or used twice", () => {
    const columns = form().columns.map((column, at) => (at === 0 ? { ...column, key: "Bad Key" } : column));
    expect(messages({ columns })).toEqual(["hub-key-0"]);
    const twice = form().columns.map((column, at) => (at === 0 ? { ...column, key: "proto" } : column));
    expect(messages({ columns: twice })).toEqual(["hub-key-5"]);
    const asText = form().columns.map((column, at) => (at === 0 ? { ...column, key: "text" } : column));
    expect(messages({ columns: asText })).toEqual(["hub-key-0"]);
  });

  it("but not the key of a column that is left out", () => {
    const columns = form().columns.map((column, at) => (at === 0 ? { ...column, key: "!", keep: false } : column));
    expect(messages({ columns })).toEqual([]);
  });

  it.each(["", "0", "20001", "1.5", "abc", "-3", "1e3"])("a row cap of %p", (rowCap) => {
    expect(messages({ rowCap })).toEqual(["hub-rows"]);
  });

  it.each(["", "-1", "1.5", "9007199254740992"])("a seed of %p, unless the first rows are taken", (seed) => {
    expect(messages({ seed })).toEqual(["hub-seed"]);
    expect(messages({ seed, mode: "head" })).toEqual([]);
  });

  it.each([
    [{ column: "", op: "", value: "" }, "hub-filter-1-column"],
    [{ column: "language_score", op: "min", value: "" }, "hub-filter-1-value"],
    [{ column: "language_score", op: "min", value: "high" }, "hub-filter-1-value"],
    [{ column: "text", op: "len_min", value: "2.5" }, "hub-filter-1-value"],
    [{ column: "text", op: "len_max", value: "-1" }, "hub-filter-1-value"],
    [{ column: "text", op: "equals", value: "x".repeat(1001) }, "hub-filter-1-value"],
  ])("a filter %o", (filter, id) => {
    expect(messages({ filters: [{ id: 1, ...filter }] })).toEqual([id]);
  });
});

describe("the body of an import", () => {
  it("has exactly the keys the server knows, pinned to the checked commit", () => {
    expect(importBody(form(), { datasetId: "7", job })).toEqual({
      dataset_instance_id: 7,
      kind: "import",
      repo_id: "a/b",
      revision: SHA,
      config: "trp_Latn",
      split: "train",
      mapping: {
        columns: Object.fromEntries([
          ["url", "url"],
          ["text", "text"],
          ["language_score", "language_score"],
          ["Top Label", "top_label"],
          ["__proto__", "proto"],
        ]),
        text_column: "text",
        language: "Kokborok",
      },
      options: {
        row_cap: 1000,
        mode: "spread",
        seed: 42,
        filters: [],
        dedupe: { exact: true, near: false },
        license_acknowledged: true,
      },
    });
  });

  it("keeps a column called __proto__ as a key on the wire", () => {
    const sent = JSON.stringify(importBody(form(), { datasetId: "7", job }));
    expect(sent).toContain('"__proto__":"proto"');
  });

  it("sends the id column, typed filter values, and no seed for the first rows", () => {
    const filters = [
      { id: 1, column: "language_score", op: "min", value: " 0.9 " },
      { id: 2, column: "text", op: "len_max", value: "500" },
      { id: 3, column: "Top Label", op: "equals", value: "news " },
      { id: 4, column: "language_score", op: "equals", value: "1" },
    ];
    const body = importBody(form({ mode: "head", external: "url", filters, near: true, exact: false }), {
      datasetId: "7",
      job,
    });
    expect(body.mapping.external_id_column).toBe("url");
    expect(body.options).toEqual({
      row_cap: 1000,
      mode: "head",
      filters: [
        { column: "language_score", op: "min", value: 0.9 },
        { column: "text", op: "len_max", value: 500 },
        { column: "Top Label", op: "equals", value: "news " },
        { column: "language_score", op: "equals", value: 1 },
      ],
      dedupe: { exact: false, near: true },
      license_acknowledged: true,
    });
  });
});
