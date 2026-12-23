import {
  conditionSources,
  emptySchema,
  freeHotkeys,
  problemsByPath,
  schemaReducer,
  suggestCode,
  toSchema,
} from "./schemaModel";
import dialect from "./__fixtures__/presets/dialect_validation.json";
import spans from "./__fixtures__/presets/entity_spans.json";
import toxicity from "./__fixtures__/presets/toxicity.json";
import translation from "./__fixtures__/presets/translation_correctness.json";
import keepDrop from "./__fixtures__/presets/web_text_keep_drop.json";

// The preset fixtures are copies of the backend's projects/annotation_schema/presets/*.json.

const run = (state, ...actions) => actions.reduce(schemaReducer, state);
const last = (list) => list[list.length - 1];
const load = (schema) => run(emptySchema(), { type: "loadPreset", schema });
const names = (list) => list.map((row) => row.name);
const titles = (list) => list.map((row) => row.title);
const codes = (question) => (question.options || question.labels).map((o) => o.code);
const set = (state, id, changes) => run(state, { type: "updateQuestion", id, changes });
const setOption = (state, questionId, id, changes) =>
  run(state, { type: "updateOption", questionId, id, changes });

function addQuestion(state, title, questionType = "single_choice") {
  const added = run(state, { type: "addQuestion", questionType });
  const id = last(added.questions).id;
  return [set(added, id, { title }), id];
}

function addOption(state, questionId, label) {
  const added = run(state, { type: "addOption", questionId });
  const question = added.questions.find((q) => q.id === questionId);
  const id = last(question.options || question.labels).id;
  return [setOption(added, questionId, id, { label }), id];
}

describe("reducer keeps order", () => {
  it("on add, move and remove of fields", () => {
    let state = emptySchema();
    for (const key of ["text", "url", "score"]) state = run(state, { type: "addField", column: { key, kinds: ["str"] } });
    expect(names(state.fields)).toEqual(["text", "url", "score"]);
    const [text, url, score] = state.fields.map((f) => f.id);
    state = run(state, { type: "moveField", id: score, by: -1 });
    expect(names(state.fields)).toEqual(["text", "score", "url"]);
    state = run(state, { type: "moveField", id: text, by: 1 });
    expect(names(state.fields)).toEqual(["score", "text", "url"]);
    state = run(state, { type: "removeField", id: text });
    expect(names(state.fields)).toEqual(["score", "url"]);
    expect(toSchema(state).fields.map((f) => f.source)).toEqual(["score", "url"]);
    expect(state.fields[1].id).toBe(url);
  });

  it("on add, move and remove of questions", () => {
    let state = emptySchema();
    let a, b, c;
    [state, a] = addQuestion(state, "A");
    [state, b] = addQuestion(state, "B", "rating");
    [state, c] = addQuestion(state, "C", "text");
    state = run(state, { type: "moveQuestion", id: c, by: -1 });
    expect(titles(state.questions)).toEqual(["A", "C", "B"]);
    state = run(state, { type: "moveQuestion", id: a, by: 1 });
    expect(titles(state.questions)).toEqual(["C", "A", "B"]);
    state = run(state, { type: "removeQuestion", id: a });
    expect(titles(toSchema(state).questions)).toEqual(["C", "B"]);
    expect(state.questions.map((q) => q.id)).toEqual([c, b]);
  });

  it("on add, move and remove of options and span labels", () => {
    for (const questionType of ["multi_choice", "span_labels"]) {
      let state = emptySchema();
      let q, x, y;
      [state, q] = addQuestion(state, "Q", questionType);
      const first = (state.questions[0].options || state.questions[0].labels)[0].id;
      state = setOption(state, q, first, { label: "one" });
      [state, x] = addOption(state, q, "two");
      [state, y] = addOption(state, q, "three");
      state = run(state, { type: "moveOption", questionId: q, id: y, by: -1 });
      expect(codes(state.questions[0])).toEqual(["one", "three", "two"]);
      state = run(state, { type: "removeOption", questionId: q, id: first });
      const sent = toSchema(state).questions[0];
      expect((sent.options || sent.labels).map((o) => o.label)).toEqual(["three", "two"]);
      expect(x).not.toBe(y);
    }
  });

  it("does nothing when a move would leave the list", () => {
    const state = load(keepDrop);
    expect(run(state, { type: "moveQuestion", id: state.questions[0].id, by: -1 })).toEqual(state);
    expect(run(state, { type: "moveField", id: last(state.fields).id, by: 1 })).toEqual(state);
    expect(run(state, { type: "moveField", id: "nothing", by: 1 })).toEqual(state);
    expect(run(state, { type: "no such action" })).toBe(state);
  });

  it("never changes the state it was given", () => {
    const state = load(keepDrop);
    const before = JSON.stringify(state);
    const [first, second] = state.questions;
    run(state, { type: "moveQuestion", id: first.id, by: 1 });
    run(state, { type: "removeQuestion", id: first.id });
    run(state, { type: "removeField", id: state.fields[0].id });
    run(state, { type: "removeOption", questionId: second.id, id: second.options[0].id });
    setOption(state, first.id, first.options[0].id, { label: "Changed" });
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe("suggestCode", () => {
  it('turns "Spam or ads" into spam_or_ads and gives nothing for a Bengali label', () => {
    expect(suggestCode("Spam or ads")).toBe("spam_or_ads");
    expect(suggestCode("স্প্যাম বা বিজ্ঞাপন")).toBe("");
  });

  it("keeps only what the server accepts as a code", () => {
    expect(suggestCode("  Menus, cookie notices -- boilerplate! ")).toBe("menus_cookie_notices_boilerplate");
    expect(suggestCode("Don't know")).toBe("dont_know");
    expect(suggestCode("Café")).toBe("cafe");
    expect(suggestCode("Grade 2 (of 3)")).toBe("grade_2_of_3");
    expect(suggestCode("a".repeat(60))).toBe("a".repeat(40));
    expect(suggestCode(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
  });

  it("gives nothing when it would have to guess", () => {
    // a part of the label in another script, a digit first, a word Label Studio reads as a switch
    for (const label of ["Sylheti সিলেটি", "𑄌𑄋𑄴𑄟𑄳𑄦", "১ম", "2nd", "True", "false", "", "?!", undefined]) {
      expect(suggestCode(label)).toBe("");
    }
  });
});

describe("codes and names follow the label until typed", () => {
  it("suggests an option code, and leaves a Bengali label without one", () => {
    let state = emptySchema();
    let q, o;
    [state, q] = addQuestion(state, "Q");
    [state, o] = addOption(state, q, "Spam or ads");
    const code = () => last(state.questions[0].options).code;
    expect(code()).toBe("spam_or_ads");
    state = setOption(state, q, o, { label: "স্প্যাম" });
    expect(code()).toBe("");
    state = setOption(state, q, o, { code: "spam" });
    state = setOption(state, q, o, { label: "Advertising" });
    expect(code()).toBe("spam");
    // an emptied code box hands the code back to the label
    state = setOption(state, q, o, { code: "" });
    expect(code()).toBe("");
    state = setOption(state, q, o, { label: "Adverts" });
    expect(code()).toBe("adverts");
  });

  it("keeps the codes of a loaded preset when its labels are translated", () => {
    let state = load(keepDrop);
    const [decision] = state.questions;
    state = setOption(state, decision.id, decision.options[0].id, { label: "রাখুন" });
    state = set(state, decision.id, { title: "নথি রাখবেন?" });
    expect(toSchema(state).questions[0].name).toBe("decision");
    expect(toSchema(state).questions[0].options[0]).toMatchObject({ code: "keep", label: "রাখুন" });
  });

  it("names new questions and fields so that no two are alike", () => {
    let state = emptySchema();
    let bengali;
    [state] = addQuestion(state, "Comment");
    [state] = addQuestion(state, "Comment");
    [state, bengali] = addQuestion(state, "মন্তব্য");
    expect(names(state.questions)).toEqual(["comment", "comment_2", "question_1"]);
    state = set(state, bengali, { name: "note" });
    state = set(state, bengali, { title: "Other" });
    expect(last(state.questions).name).toBe("note");

    state = run(state, { type: "addField" }, { type: "addField" });
    expect(names(state.fields)).toEqual(["field_1", "field_2"]);
    state = run(state, { type: "updateField", id: state.fields[0].id, changes: { title: "Source text" } });
    expect(names(state.fields)).toEqual(["source_text", "field_2"]);
  });

  it("makes a field from a dataset column", () => {
    const long = `c_${"x".repeat(50)}`;
    const state = run(
      emptySchema(),
      { type: "addField", column: { key: "text", kinds: ["str"] } },
      { type: "addField", column: { key: "language_score", kinds: ["num"] } },
      { type: "addField", column: { key: long, kinds: [] } },
      { type: "addField", column: { key: "text", kinds: ["str", "num"] } },
    );
    expect(toSchema(state).fields).toEqual([
      { name: "text", title: "text", type: "text", source: "text" },
      { name: "language_score", title: "language_score", type: "metadata", source: "language_score" },
      { name: long.slice(0, 40), title: long, type: "metadata", source: long },
      { name: "text_2", title: "text", type: "text", source: "text" },
    ]);
  });
});

describe("free hotkeys", () => {
  const ALL = "abcdefghijklmnopqrstvwxyz0123456789".split("");

  it("never offers u or a used key, across questions and span labels", () => {
    expect(freeHotkeys(emptySchema())).toEqual(ALL);
    expect(freeHotkeys(emptySchema())).toHaveLength(35);
    expect(ALL).not.toContain("u");
    const state = run(load(keepDrop), { type: "addQuestion", questionType: "span_labels" });
    const spanQuestion = last(state.questions);
    const withKey = setOption(state, spanQuestion.id, spanQuestion.labels[0].id, { hotkey: "5" });
    expect(freeHotkeys(withKey)).toEqual(ALL.filter((key) => !["k", "d", "5"].includes(key)));
    expect(freeHotkeys(toSchema(withKey))).toEqual(freeHotkeys(withKey));
    expect(freeHotkeys(spans)).toEqual(ALL.filter((key) => !["p", "l", "o", "d", "x"].includes(key)));
  });

  it("does not let an option take u or a key in use, and frees a cleared one", () => {
    let state = load(keepDrop);
    const [decision] = state.questions;
    const [keep, drop] = decision.options;
    const key = () => toSchema(state).questions[0].options[1].hotkey;
    for (const taken of ["u", "k", "K", "ab"]) {
      state = setOption(state, decision.id, drop.id, { hotkey: taken });
      expect(key()).toBe("d");
    }
    state = setOption(state, decision.id, keep.id, { hotkey: "k" });
    expect(toSchema(state).questions[0].options[0].hotkey).toBe("k");
    state = setOption(state, decision.id, drop.id, { hotkey: "" });
    expect(key()).toBeUndefined();
    expect(freeHotkeys(state)).toContain("d");
  });

  it("frees the keys of a question that loses its options", () => {
    const state = load(keepDrop);
    const next = run(state, { type: "setQuestionType", id: state.questions[0].id, questionType: "number" });
    expect(freeHotkeys(next)).toEqual(ALL);
  });
});

describe("references follow renames and removals", () => {
  it("serialises a condition, a target and a pre-fill by the current names and codes", () => {
    let state = load(translation);
    const [source, translated] = state.fields;
    const correct = state.questions[0];
    state = run(state, { type: "updateField", id: translated.id, changes: { name: "output" } });
    state = set(state, correct.id, { name: "verdict" });
    state = setOption(state, correct.id, correct.options[1].id, { code: "errors" });
    const sent = toSchema(state);
    const corrected = sent.questions.find((q) => q.name === "corrected");
    expect(corrected).toMatchObject({ target: "output", prefill_field: "output" });
    expect(corrected.visible_when).toEqual({ question: "verdict", any_of: ["errors", "wrong"] });
    expect(sent.fields[0].name).toBe(source.name);
  });

  it("keeps the two references apart while a code passes through another one", () => {
    let state = load(translation);
    const correct = state.questions[0];
    for (const code of ["wrong", "wron", "has"]) state = setOption(state, correct.id, correct.options[1].id, { code });
    const sent = toSchema(state).questions.find((q) => q.name === "corrected");
    expect(sent.visible_when.any_of).toEqual(["has", "wrong"]);
  });

  it("drops what pointed at a removed field, question or option", () => {
    let state = load(translation);
    const correct = state.questions[0];
    state = run(state, { type: "removeOption", questionId: correct.id, id: correct.options[1].id });
    const corrected = () => toSchema(state).questions.find((q) => q.name === "corrected");
    expect(corrected().visible_when.any_of).toEqual(["wrong"]);
    // no code left: the condition stays, so that the server says so beside it
    state = run(state, { type: "removeOption", questionId: correct.id, id: correct.options[2].id });
    expect(corrected().visible_when).toEqual({ question: correct.name, any_of: [] });
    state = run(state, { type: "removeQuestion", id: correct.id });
    expect(corrected().visible_when).toBeUndefined();
    state = run(state, { type: "removeField", id: state.fields[1].id });
    expect(corrected()).not.toHaveProperty("target");
    expect(corrected()).not.toHaveProperty("prefill_field");
  });

  it("keeps the options and the conditions while the type is changed and changed back", () => {
    for (const other of ["rating", "number", "text", "span_labels"]) {
      let state = load(keepDrop);
      const [decision, reasons] = state.questions;
      for (const id of [decision.id, reasons.id]) state = run(state, { type: "setQuestionType", id, questionType: other });
      state = run(state, { type: "setQuestionType", id: decision.id, questionType: "single_choice" });
      state = run(state, { type: "setQuestionType", id: reasons.id, questionType: "multi_choice" });
      const [first, second] = toSchema(state).questions;
      expect(first.options).toEqual(keepDrop.questions[0].options);
      expect(second.options).toEqual(keepDrop.questions[1].options);
      expect(second.visible_when).toEqual({ question: "decision", any_of: ["drop"] });
    }
  });

  it("sends a condition on a source that is no longer a choice question, for the server to report", () => {
    for (const questionType of ["rating", "span_labels"]) {
      const state = load(keepDrop);
      const next = run(state, { type: "setQuestionType", id: state.questions[0].id, questionType });
      expect(toSchema(next).questions[1].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
    }
  });
});

describe("question types", () => {
  it("sends only the keys of the question's own type", () => {
    let state = load(keepDrop);
    const [decision, reasons] = state.questions;
    state = run(state, { type: "setQuestionType", id: reasons.id, questionType: "rating" });
    expect(toSchema(state).questions[1]).toEqual({
      name: "drop_reasons",
      title: "Why drop it?",
      type: "rating",
      required: true,
      visible_when: { question: "decision", any_of: ["drop"] },
    });
    state = run(state, { type: "setQuestionType", id: decision.id, questionType: "span_labels" });
    const sent = toSchema(state).questions[0];
    expect(sent).not.toHaveProperty("options");
    expect(sent).not.toHaveProperty("layout");
    expect(sent.labels.map((o) => o.code)).toEqual(["keep", "drop"]);
  });

  it("starts a new question with the fewest options its type allows", () => {
    for (const [questionType, key, count] of [
      ["single_choice", "options", 2],
      ["multi_choice", "options", 1],
      ["span_labels", "labels", 1],
    ]) {
      const state = run(emptySchema(), { type: "addQuestion", questionType });
      expect(state.questions[0][key]).toHaveLength(count);
      const turned = run(emptySchema(), { type: "addQuestion", questionType: "text" });
      const next = run(turned, { type: "setQuestionType", id: turned.questions[0].id, questionType });
      expect(next.questions[0][key]).toHaveLength(count);
    }
    expect(run(emptySchema(), { type: "addQuestion" }).questions[0].type).toBe("single_choice");
  });

  it("does not carry a number's limits into a rating, also by way of another type", () => {
    let state = emptySchema();
    let q;
    [state, q] = addQuestion(state, "Q", "number");
    state = set(state, q, { min: -5, max: 1000 });
    state = run(state, { type: "setQuestionType", id: q, questionType: "text" });
    state = run(state, { type: "setQuestionType", id: q, questionType: "number" });
    expect(toSchema(state).questions[0]).toMatchObject({ min: -5, max: 1000 });
    state = run(state, { type: "setQuestionType", id: q, questionType: "text" });
    state = run(state, { type: "setQuestionType", id: q, questionType: "rating" });
    expect(toSchema(state).questions[0]).not.toHaveProperty("min");
    expect(toSchema(state).questions[0]).not.toHaveProperty("max");
  });

  it("gives each of rating and number its own limits back", () => {
    let state = emptySchema();
    let q;
    [state, q] = addQuestion(state, "Q", "rating");
    state = set(state, q, { min: 0, max: 10, scale_labels: { 0: "none", 10: "all" } });
    const sent = () => toSchema(state).questions[0];
    const to = (questionType) => (state = run(state, { type: "setQuestionType", id: q, questionType }));
    to("number");
    expect(sent()).not.toHaveProperty("min");
    set(state, q, { min: -5 });
    state = set(state, q, { min: -5, max: 1000 });
    to("rating");
    expect(sent()).toMatchObject({ min: 0, max: 10, scale_labels: { 0: "none", 10: "all" } });
    to("number");
    expect(sent()).toMatchObject({ min: -5, max: 1000 });
  });

  it("leaves out scale labels the form cannot show", () => {
    let state = load(keepDrop);
    const quality = state.questions[2];
    state = set(state, quality.id, { max: 3 });
    expect(toSchema(state).questions[2].scale_labels).toEqual({ 1: "Very poor", 3: "Acceptable" });
    state = set(state, quality.id, { widget: "stars" });
    expect(toSchema(state).questions[2]).not.toHaveProperty("scale_labels");
    // an emptied number box means the server's default, not an empty scale
    for (const empty of [undefined, "", null]) {
      state = set(state, quality.id, { widget: "scale", min: empty, max: empty });
      expect(toSchema(state).questions[2].scale_labels).toEqual({ 1: "Very poor", 3: "Acceptable", 5: "Excellent" });
      expect(toSchema(state).questions[2]).not.toHaveProperty("max");
    }
  });

  it("makes one field the primary one, and never a metadata field", () => {
    let state = load(translation);
    const [, second] = state.fields;
    state = run(state, { type: "updateField", id: second.id, changes: { primary: true } });
    expect(toSchema(state).fields.map((f) => f.primary || false)).toEqual([false, true, false]);
    state = run(state, { type: "updateField", id: second.id, changes: { type: "metadata", span_granularity: "word" } });
    expect(toSchema(state).fields[1]).not.toHaveProperty("primary");
    expect(toSchema(state).fields[1]).not.toHaveProperty("span_granularity");
  });
});

describe("conditions", () => {
  it("can only point to earlier, unconditional choice questions and their options", () => {
    let state = emptySchema();
    let rating, first, second, third;
    [state, rating] = addQuestion(state, "Score", "rating");
    [state, first] = addQuestion(state, "First");
    [state, second] = addQuestion(state, "Second", "multi_choice");
    [state, third] = addQuestion(state, "Third", "text");
    const [yes] = state.questions[1].options;
    const condition = () => state.questions.find((q) => q.id === second).visible_when;
    const offered = (id) => conditionSources(state, id).map((q) => q.id);
    expect(offered(third)).toEqual([first, second]);
    expect(offered(first)).toEqual([]);
    for (const question of [rating, second, third, "nothing"]) {
      state = run(state, { type: "setCondition", questionId: second, condition: { question, any_of: [] } });
      expect(condition()).toBeUndefined();
    }
    state = run(state, {
      type: "setCondition",
      questionId: second,
      condition: { question: first, any_of: [yes.id, yes.id, "nothing"] },
    });
    expect(condition()).toEqual({ question: first, any_of: [yes.id] });
    expect(offered(third)).toEqual([first]);
    state = run(state, { type: "setCondition", questionId: second, condition: null });
    expect(condition()).toBeUndefined();
  });

  it("keeps a condition when a move puts the source later, so that the server can say so", () => {
    let state = load(keepDrop);
    state = run(state, { type: "moveQuestion", id: state.questions[1].id, by: -1 });
    expect(toSchema(state).questions[0].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
  });

  it("lets the codes of such a condition still be changed", () => {
    let state = load(keepDrop);
    const [decision, reasons] = state.questions;
    const [keep, drop] = decision.options;
    state = run(state, { type: "moveQuestion", id: reasons.id, by: -1 });
    state = run(state, {
      type: "setCondition",
      questionId: reasons.id,
      condition: { question: decision.id, any_of: [keep.id, drop.id] },
    });
    expect(toSchema(state).questions[0].visible_when).toEqual({ question: "decision", any_of: ["keep", "drop"] });
  });
});

// What the server stores (spec.py, canonical_dict) has nulls and defaults written out, and its own marks.
describe("loadPreset", () => {
  it.each([
    ["web_text_keep_drop", keepDrop],
    ["translation_correctness", translation],
    ["dialect_validation", dialect],
    ["toxicity", toxicity],
    ["entity_spans", spans],
  ])("loads %s and sends the same document back", (_id, preset) => {
    expect(toSchema(load(preset))).toEqual(preset);
  });

  it("replaces the form and gives every row a new id", () => {
    const first = load(keepDrop);
    const next = run(first, { type: "loadPreset", schema: spans });
    expect(toSchema(next)).toEqual(spans);
    const ids = (state) => [...state.fields, ...state.questions].map((row) => row.id);
    expect(ids(next).filter((id) => ids(first).includes(id))).toEqual([]);
  });

  it("drops nulls, the server's marks and every key that is not part of the format", () => {
    const stored = JSON.parse(JSON.stringify(keepDrop));
    stored.label_config = "<View/>";
    stored.fields[0].html = "<View/>";
    stored.questions[0].visible_when = null;
    stored.questions[0].retired = true;
    stored.questions[0].options[0].deprecated = true;
    stored.questions[0].options[0].hotkey = null;
    stored.questions[0].options[0].style = "<View/>";
    stored.questions[2].scale_labels.xml = "<View/>";
    const sent = JSON.stringify(toSchema(load(stored)));
    expect(sent).not.toMatch(/<View|label_config|html|style|retired|deprecated|null|"xml"/);
  });
});

describe("problemsByPath", () => {
  it("groups the server's messages by their path", () => {
    const map = problemsByPath([
      { path: "questions[1].options[0].code", code: "pattern", message: "one" },
      { path: "questions[1].options[0].code", code: "duplicate", message: "two" },
      { path: "", code: "too_large", message: "whole" },
    ]);
    expect(map.get("questions[1].options[0].code")).toEqual(["one", "two"]);
    expect(map.get("")).toEqual(["whole"]);
    expect(map.get("title")).toBeUndefined();
    expect(map.get("constructor")).toBeUndefined();
  });

  it("is empty for no problems", () => {
    expect(problemsByPath(undefined).size).toBe(0);
    expect(problemsByPath([]).size).toBe(0);
  });

  it("points at the row of the same index in what was sent", () => {
    const state = load(keepDrop);
    const sent = toSchema(run(state, { type: "addOption", questionId: state.questions[1].id }));
    expect(sent.questions[1].options).toHaveLength(keepDrop.questions[1].options.length + 1);
    expect(last(sent.questions[1].options)).toEqual({ code: "", label: "" });
  });
});

describe("names and codes of what was removed (card P2-3)", () => {
  // a removed question or option cannot be put back, so a new one must not be given its name or code
  const reserved = { questions: ["question_1", "question_2", "question_3", "quality_2"], codes: { decision: ["maybe", "not_sure"] } };
  const loaded = () => run(emptySchema(), { type: "loadPreset", schema: keepDrop, reserved });

  it("are not suggested for a new question", () => {
    let state = run(loaded(), { type: "removeQuestion", id: loaded().questions[3].id });
    state = run(state, { type: "removeQuestion", id: state.questions[1].id });
    state = run(state, { type: "addQuestion" });
    expect(last(state.questions).name).toBe("question_4");
    state = run(state, { type: "updateQuestion", id: last(state.questions).id, changes: { title: "Quality 2" } });
    expect(last(state.questions).name).toBe("quality_2_2");
  });

  it("are not suggested for a new option of that question", () => {
    let state = loaded();
    const [decision] = state.questions;
    state = run(state, { type: "addOption", questionId: decision.id });
    const id = last(state.questions[0].options).id;
    state = run(state, { type: "updateOption", questionId: decision.id, id, changes: { label: "Not sure!" } });
    expect(last(state.questions[0].options).code).toBe("not_sure_2");
    expect(toSchema(state).questions[0].options[2]).toEqual({ code: "not_sure_2", label: "Not sure!" });
  });

  it("do not limit a form without them", () => {
    const state = run(load(keepDrop), { type: "addQuestion" });
    expect(toSchema(state)).not.toHaveProperty("reservedNames");
    expect(last(state.questions).name).toBe("question_1");
  });
});

// card P8-2: the two keys of a suggestion (spec.py, _SUGGESTION_KEYS) name fields of the form
describe("suggestions", () => {
  const TYPES = {
    single_choice: { options: [{ code: "a", label: "A" }, { code: "b", label: "B" }] },
    multi_choice: { options: [{ code: "a", label: "A" }] },
    rating: {},
  };
  const form = (question) => ({
    format: 1,
    title: "F",
    fields: [
      { name: "text", title: "Text", type: "text" },
      { name: "guess", title: "Guess", type: "metadata", source: "predicted_label" },
      { name: "sure", title: "Sure", type: "metadata" },
    ],
    questions: [{ name: "q", title: "Q", suggestion_field: "guess", suggestion_score_field: "sure", ...question }],
  });
  const fieldIds = (state) => state.fields.map((f) => f.id);

  it.each(Object.keys(TYPES))("a %s question keeps them through load and send", (type) => {
    const schema = form({ type, ...TYPES[type] });
    expect(toSchema(load(schema)).questions[0]).toEqual(schema.questions[0]);
  });

  it("follow a field that is renamed", () => {
    let state = load(form({ type: "rating" }));
    state = run(state, { type: "updateField", id: fieldIds(state)[1], changes: { name: "predicted" } });
    expect(toSchema(state).questions[0]).toMatchObject({ suggestion_field: "predicted", suggestion_score_field: "sure" });
  });

  it("go with their field: a score without its suggestion goes too", () => {
    const state = load(form({ type: "rating" }));
    const [, guess, sure] = fieldIds(state);
    const noScore = toSchema(run(state, { type: "removeField", id: sure })).questions[0];
    expect(noScore.suggestion_field).toBe("guess");
    expect(noScore).not.toHaveProperty("suggestion_score_field");
    const neither = toSchema(run(state, { type: "removeField", id: guess })).questions[0];
    expect(neither).not.toHaveProperty("suggestion_field");
    expect(neither).not.toHaveProperty("suggestion_score_field");
  });

  it("are set and taken away by the owner; without a suggestion there is no score", () => {
    let state = load(form({ type: "rating" }));
    const { id } = state.questions[0];
    state = set(state, id, { suggestion_field: undefined });
    expect(toSchema(state).questions[0]).toEqual({ name: "q", title: "Q", type: "rating" });
    const [text] = fieldIds(state);
    state = set(state, id, { suggestion_field: text });
    expect(toSchema(state).questions[0]).toEqual({ name: "q", title: "Q", type: "rating", suggestion_field: "text" });
  });

  it("are not sent for a type that takes none, and are still there on the way back", () => {
    let state = load(form({ type: "rating" }));
    const { id } = state.questions[0];
    state = run(state, { type: "setQuestionType", id, questionType: "number" });
    expect(toSchema(state).questions[0]).not.toHaveProperty("suggestion_field");
    state = run(state, { type: "setQuestionType", id, questionType: "rating" });
    expect(toSchema(state).questions[0].suggestion_field).toBe("guess");
  });

  it("mark a question of an annotated project that was loaded with one", () => {
    const schema = form({ type: "rating" });
    const locked = run(emptySchema(), { type: "loadPreset", schema, locked: true });
    expect(locked.questions[0].keptSuggestion).toBe(true);
    expect(load(schema).questions[0]).not.toHaveProperty("keptSuggestion");
    expect(toSchema(locked).questions[0]).toEqual(schema.questions[0]);
  });
});
