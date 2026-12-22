import { editableRow, entriesToSave, rowOf, cannotShow, draftRefusal } from "./annotationSave";

const rows = [{ id: 21 }, { id: 22 }];

describe("entriesToSave, a marked span", () => {
  const config = `<View><Text name="f_text" value="$f_text"/><Labels name="q_entities" toName="f_text"/></View>`;

  // The server checks the text of a mark against the shown text: a list, or its first letter, is refused.
  it("keeps its text as it is", () => {
    const span = { from_name: "q_entities", type: "labels", value: { start: 6, end: 11, text: "world", labels: ["place"] } };
    expect(entriesToSave(span, config)).toBe("world");
  });

  it("a string that is not a span's is still sent as one entry", () => {
    expect(entriesToSave({ from_name: "x", type: "rectangle", value: { text: "ab" } }, config)).toEqual(["ab"]);
  });
});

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

  // Skip on the review screens used to store the notes string as the answers.
  it("passes over a row whose answers are not a list", () => {
    expect(cannotShow({ result: '{"ops":[]}' }, config)).toBe(false);
  });
});

describe("draftRefusal", () => {
  const loaded = { id: 22, annotation_status: "draft" };
  const stored = (annotation_status) => [{ id: 21, annotation_status: "labeled" }, { id: 22, annotation_status }];
  const elsewhere = "Nothing was saved: this task was saved elsewhere. Reload the page.";

  it.each([
    "labeled",
    "accepted",
    "accepted_with_minor_changes",
    "accepted_with_major_changes",
    "to_be_revised",
    "validated",
    "validated_with_changes",
    "rejected",
  ])("refuses a Draft once the row has been submitted as %s", (status) => {
    expect(draftRefusal(loaded, stored(status))).toBe(elsewhere);
  });

  it.each(["draft", "unlabeled", "unreviewed", "unvalidated", "skipped"])("lets a Draft over %s work", (status) => {
    expect(draftRefusal(loaded, stored(status))).toBeNull();
  });

  it("lets a submitted row be saved as draft when this screen loaded it submitted", () => {
    expect(draftRefusal({ id: 22, annotation_status: "accepted" }, stored("accepted"))).toBeNull();
  });

  it("refuses when the row is gone", () => {
    expect(draftRefusal({ id: 99, annotation_status: "draft" }, stored("draft"))).toBe(elsewhere);
  });

  it("refuses, as a failed save, when the stored rows cannot be read", () => {
    expect(draftRefusal(loaded, new Error("Network Error"))).toBe("Error in saving annotation");
  });
});
