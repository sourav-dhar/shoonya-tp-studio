import { screen } from "@testing-library/react";
import {
  box,
  button,
  check,
  choice,
  choices,
  choose,
  fieldset,
  form,
  icon,
  list,
  openWith,
  question,
  queryButton,
  queryFieldset,
  restore,
  tick,
} from "../../../../test-utils/schemaBuilder";

// Card P2-1c: "Show only when ..." (spec B.2: only an earlier, unconditional choice question, and only its codes).

jest.setTimeout(30000);
afterEach(restore);

const FOUR = form([
  choice("first", ["yes", "no"]),
  { name: "words", title: "Title of words", type: "text" },
  choice("second", ["a", "b"], { type: "multi_choice" }),
  choice("last", ["x", "y"]),
]);

test("a condition can be added, and only names earlier choice questions", async () => {
  const user = await openWith(FOUR);
  await user.click(button("Add a condition", question(4)));
  const group = () => fieldset("Show only when", question(4));
  // the nearest question it may depend on is proposed, and takes the focus
  expect(list(/^Earlier question/, group())).toHaveTextContent("Question 3: Title of second");
  expect(list(/^Earlier question/, group())).toHaveFocus();
  expect(await choices(user, group(), /^Earlier question/)).toEqual([
    "Question 1: Title of first",
    "Question 3: Title of second",
  ]);
  // until an answer is chosen the condition says what is missing
  expect(fieldset("The answer is one of", question(4))).toHaveAccessibleDescription(/Choose at least one answer/);
  await user.click(tick("Label b", question(4)));
  await user.click(tick("Label a", question(4)));
  expect(question(4)).toHaveTextContent("Shown only when “Title of second” is “Label a” or “Label b”.");
  expect(question(4)).not.toHaveTextContent("Choose at least one answer");
  const sent = await check(user);
  expect(sent.questions[3].visible_when).toEqual({ question: "second", any_of: ["a", "b"] });
});

test("choosing another source clears the answers, and removing the condition gives the button back", async () => {
  const user = await openWith(FOUR);
  await user.click(button("Add a condition", question(4)));
  await user.click(tick("Label a", question(4)));
  await choose(user, question(4), /^Earlier question/, "Question 1: Title of first");
  expect(tick("Label yes", question(4))).not.toBeChecked();
  await user.click(tick("Label no", question(4)));
  let sent = await check(user);
  expect(sent.questions[3].visible_when).toEqual({ question: "first", any_of: ["no"] });
  await user.click(button("Remove condition", question(4)));
  expect(queryFieldset("Show only when", question(4))).toBeNull();
  expect(button("Add a condition", question(4))).toHaveFocus();
  sent = await check(user);
  expect(sent.questions[3]).not.toHaveProperty("visible_when");
});

test("the first question, and a question others depend on, offer no condition", async () => {
  const user = await openWith(
    form([
      choice("first", ["yes", "no"]),
      choice("second", ["a", "b"]),
      choice("last", ["x", "y"], { visible_when: { question: "second", any_of: ["a"] } }),
    ])
  );
  expect(queryButton("Add a condition", question(1))).toBeNull();
  // a condition here would break question 3, which depends on this one
  expect(queryButton("Add a condition", question(2))).toBeNull();
  expect(question(2)).toHaveTextContent("Always shown: question 3 depends on its answer.");
  // question 3 is conditional, so it cannot be a source for a later one
  await user.click(button("Add question"));
  await user.click(button("Add a condition", question(4)));
  expect(await choices(user, question(4), /^Earlier question/)).toEqual([
    "Question 1: Title of first",
    "Question 2: Title of second",
  ]);
});

test("a source that stopped being allowed stays in the list, marked, until it is changed", async () => {
  const user = await openWith(
    form([choice("first", ["yes", "no"]), choice("second", ["a", "b"], { visible_when: { question: "first", any_of: ["no"] } })])
  );
  await user.click(icon("Move question 1 down"));
  expect(question(1)).toHaveTextContent("This condition no longer works");
  expect(await choices(user, question(1), /^Earlier question/)).toEqual([
    "Question 2: Title of first (not allowed here)",
  ]);
});

test("removing a question others depend on says what happens to them, and asks", async () => {
  const user = await openWith(
    form([
      { name: "first", title: "", type: "single_choice", options: [{ code: "a", label: "x" }, { code: "b", label: "y" }] },
      choice("second", ["c", "d"], { visible_when: { question: "first", any_of: ["a"] } }),
    ])
  );
  await user.click(icon("Remove question 1"));
  expect(screen.getByRole("dialog")).toHaveTextContent("Question 2 is then always shown.");
  await user.click(button("Keep it", screen.getByRole("dialog")));
  expect(question(2)).toHaveTextContent("Shown only when");
});

test("no more than 10 answers can be chosen", async () => {
  const codes = Array.from({ length: 11 }, (_, i) => `c${i + 1}`);
  const user = await openWith(
    form([
      choice("first", codes),
      choice("second", ["a", "b"], { visible_when: { question: "first", any_of: codes.slice(0, 9) } }),
    ])
  );
  expect(tick("Label c11", question(2))).toBeEnabled();
  await user.click(tick("Label c10", question(2)));
  expect(tick("Label c11", question(2))).toBeDisabled();
  expect(tick("Label c1", question(2))).toBeEnabled();
  expect(fieldset("The answer is one of", question(2))).toHaveAccessibleDescription(/At most 10 answers/);
});

test("an answer without a label yet can still be named", async () => {
  const user = await openWith(form([choice("first", ["yes", "no"])]));
  await user.click(button("Add option", question(1)));
  await user.click(button("Add question"));
  expect(box(/^Question$/, question(2))).toHaveFocus();
  await user.click(button("Add a condition", question(2)));
  expect(tick("Option 3 (no label yet)", question(2))).not.toBeChecked();
});
