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

// queries by role over a whole form of MUI controls are slow in jsdom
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

const question = (n) => screen.getByRole("group", { name: `Question ${n}` });
const field = (n) => screen.getByRole("group", { name: `Field ${n}` });
const option = (q, n, noun = "Option") => within(question(q)).getByRole("group", { name: `${noun} ${n}` });
const questionCount = () => screen.queryAllByRole("group", { name: /^Question \d+$/ }).length;
const codeBox = (scope) => within(scope).getByRole("textbox", { name: /^Code/ });
const labelBox = (scope) => within(scope).getByRole("textbox", { name: /^Label/ });

async function choose(user, scope, label, optionName) {
  await user.click(within(scope).getByRole("button", { name: label }));
  await user.click(screen.getByRole("option", { name: optionName }));
}

async function usePreset(user, title = keepDrop.title) {
  await screen.findByRole("button", { name: "Use this form" });
  await choose(user, document.body, /^Ready-made form/, title);
  await user.click(screen.getByRole("button", { name: "Use this form" }));
}

/** Runs the server check and gives back the body that was sent. */
async function check(user) {
  const before = http.calls.filter((c) => c.method === "POST").length;
  // a dialog that is still fading out hides the page from queries by role
  await user.click(await screen.findByRole("button", { name: "Check the form" }, { timeout: 10000 }));
  await waitFor(() => expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(before + 1));
  await screen.findByRole("button", { name: "Check the form" }, { timeout: 10000 });
  return http.calls.filter((c) => c.method === "POST").pop().body;
}

describe("presets", () => {
  test("loading a preset fills the form", async () => {
    const { user } = open();
    await usePreset(user);
    expect(screen.getByRole("textbox", { name: /^Form title/ })).toHaveValue(keepDrop.title);
    expect(screen.getAllByRole("group", { name: /^Field \d+$/ })).toHaveLength(3);
    expect(questionCount()).toBe(4);
    expect(within(question(1)).getByRole("textbox", { name: /^Question/ })).toHaveValue("Keep this document?");
    expect(labelBox(option(1, 1))).toHaveValue("Keep");
    expect(codeBox(option(1, 1))).toHaveValue("keep");
  });

  test("a loaded preset can be edited, and the check sends only the schema", async () => {
    const { user } = open();
    await usePreset(user);
    const title = screen.getByRole("textbox", { name: /^Form title/ });
    await user.clear(title);
    await user.type(title, "My <View> form");
    await user.clear(labelBox(option(1, 2)));
    await user.type(labelBox(option(1, 2)), "Throw away");
    await user.click(within(question(4)).getByRole("button", { name: "Remove question 4" }));
    await user.click(screen.getByRole("button", { name: "Remove it" }));
    const body = await check(user);
    expect(Object.keys(body)).toEqual(["schema"]);
    expect(Object.keys(body.schema).sort()).toEqual(["fields", "format", "instructions", "questions", "title"]);
    expect(body.schema.title).toBe("My <View> form"); // sent as text: the server judges it
    expect(body.schema.questions.map((q) => q.name)).toEqual(["decision", "drop_reasons", "quality"]);
    // a code that came with the preset is an identity: it does not follow the label
    expect(body.schema.questions[0].options[1]).toMatchObject({ code: "drop", label: "Throw away" });
    expect(await screen.findByText("The server found no problems.")).toBeInTheDocument();
  });

  test("replacing a form that was changed asks first", async () => {
    const { user } = open();
    await usePreset(user);
    await user.type(screen.getByRole("textbox", { name: /^Form title/ }), " mine");
    await usePreset(user, spans.title);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Keep my form" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(questionCount()).toBe(4);
    await usePreset(user, spans.title);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Replace it" }));
    await waitFor(() => expect(questionCount()).toBe(1));
  });

  test("an unchanged preset is replaced without asking", async () => {
    const { user } = open();
    await usePreset(user);
    await usePreset(user, spans.title);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(questionCount()).toBe(1);
  });

  test("a failed preset list can be asked for again", async () => {
    let calls = 0;
    const { user } = open({
      routes: { [PRESETS_PATH]: () => (++calls === 1 ? { status: 500, body: {} } : { body: PRESETS }) },
    });
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Use this form" })).toBeInTheDocument();
  });
});

describe("codes", () => {
  async function newOption(user) {
    await user.click(screen.getByRole("button", { name: "Add question" }));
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
  test("a dropdown is suggested above 12 options, not at 12", async () => {
    const { user } = open();
    await usePreset(user);
    const add = () => user.click(within(question(1)).getByRole("button", { name: "Add option" }));
    for (let n = 2; n < 12; n += 1) await add(); // 12 in all
    expect(within(question(1)).queryByRole("button", { name: "Use a dropdown" })).toBeNull();
    await add();
    expect(within(question(1)).getByText(/13 options/)).toBeInTheDocument();
    await user.click(within(question(1)).getByRole("button", { name: "Use a dropdown" }));
    expect(within(question(1)).queryByRole("button", { name: "Use a dropdown" })).toBeNull();
    expect(within(question(1)).getByRole("button", { name: /^Shown as/ })).toHaveTextContent("Dropdown");
    const body = await check(user);
    expect(body.schema.questions[0].layout).toBe("dropdown");
  });

  test("questions with several answers have no layout, so no suggestion", async () => {
    const { user } = open();
    await usePreset(user);
    for (let n = 10; n < 13; n += 1) {
      await user.click(within(question(2)).getByRole("button", { name: "Add option" }));
    }
    expect(within(question(2)).queryByRole("button", { name: "Use a dropdown" })).toBeNull();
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
    await usePreset(user);
    await check(user);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The questions are not valid.");
    expect(alert).toHaveTextContent("Question 1 (Keep this document?), option 2, code: This code is used twice.");
    expect(alert).toHaveTextContent("Fields: Add a text field.");
    expect(alert).toHaveTextContent("3 more");
    expect(screen.queryByText(/changed the form since/)).toBeNull();
    await user.type(screen.getByRole("textbox", { name: /^Form title/ }), "!");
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
    await usePreset(user);
    screen.getByRole("button", { name: "Check the form" }).focus();
    await user.keyboard("{Enter}");
    const busy = screen.getByRole("button", { name: /Checking/ });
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
    await usePreset(user);
    await user.click(screen.getByRole("button", { name: "Check the form" }));
    await usePreset(user, spans.title);
    await user.click(screen.getByRole("button", { name: "Check the form" }));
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
    await usePreset(user);
    await check(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("The questions could not be checked.");
    expect(screen.queryByText("The server found no problems.")).toBeNull();
  });
});

describe("conditions (read only until P2-1c)", () => {
  test("a condition is described and can be removed", async () => {
    const { user } = open();
    await usePreset(user);
    expect(question(2)).toHaveTextContent("Shown only when “Keep this document?” is “Drop”.");
    await user.click(within(question(2)).getByRole("button", { name: "Remove condition" }));
    expect(question(2)).not.toHaveTextContent("Shown only when");
    const body = await check(user);
    expect(body.schema.questions[1]).not.toHaveProperty("visible_when");
  });

  test("a condition that became invalid stays, says why and can be cleared", async () => {
    const { user } = open();
    await usePreset(user);
    await user.click(screen.getByRole("button", { name: "Move question 1 down" }));
    const moved = question(1); // the drop reasons, now above the question it depends on
    expect(moved).toHaveTextContent("This condition no longer works");
    let body = await check(user);
    expect(body.schema.questions[0].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
    await user.click(within(moved).getByRole("button", { name: "Remove condition" }));
    expect(question(1)).not.toHaveTextContent("This condition no longer works");
    body = await check(user);
    expect(body.schema.questions[0]).not.toHaveProperty("visible_when");
  });

  test("removing the last option a condition names is shown as broken", async () => {
    const { user } = open();
    await usePreset(user);
    await user.click(within(option(1, 2)).getByRole("button", { name: "Remove option 2" }));
    expect(question(2)).toHaveTextContent("This condition no longer works");
  });
});

describe("rows", () => {
  test("focus moves to the new row after Add, and stays with a moved row", async () => {
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(within(question(1)).getByRole("textbox", { name: /^Question/ })).toHaveFocus();
    await user.keyboard("First");
    await user.click(within(question(1)).getByRole("button", { name: "Add option" }));
    expect(labelBox(option(1, 3))).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    await user.click(screen.getByRole("button", { name: "Move question 2 up" }));
    expect(within(question(2)).getByRole("textbox", { name: /^Question/ })).toHaveValue("First");
    // at the top: "up" is disabled, so the focus goes to "down" of the same row
    expect(screen.getByRole("button", { name: "Move question 1 down" })).toHaveFocus();
  });

  test("a span question has labels", async () => {
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    await choose(user, question(1), /^Answer type/, "Marking words");
    expect(within(question(1)).getByRole("button", { name: "Add label" })).toBeInTheDocument();
    expect(option(1, 1, "Label")).toBeInTheDocument();
  });
});

describe("question types that share limits", () => {
  test("a rating turned into a number does not keep the scale as hidden limits", async () => {
    const { user } = open();
    await usePreset(user);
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
    await usePreset(user);
    await user.click(screen.getByRole("button", { name: "Remove field 1" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("question 4");
    await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByRole("group", { name: /^Field \d+$/ })).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Remove field 1" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove it" }));
    await waitFor(() => expect(screen.getAllByRole("group", { name: /^Field \d+$/ })).toHaveLength(2));
  });

  test("a field no question points at is removed at once", async () => {
    const { user } = open();
    await usePreset(user);
    await user.click(screen.getByRole("button", { name: "Remove field 2" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("group", { name: /^Field \d+$/ })).toHaveLength(2);
  });

  test("a dataset column becomes a field", async () => {
    const { user } = open();
    await screen.findByRole("button", { name: /^Add a dataset column/ });
    await choose(user, document.body, /^Add a dataset column/, /^text/);
    await choose(user, document.body, /^Add a dataset column/, /^language_score/);
    expect(within(field(1)).getByRole("button", { name: /^Dataset column/ })).toHaveTextContent("text");
    expect(within(field(1)).getByRole("button", { name: /^Shown as/ })).toHaveTextContent("Short text");
    expect(within(field(2)).getByRole("button", { name: /^Shown as/ })).toHaveTextContent("Detail line");
    const body = await check(user);
    expect(body.schema.fields).toEqual([
      { name: "text", title: "text", type: "text", source: "text" },
      { name: "language_score", title: "language_score", type: "metadata", source: "language_score" },
    ]);
  });

  test("when the columns cannot be read, the column name is typed", async () => {
    const { user } = open({ routes: { [COLUMNS_PATH]: { status: 403, body: {} } } });
    expect(await screen.findByText(/columns of dataset 7 could not be read/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a field by hand" }));
    await user.type(within(field(1)).getByRole("textbox", { name: /^Dataset column/ }), "text");
    const body = await check(user);
    expect(body.schema.fields[0].source).toBe("text");
  });

  test("without a dataset in the address nothing is asked for and the screen says so", async () => {
    open({ route: "/annotation-schema/new" });
    expect(await screen.findByRole("button", { name: "Use this form" })).toBeInTheDocument();
    expect(screen.getByText(/No dataset is chosen/)).toBeInTheDocument();
    expect(http.calls.map((c) => c.key)).not.toContain(COLUMNS_PATH);
  });
});

test("no element accepts XML", async () => {
  const { user } = open();
  await usePreset(user);
  for (const box of screen.getAllByRole("textbox")) {
    expect(box.getAttribute("aria-label") || "").not.toMatch(/xml|config/i);
  }
  expect(screen.queryByRole("textbox", { name: /xml|label config/i })).toBeNull();
});
