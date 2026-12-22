import { screen } from "@testing-library/react";
import {
  box,
  button,
  check,
  choice,
  choices,
  choose,
  field,
  fieldset,
  form,
  list,
  openWith,
  question,
  queryFieldset,
  queryTick,
  replaceText,
  restore,
  textField,
  tick,
} from "../../../../test-utils/schemaBuilder";

// Card P2-1c: the settings of each question type and of a field (spec B.2, backend annotation_schema/spec.py).

jest.setTimeout(30000);
afterEach(restore);

const only = (question, fields) => form([{ name: "q", title: "Q", ...question }], fields);

test("several answers: fewest and most", async () => {
  const user = await openWith(only(choice("q", ["a", "b"], { type: "multi_choice" })));
  await user.type(box("Fewest answers", question(1)), "1");
  await user.type(box("Most answers", question(1)), "2");
  expect((await check(user)).questions[0]).toMatchObject({ min_selected: 1, max_selected: 2 });
  await user.clear(box("Most answers", question(1)));
  expect((await check(user)).questions[0]).not.toHaveProperty("max_selected");
});

test("rating: the scale, stars only from 1, and words under the numbers", async () => {
  const user = await openWith(only({ type: "rating" }));
  await choose(user, question(1), /^From/, "0");
  expect(await choices(user, question(1), /^Shown as/)).toEqual(["Numbers", "Stars (the scale must start at 1)"]);
  await choose(user, question(1), /^To/, "3");
  const words = () => fieldset("Words under the numbers (optional)", question(1));
  expect(words().querySelectorAll("input")).toHaveLength(4); // eslint-disable-line testing-library/no-node-access
  await user.type(box("Words for 0", words()), "Bad");
  await user.type(box("Words for 3", words()), "ভালো");
  expect((await check(user)).questions[0]).toEqual({
    name: "q",
    title: "Q",
    type: "rating",
    min: 0,
    max: 3,
    scale_labels: { 0: "Bad", 3: "ভালো" },
  });
  await choose(user, question(1), /^From/, "1");
  await choose(user, question(1), /^Shown as/, "Stars");
  expect(queryFieldset("Words under the numbers (optional)", question(1))).toBeNull();
  // stars start at 1, so 0 is not offered
  expect(await choices(user, question(1), /^From/)).toEqual(["0 (not with stars)", "1"]);
  const sent = (await check(user)).questions[0];
  expect(sent).toMatchObject({ min: 1, max: 3, widget: "stars" });
  expect(sent).not.toHaveProperty("scale_labels");
});

test("number: limits, step and whole numbers; a number is typed key by key", async () => {
  const user = await openWith(only({ type: "number" }));
  await user.type(box("Smallest allowed", question(1)), "-1.05");
  await user.type(box("Largest allowed", question(1)), "10");
  await user.type(box("Step", question(1)), "0.05");
  await user.click(tick("Whole numbers only", question(1)));
  expect(box("Smallest allowed", question(1))).toHaveValue("-1.05");
  expect((await check(user)).questions[0]).toMatchObject({ min: -1.05, max: 10, step: 0.05, integer: true });
  // what is not a number is sent as typed: the server says what is wrong with it
  await replaceText(user, box("Step", question(1)), "a lot");
  expect((await check(user)).questions[0].step).toBe("a lot");
});

test("written text: lines, length, hint and the text it starts with", async () => {
  const fields = [textField("text", { title: "Sentence" }), textField("meta", { title: "Source", type: "metadata" })];
  const user = await openWith(only({ type: "text" }, fields));
  await user.type(box("Lines shown", question(1)), "4");
  await user.type(box("Most characters", question(1)), "500");
  await user.type(box("Hint inside the box (optional)", question(1)), "Write here");
  expect(await choices(user, question(1), /^Start with the text of/)).toEqual(["Nothing (an empty box)", "Sentence"]);
  // a comment without a pre-filled text is not published unless the owner says so
  expect(tick("Answers may be published with the dataset", question(1))).not.toBeChecked();
  await choose(user, question(1), /^Start with the text of/, "Sentence");
  expect(tick("Answers may be published with the dataset", question(1))).toBeChecked();
  expect((await check(user)).questions[0]).toEqual({
    name: "q",
    title: "Q",
    type: "text",
    rows: 4,
    max_chars: 500,
    placeholder: "Write here",
    prefill_field: "text",
  });
  await user.click(tick("Answers may be published with the dataset", question(1)));
  expect((await check(user)).questions[0].publishable).toBe(false);
});

test("marking words: which text, several labels on a span, and how many spans", async () => {
  const fields = [textField("text", { title: "Sentence" }), textField("other", { title: "Second sentence" })];
  const user = await openWith(only({ type: "span_labels", labels: [{ code: "n", label: "Name" }] }, fields));
  expect(await choices(user, question(1), /^Mark words in/)).toEqual([
    "The main text",
    "Sentence",
    "Second sentence",
  ]);
  await choose(user, question(1), /^Mark words in/, "Second sentence");
  await user.click(tick("A span can have several labels", question(1)));
  await user.type(box("Most spans", question(1)), "7");
  expect((await check(user)).questions[0]).toMatchObject({
    target: "other",
    multiple_labels_per_span: true,
    max_spans: 7,
  });
  await choose(user, question(1), /^Mark words in/, "The main text");
  expect((await check(user)).questions[0]).not.toHaveProperty("target");
});

test("a question that points at another text keeps that list, and the focus, when set back to the main text", async () => {
  const fields = [textField("text", { title: "Sentence" }), textField("other", { title: "Second sentence" })];
  const user = await openWith(only(choice("q", ["a", "b"], { target: "other" }), fields));
  await choose(user, question(1), /^About the text in/, "The main text");
  expect(list(/^About the text in/, question(1))).toHaveFocus();
  expect((await check(user)).questions[0]).not.toHaveProperty("target");
});

test("a number too large to hold is sent as typed, not as no limit; a minus sign can be typed", async () => {
  const user = await openWith(only({ type: "number" }));
  const largest = box("Largest allowed", question(1));
  expect(largest).toHaveAttribute("inputmode", "text");
  const huge = "9".repeat(400);
  await replaceText(user, largest, huge);
  expect((await check(user)).questions[0].max).toBe(huge);
});

test("only the settings of the question's type are shown", async () => {
  const user = await openWith(only(choice("q", ["a", "b"])));
  expect(screen.queryByText("Fewest answers", { selector: "label" })).toBeNull();
  expect(screen.queryByText("Lines shown", { selector: "label" })).toBeNull();
  expect(queryTick("Whole numbers only", question(1))).toBeNull();
  await choose(user, question(1), /^Answer type/, "Number");
  expect(box("Step", question(1))).toHaveValue("");
});

test("field settings: help text, length shown and how words are marked", async () => {
  const fields = [textField("text"), textField("url", { type: "metadata" })];
  const user = await openWith(only(choice("q", ["a", "b"]), fields));
  await user.type(box("Help text (optional)", field(1)), "Read it all");
  await user.type(box("Show at most (characters)", field(1)), "900");
  await choose(user, field(1), /^Marking selects/, "Whole words");
  expect((await check(user)).fields[0]).toEqual({
    name: "text",
    title: "text",
    type: "text",
    description: "Read it all",
    max_display_chars: 900,
    span_granularity: "word",
  });
  // a detail line cannot be marked
  expect(screen.getAllByText("Marking selects", { selector: "label" })).toHaveLength(1);
  expect(list(/^Marking selects/, field(1))).toHaveTextContent("Whole words");
  expect(button("Add a field by hand")).toBeInTheDocument();
});
