import { screen, within } from "@testing-library/react";
import {
  PREVIEW_PATH,
  box,
  button,
  check,
  choice,
  choose,
  field,
  fieldset,
  form,
  icon,
  list,
  openWith,
  option,
  question,
  refused,
  replaceText,
  restore,
  textField,
  tick,
} from "../../../../test-utils/schemaBuilder";

// Card P2-1c: each server problem beside the control it belongs to, and in a summary that leads there.

jest.setTimeout(30000);
afterEach(restore);

const TWO = form([
  choice("first", ["yes", "no"]),
  choice("second", ["a", "b"], { visible_when: { question: "first", any_of: ["no"] } }),
]);
const open = (problems, schema = TWO) => openWith(schema, { routes: { [PREVIEW_PATH]: refused(...problems) } });
const summary = () => screen.getByRole("alert");
const entry = (text) => within(summary()).getByText(text, { selector: "button" });

test("a problem is beside its control and the summary leads there", async () => {
  const user = await open([["questions[1].options[0].code", "This code is used twice."]]);
  await check(user);
  const code = box(/^Code/, option(2, 1));
  expect(code).toHaveAttribute("aria-invalid", "true");
  expect(code).toHaveAccessibleDescription("This code is used twice.");
  expect(box(/^Code/, option(1, 1))).toHaveAttribute("aria-invalid", "false");
  await user.click(entry("Question 2 (Title of second), option 1, code: This code is used twice."));
  expect(code).toHaveFocus();
});

test("lists, checkboxes and groups carry their problems too", async () => {
  const user = await open(
    [
      ["questions[0].layout", "Pick a layout."],
      ["questions[0].required", "This must be true or false."],
      ["questions[1].visible_when.any_of[0]", "The source question has no current option with this code."],
      ["questions[1].options", "At least 2 items are needed."],
      ["questions[0].options[1].colour", "Unknown colour."],
      ["fields[0].primary", "The primary field must be a text field."],
      ["questions[0].options[0].hotkey", "This key is already used."],
    ],
    TWO
  );
  await check(user);
  expect(list(/^Shown as/, question(1))).toHaveAccessibleDescription("Pick a layout.");
  expect(tick("Required", question(1))).toHaveAccessibleDescription("This must be true or false.");
  expect(fieldset("The answer is one of", question(2))).toHaveAccessibleDescription(
    /The source question has no current option with this code\./
  );
  expect(button("Add option", question(2))).toHaveAccessibleDescription("At least 2 items are needed.");
  expect(list(/^Colour/, option(1, 2))).toHaveAccessibleDescription("Unknown colour.");
  expect(list(/^Key/, option(1, 1))).toHaveAccessibleDescription("This key is already used.");
  expect(tick("Main text", field(1))).toHaveAccessibleDescription("The primary field must be a text field.");

  await user.click(entry(/answers: The source question/));
  expect(tick("Label yes", question(2))).toHaveFocus();
  await user.click(entry(/At least 2 items/));
  expect(button("Add option", question(2))).toHaveFocus();
  await user.click(entry(/Unknown colour/));
  expect(list(/^Colour/, option(1, 2))).toHaveFocus();
});

test("problems with the form, the lists of rows and keys without a control", async () => {
  const user = await open(
    [
      ["title", "This is required."],
      ["fields", "At least one field must be a text or long text field."],
      ["questions", "At most 300 options are allowed in all questions."],
      ['questions[1]["x?y"]', "This key is not part of the schema format."],
      ["", "The form is too large."],
    ],
    TWO
  );
  await check(user);
  expect(box(/^Form title/)).toHaveAccessibleDescription("This is required.");
  expect(button("Add a field by hand")).toHaveAccessibleDescription(/At least one field/);
  expect(button("Add question")).toHaveAccessibleDescription(/At most 300 options/);
  // no control of its own: the row says it, and the link goes to the row
  expect(question(2)).toHaveAccessibleDescription("This key is not part of the schema format.");
  await user.click(entry(/not part of the schema/));
  expect(box(/^Question$/, question(2))).toHaveFocus();
  // nowhere to go for the whole form
  expect(within(summary()).getByText(/The form is too large/)).toBeInTheDocument();
  expect(within(summary()).queryByText(/The form is too large/, { selector: "button" })).toBeNull();
});

test("a problem follows its row when rows move, and leaves a control once it is changed", async () => {
  const user = await open([["questions[0].title", "Too plain."]]);
  await check(user);
  await user.click(icon("Move question 1 down"));
  expect(box(/^Question$/, question(2))).toHaveAccessibleDescription("Too plain.");
  expect(box(/^Question$/, question(1))).toHaveAttribute("aria-invalid", "false");
  await replaceText(user, box(/^Question$/, question(2)), "Better");
  expect(box(/^Question$/, question(2))).toHaveAttribute("aria-invalid", "false");
  // the summary keeps what the server said, with the note that the form changed
  expect(entry(/Too plain/)).toBeInTheDocument();
  expect(screen.getByText(/changed the form since this check/)).toBeInTheDocument();
  await user.click(entry(/Too plain/));
  expect(box(/^Question$/, question(2))).toHaveFocus();
});

test("a problem of a whole list stays when rows move and leaves when what it counts changes", async () => {
  const fields = [textField("text"), textField("more")];
  const user = await open([["fields", "The fields show too much."]], form([choice("first", ["yes", "no"])], fields));
  await check(user);
  await user.click(icon("Move field 1 down"));
  expect(button("Add a field by hand")).toHaveAccessibleDescription("The fields show too much.");
  await user.type(box("Show at most (characters)", field(1)), "9");
  expect(button("Add a field by hand")).not.toHaveAttribute("aria-describedby");
});

test("a condition's problem leaves when moving the source back makes the condition right", async () => {
  const user = await open([["questions[0].visible_when.question", "A question can only depend on an earlier question."]]);
  await user.click(icon("Move question 1 down"));
  await check(user);
  expect(list(/^Earlier question/, question(1))).toHaveAttribute("aria-describedby");
  await user.click(icon("Move question 1 down"));
  expect(list(/^Earlier question/, question(2))).not.toHaveAttribute("aria-describedby");
});

test("a link to an option the new type no longer shows leads to its question", async () => {
  const user = await open([["questions[0].options[0].label", "Too long."]]);
  await check(user);
  await choose(user, question(1), /^Answer type/, "Number");
  await user.click(entry(/Too long/));
  expect(box(/^Question$/, question(1))).toHaveFocus();
});

test("a link to the answers leads to one that can be pressed", async () => {
  const codes = Array.from({ length: 11 }, (_, i) => `c${i + 1}`);
  const schema = form([
    choice("first", codes),
    choice("second", ["a", "b"], { visible_when: { question: "first", any_of: codes.slice(1) } }),
  ]);
  const user = await open([["questions[1].visible_when.any_of", "Check the answers."]], schema);
  await check(user);
  await user.click(entry(/Check the answers/));
  expect(tick("Label c2", question(2))).toHaveFocus();
});

test("the next check replaces the messages", async () => {
  let calls = 0;
  const user = await openWith(form([choice("first", ["yes", "no"])], [textField("text")]), {
    routes: {
      [PREVIEW_PATH]: () => (++calls === 1 ? refused(["title", "Try another."]) : { body: { problems: [] } }),
    },
  });
  await check(user);
  expect(box(/^Form title/)).toHaveAttribute("aria-invalid", "true");
  await check(user);
  expect(box(/^Form title/)).toHaveAttribute("aria-invalid", "false");
});
