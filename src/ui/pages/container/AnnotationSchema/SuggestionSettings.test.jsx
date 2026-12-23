import { screen } from "@testing-library/react";
import {
  box,
  button,
  check,
  choice,
  choices,
  choose,
  form,
  icon,
  list,
  openWith,
  question,
  queryButton,
  refused,
  restore,
  textField,
  PREVIEW_PATH,
} from "../../../../test-utils/schemaBuilder";

// Card P8-2: the builder's part of suggested answers (card P8-1, backend annotation_schema/spec.py and evolution.py).

jest.setTimeout(30000);
afterEach(restore);

const FIELDS = [
  textField("text"),
  { name: "guess", title: "Guess", type: "metadata", source: "predicted_label" },
  { name: "sure", title: "Sure", type: "metadata", source: "confidence" },
];
const only = (q) => form([{ name: "q", title: "Q", ...q }], FIELDS);
const FROM = /^Suggested answer from/;
const SCORE = /^How sure, from/;
const fixedNote = () => screen.queryByText(/Once someone has annotated/);

test.each([
  ["one answer", choice("q", ["a", "b"]), /the code of one answer/, /list of answers cannot be added to or cut/],
  ["several answers", choice("q", ["a", "b"], { type: "multi_choice" }), /codes joined with ;/, /fewest and most/],
  ["rating", { type: "rating" }, /whole number of the scale/, /ends of the scale/],
])("%s: the owner chooses where the suggestion and its score are read", async (kind, q, column, fixed) => {
  const user = await openWith(only(q));
  expect(queryList(SCORE)).toBeNull();
  expect(fixedNote()).toBeNull();
  // any field, a detail line too
  expect(await choices(user, question(1), FROM)).toEqual(["No suggestion", "text", "Guess", "Sure"]);
  await choose(user, question(1), FROM, "Guess");
  expect(screen.getByText(column)).toBeInTheDocument();
  expect(fixedNote()).toHaveTextContent(fixed);
  await choose(user, question(1), SCORE, "Sure");
  expect((await check(user)).questions[0]).toMatchObject({ suggestion_field: "guess", suggestion_score_field: "sure" });
  await choose(user, question(1), FROM, "No suggestion");
  const sent = (await check(user)).questions[0];
  expect(sent).not.toHaveProperty("suggestion_field");
  expect(sent).not.toHaveProperty("suggestion_score_field");
});

const queryList = (label) => screen.queryByText(label, { selector: "label" });

test.each([["number"], ["text"]])("a %s question has no suggestion", async (type) => {
  await openWith(only({ type }));
  expect(queryList(FROM)).toBeNull();
});

test("a problem of the server is shown beside the list it is about", async () => {
  const routes = {
    [PREVIEW_PATH]: refused(["questions[0].suggestion_field", "There is no field with this name."]),
  };
  const user = await openWith(only({ type: "rating", suggestion_field: "guess" }), { routes });
  await user.click(button("Check the form"));
  await screen.findByText(/Question 1 \(Q\), suggestion: There is no field/);
  expect(list(FROM, question(1))).toHaveAccessibleDescription("There is no field with this name.");
});

test("removing a field that holds a suggestion asks first", async () => {
  const user = await openWith(only({ type: "rating", suggestion_field: "guess" }));
  await user.click(icon("Remove field 2"));
  expect(screen.getByRole("dialog")).toHaveTextContent(/suggestion or its score of question 1/);
  await user.click(button("Remove it"));
  expect(queryButton("Remove it")).toBeNull();
  expect(box("Question", question(1))).toHaveValue("Q");
});
