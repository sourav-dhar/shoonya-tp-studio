import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SchemaBuilder from "./SchemaBuilder";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import keepDrop from "./__fixtures__/presets/web_text_keep_drop.json";
import spans from "./__fixtures__/presets/entity_spans.json";

// Card P2-1b: the form builder screen. The server (backend projects/schema_views.py) is the authority on problems.

const PRESETS_PATH = "GET /projects/schema/presets/";
const COLUMNS_PATH = "GET /data/instances/7/columns/";
const PREVIEW_PATH = "POST /projects/schema/preview/";

// GET /projects/schema/presets/ answers [{id, title, description, schema}]
const presetRow = (id, schema) => ({ id, title: schema.title, description: schema.instructions, schema });
const PRESETS = [presetRow("entity_spans", spans), presetRow("web_text_keep_drop", keepDrop)];
const COLUMNS = [
  { key: "language_score", kinds: ["num"], samples: ["0.97"], present_in: 20 },
  { key: "text", kinds: ["str"], samples: ["<View>a sample</View>"], present_in: 20 },
];
const VALID = { label_config: "<View></View>", task_data: {}, problems: [] };

// The form is large and jsdom is slow at queries by role over all of it (hundreds of ms each, seconds under
// coverage in CI). Rows, boxes and buttons are therefore found by their text and label; "rows and controls are
// named for assistive technology" below checks the roles and names once, on a small form.
jest.setTimeout(30000);

let http;
afterEach(() => http.restore());

function open({ routes = {}, route = "/annotation-schema/new?dataset=7" } = {}) {
  localStorage.setItem("shoonya_access_token", "tok");
  http = mockHttp({
    [PRESETS_PATH]: { body: PRESETS },
    [COLUMNS_PATH]: { body: COLUMNS },
    [PREVIEW_PATH]: { body: VALID },
    ...routes,
  });
  return { user: userEvent.setup(), ...renderWithProviders(<SchemaBuilder />, { route, role: 5 }) };
}

/* eslint-disable testing-library/no-node-access -- finding by text, then stepping to the control, is what keeps
   these tests fast (see the top of this block) */
const row = (name, level, scope = document.body) =>
  within(scope).getByText(name, { selector: level }).closest('[role="group"]');
const question = (n) => row(`Question ${n}`, "h3");
const field = (n) => row(`Field ${n}`, "h3");
const option = (q, n, noun = "Option") => row(`${noun} ${n}`, "h4", question(q));
const questionCount = () => screen.queryAllByText(/^Question \d+$/, { selector: "h3" }).length;
const fieldCount = () => screen.queryAllByText(/^Field \d+$/, { selector: "h3" }).length;
/** A text box by its label. */
const box = (name, scope = document.body) => within(scope).getByText(name, { selector: "label" }).control;
/** A list (MUI select) by its label. */
const list = (name, scope = document.body) =>
  within(scope).getByText(name, { selector: "label" }).parentElement.querySelector('[role="button"]');
const button = (name, scope = document.body) => within(scope).getByText(name, { selector: "button" });
const queryButton = (name, scope = document.body) => within(scope).queryByText(name, { selector: "button" });
/** A button that shows an icon only. */
const icon = (name) => document.querySelector(`button[aria-label="${name}"]`);
const codeBox = (scope) => box(/^Code/, scope);
const labelBox = (scope) => box(/^Label/, scope);
/* eslint-enable testing-library/no-node-access */

async function choose(user, scope, label, optionName) {
  await user.click(list(label, scope));
  await user.click(screen.getByRole("option", { name: optionName }));
}

/** Puts `text` in place of what a box holds, as one input event: a key at a time re-renders the form each time. */
async function replaceText(user, element, text) {
  await user.clear(element);
  await user.paste(text);
}

async function loadPreset(user, title = keepDrop.title) {
  await screen.findByText("Use this form", { selector: "button" });
  await choose(user, document.body, /^Ready-made form/, title);
  await user.click(button("Use this form"));
}

/** Runs the server check and gives back the body that was sent. */
async function check(user) {
  const before = http.calls.filter((c) => c.method === "POST").length;
  // wait until a dialog that is still fading out is gone
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 10000 });
  await user.click(button("Check the form"));
  await waitFor(() => expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(before + 1));
  await screen.findByText("Check the form", { selector: "button" }, { timeout: 10000 });
  return http.calls.filter((c) => c.method === "POST").pop().body;
}

describe("presets", () => {
  test("loading a preset fills the form", async () => {
    const { user } = open();
    await loadPreset(user);
    expect(box(/^Form title/)).toHaveValue(keepDrop.title);
    expect(fieldCount()).toBe(3);
    expect(questionCount()).toBe(4);
    expect(box(/^Question$/, question(1))).toHaveValue("Keep this document?");
    expect(labelBox(option(1, 1))).toHaveValue("Keep");
    expect(codeBox(option(1, 1))).toHaveValue("keep");
  });

  test("a loaded preset can be edited, and the check sends only the schema", async () => {
    const { user } = open();
    await loadPreset(user);
    await replaceText(user, box(/^Form title/), "My <View> form");
    await replaceText(user, labelBox(option(1, 2)), "Throw away");
    await user.click(icon("Remove question 4"));
    await user.click(button("Remove it"));
    const body = await check(user);
    expect(Object.keys(body)).toEqual(["schema"]);
    expect(Object.keys(body.schema).sort()).toEqual(["fields", "format", "instructions", "questions", "title"]);
    expect(body.schema.title).toBe("My <View> form"); // sent as text: the server judges it
    expect(body.schema.questions.map((q) => q.name)).toEqual(["decision", "drop_reasons", "quality"]);
    // a code that came with the preset is an identity: it does not follow the label
    expect(body.schema.questions[0].options[1]).toMatchObject({ code: "drop", label: "Throw away" });
    expect(await screen.findByText("The server found no problems.")).toBeInTheDocument();
  });

  /** Loads a preset, changes it and asks for another one: gives back the question. */
  async function replaceAChangedForm(user) {
    await loadPreset(user);
    await user.click(box(/^Form title/));
    await user.paste(" mine");
    await loadPreset(user, spans.title);
    return screen.getByRole("dialog");
  }

  test("replacing a form that was changed asks first, and the form can be kept", async () => {
    const { user } = open();
    const dialog = await replaceAChangedForm(user);
    await user.click(button("Keep my form", dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(questionCount()).toBe(4);
    expect(box(/^Form title/)).toHaveValue(`${keepDrop.title} mine`);
  });

  test("a changed form is replaced when the owner says so", async () => {
    const { user } = open();
    const dialog = await replaceAChangedForm(user);
    await user.click(button("Replace it", dialog));
    await waitFor(() => expect(questionCount()).toBe(1));
  });

  test("an unchanged preset is replaced without asking", async () => {
    const { user } = open();
    await loadPreset(user);
    await loadPreset(user, spans.title);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(questionCount()).toBe(1);
  });

  test("a failed preset list can be asked for again", async () => {
    let calls = 0;
    const { user } = open({
      routes: { [PRESETS_PATH]: () => (++calls === 1 ? { status: 500, body: {} } : { body: PRESETS }) },
    });
    await user.click(await screen.findByText("Try again", { selector: "button" }));
    expect(await screen.findByText("Use this form", { selector: "button" })).toBeInTheDocument();
  });
});

describe("codes", () => {
  async function newOption(user) {
    await user.click(button("Add question"));
    return option(1, 1);
  }

  test("a Latin label suggests its code", async () => {
    const { user } = open();
    const row = await newOption(user);
    await user.type(labelBox(row), "Spam or ads");
    expect(codeBox(row)).toHaveValue("spam_or_ads");
    expect(within(row).queryByText(/Type a code/)).toBeNull();
  });

  test("a Bengali label needs a typed code", async () => {
    const { user } = open();
    const row = await newOption(user);
    await user.type(labelBox(row), "রাখুন");
    expect(codeBox(row)).toHaveValue("");
    expect(codeBox(row)).toHaveAccessibleDescription(/Type a code yourself/);
    expect(codeBox(row)).toHaveAttribute("aria-invalid", "true");
    await user.type(codeBox(row), "keep");
    expect(codeBox(row)).toHaveAttribute("aria-invalid", "false");
    expect(within(row).queryByText(/Type a code/)).toBeNull();
    const body = await check(user);
    expect(body.schema.questions[0].options[0]).toEqual({ code: "keep", label: "রাখুন" });
  });
});

describe("long option lists", () => {
  /** Loads a preset of one question that already has 12 options (building them by clicks takes seconds). */
  async function openTwelve(type) {
    const options = Array.from({ length: 12 }, (_, i) => ({ code: `c${i + 1}`, label: `Choice ${i + 1}` }));
    const questions = [{ name: "pick", title: "Pick", type, options }];
    const schema = { ...keepDrop, title: "Twelve options", questions };
    const { user } = open({ routes: { [PRESETS_PATH]: { body: [presetRow("twelve", schema)] } } });
    await loadPreset(user, schema.title);
    return user;
  }
  const optionCount = () => within(question(1)).queryAllByText(/^Option \d+$/, { selector: "h4" }).length;

  test("a dropdown is suggested above 12 options, not at 12", async () => {
    const user = await openTwelve("single_choice");
    expect(optionCount()).toBe(12);
    expect(queryButton("Use a dropdown", question(1))).toBeNull();
    await user.click(button("Add option", question(1)));
    expect(optionCount()).toBe(13);
    expect(within(question(1)).getByText(/13 options/)).toBeInTheDocument();
    await user.click(button("Use a dropdown", question(1)));
    expect(queryButton("Use a dropdown", question(1))).toBeNull();
    expect(list(/^Shown as/, question(1))).toHaveTextContent("Dropdown");
    const body = await check(user);
    expect(body.schema.questions[0].layout).toBe("dropdown");
  });

  test("questions with several answers have no layout, so no suggestion", async () => {
    const user = await openTwelve("multi_choice");
    await user.click(button("Add option", question(1)));
    expect(optionCount()).toBe(13);
    expect(queryButton("Use a dropdown", question(1))).toBeNull();
  });
});

describe("the server check", () => {
  const PROBLEMS = {
    message: "The questions are not valid.",
    problems: [
      { path: "questions[0].options[1].code", code: "duplicate", message: "This code is used twice." },
      { path: "fields", code: "no_text_field", message: "Add a text field." },
    ],
    more: 3,
  };

  test("problems are listed with the place they are in", async () => {
    const { user } = open({ routes: { [PREVIEW_PATH]: { status: 400, body: PROBLEMS } } });
    await loadPreset(user);
    await check(user);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The questions are not valid.");
    expect(alert).toHaveTextContent("Question 1 (Keep this document?), option 2, code: This code is used twice.");
    expect(alert).toHaveTextContent("Fields: Add a text field.");
    expect(alert).toHaveTextContent("3 more");
    expect(screen.queryByText(/changed the form since/)).toBeNull();
    await user.type(box(/^Form title/), "!");
    expect(screen.getByText(/changed the form since this check/)).toBeInTheDocument();
  });

  /** Holds every check back until the test answers it (mockHttp answers at once). Call after `open`. */
  const holdChecks = () => {
    const releases = [];
    const answer = global.fetch;
    global.fetch = (url, init) => {
      if (init.method !== "POST") return answer(url, init);
      return new Promise((resolve) =>
        releases.push(({ status = 200, body }) =>
          resolve({ status, ok: status < 400, json: () => Promise.resolve(body) })
        )
      );
    };
    return releases;
  };

  test("while a check runs the button keeps the focus and sends nothing more", async () => {
    const { user } = open();
    const releases = holdChecks();
    await loadPreset(user);
    button("Check the form").focus();
    await user.keyboard("{Enter}");
    const busy = screen.getByText(/Checking/, { selector: "button" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(releases).toHaveLength(1);
    releases[0]({ body: VALID });
    expect(await screen.findByText("The server found no problems.")).toBeInTheDocument();
  });

  test("the answer to a check of a form that was replaced is dropped", async () => {
    const { user } = open();
    const releases = holdChecks();
    await loadPreset(user);
    await user.click(button("Check the form"));
    await loadPreset(user, spans.title);
    await user.click(button("Check the form"));
    expect(releases).toHaveLength(2);
    releases[1]({ body: VALID });
    expect(await screen.findByText("The server found no problems.")).toBeInTheDocument();
    releases[0]({ status: 400, body: PROBLEMS });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/This code is used twice/)).toBeNull();
    expect(screen.getByText("The server found no problems.")).toBeInTheDocument();
  });

  test("a failed request says so and nothing claims the form is valid", async () => {
    const { user } = open({ routes: { [PREVIEW_PATH]: { status: 500, body: {} } } });
    await loadPreset(user);
    await check(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("The questions could not be checked.");
    expect(screen.queryByText("The server found no problems.")).toBeNull();
  });
});

describe("conditions that stopped working", () => {
  test("a condition is described and can be removed", async () => {
    const { user } = open();
    await loadPreset(user);
    expect(question(2)).toHaveTextContent("Shown only when “Keep this document?” is “Drop”.");
    await user.click(button("Remove condition", question(2)));
    expect(question(2)).not.toHaveTextContent("Shown only when");
    const body = await check(user);
    expect(body.schema.questions[1]).not.toHaveProperty("visible_when");
  });

  test("a condition that became invalid stays, says why and can be cleared", async () => {
    const { user } = open();
    await loadPreset(user);
    await user.click(icon("Move question 1 down"));
    const moved = question(1); // the drop reasons, now above the question it depends on
    expect(moved).toHaveTextContent("This condition no longer works");
    let body = await check(user);
    expect(body.schema.questions[0].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
    await user.click(button("Remove condition", moved));
    expect(question(1)).not.toHaveTextContent("This condition no longer works");
    body = await check(user);
    expect(body.schema.questions[0]).not.toHaveProperty("visible_when");
  });

  test("removing the last option a condition names is shown as broken", async () => {
    const { user } = open();
    await loadPreset(user);
    await user.click(icon("Remove option 2"));
    expect(question(2)).toHaveTextContent("Choose at least one answer");
  });
});

describe("rows", () => {
  test("focus moves to the new row after Add, and stays with a moved row", async () => {
    const { user } = open();
    await user.click(button("Add question"));
    expect(box(/^Question$/, question(1))).toHaveFocus();
    await user.keyboard("First");
    await user.click(button("Add option", question(1)));
    expect(labelBox(option(1, 3))).toHaveFocus();
    await user.click(button("Add question"));
    await user.click(icon("Move question 2 up"));
    expect(box(/^Question$/, question(2))).toHaveValue("First");
    // at the top: "up" is disabled, so the focus goes to "down" of the same row
    expect(icon("Move question 1 down")).toHaveFocus();
  });

  test("a span question has labels", async () => {
    const { user } = open();
    await user.click(button("Add question"));
    await choose(user, question(1), /^Answer type/, "Marking words");
    expect(button("Add label", question(1))).toBeInTheDocument();
    expect(option(1, 1, "Label")).toBeInTheDocument();
  });

  test("rows and controls are named for assistive technology", async () => {
    const { user } = open({ route: "/annotation-schema/new" });
    await user.click(screen.getByRole("button", { name: "Add a field by hand" }));
    await user.click(screen.getByRole("button", { name: "Add question" }));
    const added = screen.getByRole("group", { name: "Question 1" });
    expect(screen.getByRole("group", { name: "Field 1" })).toBeInTheDocument();
    expect(within(added).getByRole("group", { name: "Option 1" })).toBeInTheDocument();
    expect(within(added).getByRole("textbox", { name: /^Question/ })).toBeInTheDocument();
    expect(within(added).getByRole("button", { name: /^Answer type/ })).toBeInTheDocument();
    expect(within(added).getByRole("button", { name: "Add option" })).toBeInTheDocument();
    expect(within(added).getByRole("button", { name: "Remove question 1" })).toBeInTheDocument();
  });
});

describe("question types that share limits", () => {
  test("a rating turned into a number does not keep the scale as hidden limits", async () => {
    const { user } = open();
    await loadPreset(user);
    await choose(user, question(3), /^Answer type/, "Number");
    const body = await check(user);
    expect(body.schema.questions[2]).toEqual({ name: "quality", title: "Content quality", type: "number" });
  });
});

describe("fields", () => {
  test("removing a field that questions point at asks first", async () => {
    const pointing = {
      ...keepDrop,
      questions: keepDrop.questions.map((q) => (q.type === "text" ? { ...q, prefill_field: "text" } : q)),
    };
    const { user } = open({ routes: { [PRESETS_PATH]: { body: [presetRow("p", pointing)] } } });
    await loadPreset(user);
    await user.click(icon("Remove field 1"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("question 4");
    await user.click(button("Keep it", dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fieldCount()).toBe(3);
    await user.click(icon("Remove field 1"));
    await user.click(button("Remove it", screen.getByRole("dialog")));
    await waitFor(() => expect(fieldCount()).toBe(2));
  });

  test("a field no question points at is removed at once", async () => {
    const { user } = open();
    await loadPreset(user);
    await user.click(icon("Remove field 2"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fieldCount()).toBe(2);
  });

  test("a dataset column becomes a field", async () => {
    const { user } = open();
    await screen.findByText(/^Add a dataset column/, { selector: "label" });
    await choose(user, document.body, /^Add a dataset column/, /^text/);
    await choose(user, document.body, /^Add a dataset column/, /^language_score/);
    expect(list(/^Dataset column/, field(1))).toHaveTextContent("text");
    expect(list(/^Shown as/, field(1))).toHaveTextContent("Short text");
    expect(list(/^Shown as/, field(2))).toHaveTextContent("Detail line");
    const body = await check(user);
    expect(body.schema.fields).toEqual([
      { name: "text", title: "text", type: "text", source: "text" },
      { name: "language_score", title: "language_score", type: "metadata", source: "language_score" },
    ]);
  });

  test("when the columns cannot be read, the column name is typed", async () => {
    const { user } = open({ routes: { [COLUMNS_PATH]: { status: 403, body: {} } } });
    expect(await screen.findByText(/columns of dataset 7 could not be read/)).toBeInTheDocument();
    await user.click(button("Add a field by hand"));
    await user.type(box(/^Dataset column/, field(1)), "text");
    const body = await check(user);
    expect(body.schema.fields[0].source).toBe("text");
  });

  test("without a dataset in the address nothing is asked for and the screen says so", async () => {
    open({ route: "/annotation-schema/new" });
    expect(await screen.findByText("Use this form", { selector: "button" })).toBeInTheDocument();
    expect(screen.getByText(/No dataset is chosen/)).toBeInTheDocument();
    expect(http.calls.map((c) => c.key)).not.toContain(COLUMNS_PATH);
  });
});

test("no element accepts XML", async () => {
  const { user } = open();
  await loadPreset(user);
  // every text box is named by a label: none of them is one for XML or a config
  // eslint-disable-next-line testing-library/no-node-access -- a role query over the whole form takes seconds
  const names = [...document.querySelectorAll("label, textarea, input")].map(
    (el) => `${el.textContent} ${el.getAttribute("aria-label") || ""}`
  );
  expect(names.length).toBeGreaterThan(20);
  expect(names.filter((name) => /\bxml\b|\bconfig/i.test(name))).toEqual([]);
});
