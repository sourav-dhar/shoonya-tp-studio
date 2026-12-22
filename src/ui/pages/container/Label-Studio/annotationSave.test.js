import { editableRow, entriesToSave, rowOf, cannotShow } from "./annotationSave";

const rows = [{ id: 21 }, { id: 22 }];

describe("rowOf", () => {
  it("is the row Label Studio built the annotation from, whatever its answers are", () => {
    expect(rowOf(rows, { type: "annotation", pk: 22 })).toBe(rows[1]);
    expect(rowOf(rows, { type: "annotation", pk: "22" })).toBe(rows[1]);
  });

  it.each([
    ["a prediction with the same number", { type: "prediction", pk: 21 }],
    ["an annotation that was never saved", { type: "annotation" }],
    ["another row", { type: "annotation", pk: 99 }],
    ["nothing selected", null],
  ])("is no row for %s", (_, selected) => {
    expect(rowOf(rows, selected)).toBeUndefined();
  });
});

describe("editableRow", () => {
  const selected = { type: "annotation", pk: 21 };

  it("is the remembered row while it is on screen", () => {
    expect(editableRow(rows, 21, selected)).toBe(rows[0]);
  });

  it.each([
    ["the screen is read only (no remembered row)", null],
    ["another row is remembered", 22],
  ])("is no row when %s", (_, rowId) => {
    expect(editableRow(rows, rowId, selected)).toBeUndefined();
  });
});

describe("entriesToSave", () => {
  const config = `<View>
    <TextArea name="prefilled" toName="text" value="$text" maxSubmissions="1"/>
    <TextArea
      name="region_text" toName="image_url" perRegion="true" placeholder="value = > text"
    />
  </View>`;
  const item = (from_name, text) => ({ from_name, value: { text } });

  it("keeps every entry of a box that starts empty", () => {
    expect(entriesToSave(item("region_text", ["first", "second"]), config)).toEqual(["first", "second"]);
  });

  it("sends the saved entry only for a box Label Studio fills again", () => {
    expect(entriesToSave(item("prefilled", ["saved", "the prefill"]), config)).toEqual(["saved"]);
  });

  it.each([
    ["the config does not show the box", config],
    ["there is no config", undefined],
  ])("keeps the first entry when %s", (_, shown) => {
    expect(entriesToSave(item("unknown", ["first", "second"]), shown)).toEqual(["first"]);
  });

  it("wraps a bare string whole, not its first letter", () => {
    expect(entriesToSave(item("region_text", "word"), config)).toEqual(["word"]);
    expect(entriesToSave(item("prefilled", "word"), config)).toEqual(["word"]);
  });
});

describe("cannotShow", () => {
  const config = `<View><Text name="audio_url" value="$a"/><TextArea name='transcribed_json' toName="audio_url"/></View>`;
  const answer = (from_name, to_name = "audio_url", type = "textarea") => ({ from_name, to_name, type });

  it("is false when every answer has its box", () => {
    expect(cannotShow({ result: [answer("transcribed_json")] }, config)).toBe(false);
  });

  it("is true for an answer to a box or an object the config does not have", () => {
    expect(cannotShow({ result: [answer("transcribed_json"), answer("verbatim")] }, config)).toBe(true);
    expect(cannotShow({ result: [answer("transcribed_json", "image_url")] }, config)).toBe(true);
  });

  it("passes over relations and rows without answers", () => {
    expect(cannotShow({ result: [{ type: "relation", from_id: "a", to_id: "b" }] }, config)).toBe(false);
    expect(cannotShow({ result: [] }, config)).toBe(false);
    expect(cannotShow(undefined, config)).toBe(false);
  });
});
