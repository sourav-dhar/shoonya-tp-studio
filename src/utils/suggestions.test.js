import { hiddenDetails, markForm, readSuggestions, suggestedText } from "./suggestions";

// as the server's generator writes a custom form (annotation_schema/generator.py)
const XML = `<View>
  <View>
    <Header value="Text" size="4"/>
    <Text name="f_text" value="$f_text"/>
    <Header value="Predicted label - $f_guess" size="6"/>
  </View>
  <View>
    <Header value="Keep?" size="4"/>
    <Choices name="q_decision" toName="f_text" choice="single-radio">
      <Choice value="Drop" alias="drop"/>
    </Choices>
  </View>
  <View>
    <Header value="Stars" size="4"/>
    <Rating name="q_stars" toName="f_text" maxRating="5"/>
  </View>
  <View>
    <Header value="Note" size="4"/>
    <TextArea name="q_note" toName="f_text"/>
  </View>
</View>`;

const parse = (xml) => {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
};

describe("markForm", () => {
  it("puts an empty place before every choice and rating control of a custom form, and nothing else", () => {
    const doc = parse(markForm(XML, "CustomAnnotation"));
    const choices = doc.querySelector('Choices[name="q_decision"]');
    expect(choices.previousElementSibling.getAttribute("className")).toBe("shoonya-suggest-decision");
    expect(choices.previousElementSibling.children).toHaveLength(0);
    expect(doc.querySelector('Rating[name="q_stars"]').previousElementSibling.getAttribute("className")).toBe(
      "shoonya-suggest-stars"
    );
    expect(doc.querySelectorAll('[className^="shoonya-suggest-"]')).toHaveLength(2);
  });

  it("wraps each detail line, so that one can be left out", () => {
    const doc = parse(markForm(XML, "CustomAnnotation"));
    const line = doc.querySelector('View[className="shoonya-detail-guess"] > Header');
    expect(line.getAttribute("value")).toBe("Predicted label - $f_guess");
    expect(doc.querySelectorAll('[className^="shoonya-detail-"]')).toHaveLength(1);
  });

  it("changes nothing else in the form", () => {
    const stripped = markForm(XML, "CustomAnnotation")
      .replace(/<View className="shoonya-suggest-[a-z0-9_]+"\/>/g, "")
      .replace(/<View className="shoonya-detail-[a-z0-9_]+">(.*?)<\/View>/g, "$1");
    expect(stripped).toBe(XML);
  });

  it("leaves every other project type's form alone", () => {
    expect(markForm(XML, "TextAuditing")).toBe(XML);
    expect(markForm(undefined, "CustomAnnotation")).toBeUndefined();
  });
});

const entry = { value: "drop", labels: ["Drop"], score: 0.93, field: "guess", column: "predicted_label" };
const body = (suggestions) => ({ schema_version: 1, ignored: 0, suggestions });

describe("readSuggestions", () => {
  it("lists what the server suggests", () => {
    expect(readSuggestions(body({ decision: entry }))).toEqual([["decision", entry]]);
    expect(readSuggestions(body({}))).toEqual([]);
  });

  it("is null when the answer is not the contract's", () => {
    expect(readSuggestions(null)).toBeNull();
    expect(readSuggestions({})).toBeNull();
    expect(readSuggestions(body([entry]))).toBeNull();
    expect(readSuggestions("<html>")).toBeNull();
  });

  it("leaves out an entry it cannot show, and a name that could not be a question's", () => {
    const found = readSuggestions(
      body({
        decision: entry,
        no_labels: { ...entry, labels: [] },
        odd_labels: { ...entry, labels: [{}] },
        "a b}": entry,
        nothing: null,
      })
    );
    expect(found.map(([name]) => name)).toEqual(["decision"]);
  });
});

describe("suggestedText", () => {
  it("says the answer, the score and the column", () => {
    expect(suggestedText(entry)).toBe("Suggested: Drop, 0.93, from predicted_label");
  });

  it.each([
    [null, "Suggested: Drop, from predicted_label"],
    [0.9349, "Suggested: Drop, 0.93, from predicted_label"],
    [0.5, "Suggested: Drop, 0.50, from predicted_label"],
    [1, "Suggested: Drop, 1, from predicted_label"],
    [0, "Suggested: Drop, 0, from predicted_label"],
    [0.0012345, "Suggested: Drop, 0.0012, from predicted_label"],
    [-0.25, "Suggested: Drop, -0.25, from predicted_label"],
  ])("writes the score %s", (score, said) => {
    expect(suggestedText({ ...entry, score })).toBe(said);
  });

  it("separates several answers with a semicolon, as a label may hold a comma", () => {
    expect(suggestedText({ ...entry, value: ["a", "b"], labels: ["Menus, boilerplate", "Other"], score: null })).toBe(
      "Suggested: Menus, boilerplate; Other, from predicted_label"
    );
  });

  it("names a rating's level as the form does", () => {
    expect(suggestedText({ ...entry, value: 5, labels: ["Excellent"], score: null })).toBe(
      "Suggested: 5 - Excellent, from predicted_label"
    );
    expect(suggestedText({ ...entry, value: 4, labels: ["4"], score: null })).toBe("Suggested: 4, from predicted_label");
  });
});

describe("hiddenDetails", () => {
  it("names the fields whose value a suggestion shows", () => {
    expect(hiddenDetails([["decision", entry], ["other", { ...entry, field: "guess" }]])).toEqual(["guess"]);
    expect(hiddenDetails([["decision", { ...entry, field: "x}body{" }]])).toEqual([]);
  });
});
