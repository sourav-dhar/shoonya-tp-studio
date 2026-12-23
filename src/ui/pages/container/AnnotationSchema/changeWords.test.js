import { describeChange, removalsOf } from "./changeWords";

// What the dry run's changes (backend annotation_schema/evolution.py) are called on the screen. The server names parts
// by names and codes only; the words come from the two versions of the form.

const form = (questions, fields = [{ name: "text", title: "Document" }]) => ({ title: "A form", fields, questions });
const before = form([
  { name: "why", title: "Why?", options: [{ code: "a", label: "First" }] },
  { name: "mark", title: "Mark names", labels: [{ code: "p", label: "Person" }] },
  { name: "gone", title: "Old one" },
]);
const after = form([
  { name: "why", title: "Why now?", options: [{ code: "b", label: "Second" }] },
  { name: "mark", title: "Mark names", labels: [{ code: "p", label: "People" }] },
  { name: "extra", title: "" },
]);
const counts = {
  usage: { why: { a: 1 }, mark: { p: 0 } },
  answers: { why: 3, gone: 1 },
  usage_complete: true,
  has_annotations: true,
};

const words = (kind, path, result = counts) => describeChange({ kind, path }, before, after, result);

test.each([
  ["title_changed", "title", "Form title changed", ""],
  ["instructions_changed", "instructions", "Instructions changed", ""],
  ["field_added", "fields.text", "New field “Document”", ""],
  ["field_changed", "fields.text.max_display_chars", "Field “Document”: show at most changed", ""],
  ["fields_reordered", "fields", "Fields moved", ""],
  ["question_added", "questions.extra", "New question “extra”", ""],
  ["question_retired", "questions.gone", "Question “Old one” will be removed (retired)", "1 annotation answers this question."],
  ["question_removed", "questions.gone", "Question “Old one” removed", "1 annotation answers this question."],
  ["question_changed", "questions.why.title", "Question “Why now?”: title changed", "3 annotations answer this question."],
  ["question_changed", "questions.why.visible_when", "Question “Why now?”: condition changed", "3 annotations answer this question."],
  ["questions_reordered", "questions", "Questions moved", ""],
  ["option_added", "questions.why.options.b", "New option “Second” in “Why now?”", ""],
  ["option_deprecated", "questions.why.options.a", "Option “First” of “Why now?” will be removed (deprecated)", "1 annotation uses this option."],
  ["option_changed", "questions.mark.labels.p.label", "Label “People” of “Mark names”: label changed", "No annotations use this label."],
  ["options_reordered", "questions.why.options", "Options of “Why now?” moved", ""],
  ["option_label_taken", "questions.why.options.b.label", "Option “Second” of “Why now?” takes the label of a removed one", ""],
])("%s at %s", (kind, path, title, usage) => {
  expect(words(kind, path)).toEqual({ title, usage });
});

test("without annotations there is nothing to count", () => {
  expect(words("option_removed", "questions.why.options.a", { ...counts, has_annotations: false }).usage).toBe("");
});

test("counts that are not complete are lower bounds, also of none", () => {
  const partly = { ...counts, usage_complete: false };
  expect(words("option_deprecated", "questions.why.options.a", partly).usage).toBe(
    "At least 1 annotation uses this option."
  );
  expect(words("option_changed", "questions.mark.labels.p.label", partly).usage).toBe("");
});

test("a change of a kind this screen does not know is still shown", () => {
  expect(words("something_new", "questions.why")).toEqual({ title: "something new: questions.why", usage: "" });
});

test("what cannot be undone once published", () => {
  const changes = [
    { kind: "question_retired", path: "questions.gone" },
    { kind: "option_deprecated", path: "questions.why.options.a" },
    { kind: "option_deprecated", path: "questions.mark.labels.p" },
    { kind: "option_added", path: "questions.why.options.b" },
    { kind: "question_removed", path: "questions.gone" },
  ];
  expect(removalsOf(changes)).toBe("1 question and 2 options or labels");
  expect(removalsOf([changes[1]])).toBe("1 option or label");
  expect(removalsOf([changes[3]])).toBe("");
});
