import { choiceOf, configsOf, licenceUnknown, repoIdOk, revisionOk, rowsText } from "./hubModel";

// The same accepted and refused examples as the server's (backend test_pipeline_hub_import.py, card P4-1a).
describe("repo id validation matches the server's pattern", () => {
  it.each(["a/b", "HuggingFaceFW/fineweb-2", "A.b_c-d/e.f_g-h", `${"a".repeat(96)}/${"b".repeat(96)}`])(
    "accepts %s",
    (id) => expect(repoIdOk(id)).toBe(true)
  );
  it.each([
    ...["../x", "a/..", "a/b/c", "a", "", "https://huggingface.co/a/b", `a/${"b".repeat(97)}`],
    ...[`${"a".repeat(97)}/b`, "a/b\n", " a/b", "a/b?x=1"],
  ])("refuses %j", (id) => expect(repoIdOk(id)).toBe(false));
});

describe("revision validation matches the server's pattern", () => {
  it.each(["main", "v1.0", "refs/convert/parquet", "a".repeat(40)])("accepts %s", (value) =>
    expect(revisionOk(value)).toBe(true)
  );
  it.each(["a/../b", "a..b", "..", "-x", "a b", "main?x=1", "x".repeat(101), ""])("refuses %j", (value) =>
    expect(revisionOk(value)).toBe(false)
  );
});

describe("configs and splits", () => {
  const splits = [
    { config: "__proto__", split: "train", num_rows: 1 },
    { config: "constructor", split: "test", num_rows: 2 },
    { config: "__proto__", split: "test", num_rows: 3 },
  ];

  it("are grouped by name, whatever the name is", () => {
    const configs = configsOf(splits);
    expect([...configs.keys()]).toEqual(["__proto__", "constructor"]);
    expect(configs.get("__proto__").map((entry) => entry.split)).toEqual(["train", "test"]);
    expect(configs.get("toString")).toBeUndefined();
  });

  it("choose what there is only one of, and `train`", () => {
    const one = configsOf([{ config: "default", split: "validation", num_rows: 1 }]);
    expect(choiceOf(one, {})).toEqual({ config: "default", split: "validation", entry: one.get("default")[0] });
    const many = configsOf(splits);
    expect(choiceOf(many, {})).toEqual({ config: "", split: "", entry: null });
    expect(choiceOf(many, { config: "__proto__" }).split).toBe("train");
    expect(choiceOf(many, { config: "__proto__", split: "test" }).entry.num_rows).toBe(3);
    // a split of another config is not kept
    expect(choiceOf(many, { config: "constructor", split: "train" }).split).toBe("test");
  });
});

describe("row counts", () => {
  it.each([
    [{ num_rows: 226 }, "226 rows."],
    [{ num_rows: 1 }, "1 row."],
    [{ num_rows: null }, "The number of rows is not known."],
    [
      { num_rows: 1200000, partial: true, estimated_num_rows: 15244820 },
      "Only the first 1,200,000 rows can be read, of about 15,244,820.",
    ],
    [{ num_rows: 500, partial: true }, "500 rows can be read; the split is larger."],
    [{ num_rows: null, partial: true }, "Only part of this split can be read."],
  ])("say %j as %s", (entry, text) => expect(rowsText(entry)).toBe(text));
});

it("a licence that is not stated is unknown", () => {
  expect([null, "", undefined, "unknown", "Unknown"].map(licenceUnknown)).toEqual([true, true, true, true, true]);
  expect(["odc-by", "other", "cc-by-4.0"].map(licenceUnknown)).toEqual([false, false, false]);
});
