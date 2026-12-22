import { editableRow, rowOf } from "./annotationSave";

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
