import fs from "fs";
import path from "path";
import { forbiddenMessage, refusalMessage, saveErrorMessage, saveFailure } from "./annotationRefusal";

const refused = { status: 400, data: { message: "Why drop it?: choose at least 1" } };

describe("refusalMessage", () => {
  // The API instance resolves every status (validateStatus), so a refusal usually arrives as a response.
  it("reads a 400 message from a response or an error", () => {
    expect(refusalMessage(refused)).toBe("Why drop it?: choose at least 1");
    expect(refusalMessage({ response: refused })).toBe("Why drop it?: choose at least 1");
  });

  it.each([
    ["a saved row", { status: 200, data: { message: "Saved" } }],
    ["a server error", { status: 500, data: { message: "oops" } }],
    ["a 400 without a message", { status: 400, data: { result: ["bad"] } }],
    ["a 400 with an empty message", { status: 400, data: { message: "" } }],
    ["a message that is not text", { status: 400, data: { message: { a: 1 } } }],
    ["a network error", new Error("Network Error")],
    ["nothing", undefined],
  ])("is null for %s", (_, value) => {
    expect(refusalMessage(value)).toBeNull();
  });
});

describe("saveFailure", () => {
  it.each([200, 201])("is null for a %s", (status) => {
    expect(saveFailure({ status }, "Error")).toBeNull();
  });

  it("is the server's message for a refusal", () => {
    expect(saveFailure(refused, "Error")).toBe("Why drop it?: choose at least 1");
  });

  it.each([
    ["a server error", { status: 500 }],
    ["a 400 without a message", { status: 400, data: {} }],
    ["a network error", new Error("Network Error")],
    ["nothing", undefined],
  ])("is the fallback for %s", (_, value) => {
    expect(saveFailure(value, "Error in saving annotation")).toBe("Error in saving annotation");
  });
});

describe("saveErrorMessage", () => {
  it("is the server's message for a refusal on a custom project", () => {
    expect(saveErrorMessage("CustomAnnotation", refused, "Error")).toBe("Why drop it?: choose at least 1");
  });

  it.each([
    ["a fixed project type", "TextAuditing", refused],
    ["no project type yet", undefined, refused],
    ["a server error", "CustomAnnotation", { status: 500 }],
  ])("is the fallback for %s", (_, type, res) => {
    expect(saveErrorMessage(type, res, "Error")).toBe("Error");
  });
});

describe("forbiddenMessage", () => {
  const words = "The annotator of this work is no longer on the project, so it cannot be sent back.";

  it("is the server's message for a 403, from a response or an error", () => {
    expect(forbiddenMessage({ status: 403, data: { message: words } })).toBe(words);
    expect(forbiddenMessage({ response: { status: 403, data: { message: words } } })).toBe(words);
  });

  it.each([
    ["a saved row", { status: 200, data: { message: "Saved" } }],
    ["a 400", refused],
    ["a 403 without a message", { status: 403, data: {} }],
    ["a message that is not text", { status: 403, data: { message: { a: 1 } } }],
    ["a network error", new Error("Network Error")],
    ["nothing", undefined],
  ])("is null for %s", (_, value) => {
    expect(forbiddenMessage(value)).toBeNull();
  });

  // The review screen is too large to mount in a unit test, so this reads its source.
  it("is what the review screen says when a submit is refused", () => {
    const source = fs.readFileSync(path.join(__dirname, "../ui/pages/container/Label-Studio/ReviewLSF.jsx"), "utf8");
    expect(source).toContain('forbiddenMessage(res) ?? saveErrorMessage(projectType, res, "Error in saving annotation")');
  });
});
