import {
  REVIEW_ANNOTATOR_COLUMN,
  annotatorOfTask,
  hasAnnotatorColumn,
} from "./reviewTaskAnnotator";

describe("review list annotator column", () => {
  it("shows the user name, never the e-mail address the project editors also receive", () => {
    expect(
      annotatorOfTask({ annotator_username: "rita", annotator_mail: "rita@example.test" })
    ).toBe("rita");
  });

  it("works for the response a reviewer gets (user name only)", () => {
    const task = { id: 4, annotator_username: "rita" };
    expect(hasAnnotatorColumn(task)).toBe(true);
    expect(annotatorOfTask(task)).toBe("rita");
  });

  it("falls back to a dash when nobody is named, so the cells of a row stay aligned", () => {
    expect(annotatorOfTask({ annotator_username: "" })).toBe("-");
    expect(annotatorOfTask({})).toBe("-");
    expect(annotatorOfTask(undefined)).toBe("-");
  });

  it("only the review list has the column", () => {
    expect(hasAnnotatorColumn({ id: 1, data: {} })).toBe(false);
    expect(hasAnnotatorColumn(undefined)).toBe(false);
  });

  it("is headed 'Annotator', not 'Annotator Email'", () => {
    expect(REVIEW_ANNOTATOR_COLUMN).toBe("Annotator");
  });
});
