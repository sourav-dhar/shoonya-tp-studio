import React from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnnotationProject from "./AnnotationProject";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { choose } from "../../../../test-utils/schemaBuilder";
import keepDrop from "../AnnotationSchema/__fixtures__/presets/web_text_keep_drop.json";

// The create-project page. A fixed project type's request is pinned here as it was before custom questions (P2-2b),
// and a project with custom questions is created from the form builder (backend projects/views.py `create`).

jest.setTimeout(30000);

const fields = (extra) => ({ fields: {}, ...extra });
const DOMAINS = {
  Monolingual: {
    project_types: {
      MonolingualTranscription: {
        project_mode: "Annotation",
        input_dataset: { class: "SentenceText", ...fields({}) },
        output_dataset: { class: "SentenceText", ...fields({}) },
      },
    },
  },
  // hidden from the list unless asked for with ?include_hidden=1
  Custom: {
    project_types: {
      CustomAnnotation: {
        project_mode: "Annotation",
        input_dataset: { class: "DocumentRecord", fields: ["language", "fields_json", "external_id"] },
        output_dataset: { class: "DocumentRecord", fields: { annotations: ["answers_json"] } },
      },
    },
  },
};
const { Custom: hidden, ...LISTED } = DOMAINS;
const PRESET = { id: "web_text_keep_drop", title: keepDrop.title, description: "", schema: keepDrop };
const VALID = { label_config: "<View/>", task_data: {}, problems: [] };

let http;
afterEach(() => http.restore());

function serve(routes = {}) {
  localStorage.setItem("shoonya_access_token", "tok");
  http = mockHttp(
    {
      "GET /projects/types/": { body: LISTED },
      "GET /projects/types/?include_hidden=1": { body: DOMAINS },
      "GET /projects/schema/presets/": { body: [PRESET] },
      // the server's own list: [value, label]
      "GET /projects/language_choices/": { body: [["Bengali", "Bengali"], ["Hindi", "Hindi"]] },
      "GET /data/instances/7/columns/": { body: [{ key: "text", kinds: ["str"], samples: [] }] },
      "POST /projects/schema/preview/": { body: VALID },
      "GET /data/instances/*": { body: [{ instance_id: 7, instance_name: "Seven" }] },
      "POST /data/dataitems/get_data_items/*": { body: { count: 0, results: [] } },
      "POST /projects/": { status: 201, body: {} },
      ...routes,
    },
    { unmatched: "empty" }
  );
}

function open(route = "/create-annotation-project/3") {
  return {
    user: userEvent.setup(),
    ...renderWithProviders(<AnnotationProject />, { route, path: "/create-annotation-project/:id", role: 5 }),
  };
}

/* eslint-disable testing-library/no-node-access -- the page's lists have no accessible names */
/** Opens the list shown after `heading` and picks `option`. */
async function pick(user, heading, option) {
  const label = await screen.findByText(heading);
  let box = label.closest(".MuiGrid-root").nextElementSibling;
  while (!box.querySelector('[role="button"]')) box = box.nextElementSibling;
  await user.click(box.querySelector('[role="button"]'));
  await user.click(await screen.findByText(option, { selector: "li" }));
}

const textBox = (heading) =>
  screen.getByText(heading).closest(".MuiGrid-root").nextElementSibling.querySelector("input");
/* eslint-enable testing-library/no-node-access */

const created = () => http.calls.filter((call) => call.method === "POST" && /\/projects\/$/.test(call.url));
// by text, not by role: a query by role over the whole page with the form builder takes hundreds of ms
const button = (name) => screen.getByText(name, { selector: "button" });
const createButton = () => button("Create Project");

/** Title, description, category, type, one dataset confirmed, the whole of it. */
async function fillIn(user, category, type) {
  await user.type(textBox("Title:"), "A title");
  await user.type(textBox("Description:"), "Words");
  await pick(user, "Select a Category to Work in:", category);
  await pick(user, "Select a Project Type:", type);
  await pick(user, "Select sources to fetch data from:", "Seven");
  await user.keyboard("{Escape}");
  await user.click(button("Confirm Selections"));
  await pick(user, "Select Sampling Type:", "Full");
}

it("sends the same request for a fixed type as before", async () => {
  serve();
  const { user } = open();
  await fillIn(user, "Monolingual", "MonolingualTranscription");
  await waitFor(() => expect(createButton()).toBeEnabled());
  await user.click(createButton());

  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body).toStrictEqual({
    title: "A title",
    description: "Words",
    created_by: expect.any(Number),
    is_archived: false,
    is_published: false,
    users: [expect.any(Number)],
    workspace_id: "3",
    organization_id: expect.any(Number),
    filter_string: null,
    sampling_mode: "f",
    sampling_parameters_json: {},
    project_type: "MonolingualTranscription",
    dataset_id: ["7"],
    label_config: "string",
    variable_parameters: {},
    project_mode: "Annotation",
    required_annotators_per_task: 1,
    project_stage: 1,
    acoustic_enabled_stage: null,
  });
});

const loadPreset = async (user) => {
  await choose(user, document.body, /^Ready-made form/, keepDrop.title);
  await user.click(await screen.findByText("Use this form", { selector: "button" }));
};

const customRequest = () => ({
  title: "A title",
  description: "Words",
  created_by: expect.any(Number),
  is_archived: false,
  is_published: false,
  users: [expect.any(Number)],
  workspace_id: "3",
  organization_id: expect.any(Number),
  filter_string: null,
  sampling_mode: "f",
  sampling_parameters_json: {},
  project_type: "CustomAnnotation",
  dataset_id: ["7"],
  variable_parameters: {},
  project_mode: "Annotation",
  required_annotators_per_task: 1,
  project_stage: 1,
  acoustic_enabled_stage: null,
});

async function fillCustom(user) {
  await fillIn(user, "Custom", "CustomAnnotation");
  await loadPreset(user);
}

const enabled = () => waitFor(() => expect(createButton()).toBeEnabled(), { timeout: 3000 });

it("creates a custom project with the form as annotation_schema and names the unchanged preset", async () => {
  serve();
  const { user } = open();
  await fillCustom(user);
  expect(screen.queryByText("Create Annotations Automatically:")).not.toBeInTheDocument();
  await enabled();
  await user.click(createButton());

  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body).toStrictEqual({
    ...customRequest(),
    annotation_schema: keepDrop,
    preset_id: "web_text_keep_drop",
  });
  const asked = http.calls.filter((call) => call.url.includes("/schema/preview/"));
  expect(asked.at(-1).body).toEqual({ schema: keepDrop, dataset_instance_id: 7 });
});

it("does not name a preset the form no longer is", async () => {
  serve();
  const { user } = open();
  await fillCustom(user);
  await user.type(screen.getByText("Form title", { selector: "label" }).control, "!");
  await enabled();
  await user.click(createButton());

  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body).toStrictEqual({
    ...customRequest(),
    annotation_schema: { ...keepDrop, title: `${keepDrop.title}!` },
  });
});

it("keeps Create disabled until the server takes the form", async () => {
  let answer = { status: 400, body: { message: "Not valid.", problems: [{ path: "title", message: "Too short." }] } };
  serve({ "POST /projects/schema/preview/": () => answer });
  const { user } = open();
  await fillIn(user, "Custom", "CustomAnnotation");
  expect(createButton()).toBeDisabled();
  await loadPreset(user);
  await screen.findByText("Form title: Too short.", {}, { timeout: 3000 });
  expect(createButton()).toBeDisabled();

  // the next answer is held back: the page asks 800 ms after the typing stops, which a slow run can spend inside
  // user.type, so an answer that comes at once may have turned Create on before the line that looks at it
  answer = { body: VALID };
  const send = global.fetch;
  let release;
  global.fetch = (input, init) =>
    String(input).includes("/projects/schema/preview/")
      ? new Promise((resolve) => (release = () => resolve(send(input, init))))
      : send(input, init);
  await user.type(screen.getByText("Form title", { selector: "label" }).control, "!");
  expect(createButton()).toBeDisabled();
  await waitFor(() => expect(release).toBeDefined(), { timeout: 3000 });
  expect(createButton()).toBeDisabled();
  await act(async () => release());
  await enabled();
});

it("shows the server's problems on a 400, beside their controls too", async () => {
  serve({
    "POST /projects/": {
      status: 400,
      body: { message: "The questions are not valid.", problems: [{ path: "title", message: "Said no." }], more: 0 },
    },
  });
  const { user, getLocation } = open();
  await fillCustom(user);
  await enabled();
  await user.click(createButton());

  expect(await screen.findByText(/The project was not created\./)).toBeInTheDocument();
  expect(screen.getByText("Form title: Said no.")).toBeInTheDocument();
  expect(screen.getByText("Form title", { selector: "label" }).control).toHaveAccessibleDescription("Said no.");
  expect(getLocation().pathname).toBe("/create-annotation-project/3");
  await enabled();
});

it("says why the server did not create the project, and lets the person try again", async () => {
  let refusal;
  serve({ "POST /projects/": () => refusal });
  const { user } = open();
  await fillCustom(user);
  for (const [answer, message] of [
    // the Admin role: the server creates projects for owners and workspace managers only
    [{ status: 403, body: { message: "You do not have enough permissions to access this view!" } }, /enough permissions/],
    [{ status: 400, body: { message: "batch_size must be a whole number of at least 1." } }, /batch_size must be/],
    // the server stores the project before it queues the tasks: a failure there does not say that nothing was made
    [{ status: 500, body: {} }, /^The server did not answer properly, so the project may or may not exist\./],
  ]) {
    refusal = answer;
    await enabled();
    await user.click(createButton());
    expect(await within(await screen.findByTestId("custom-create-refusal")).findByText(message)).toBeInTheDocument();
  }
  expect(screen.queryByText(/was not created/)).not.toBeInTheDocument();
  expect(created()).toHaveLength(3);
});

it("opens with the custom type and the dataset named in the address", async () => {
  serve();
  const { user } = open("/create-annotation-project/3?dataset=7");

  expect(await screen.findByText("CustomAnnotation")).toBeInTheDocument();
  expect(await screen.findByText("Seven")).toBeInTheDocument();
  await user.type(textBox("Title:"), "A title");
  await user.type(textBox("Description:"), "Words");
  await user.click(button("Confirm Selections"));
  await pick(user, "Select Sampling Type:", "Full");
  await loadPreset(user);
  await enabled();
  await user.click(createButton());

  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body.dataset_id).toEqual(["7"]);
});

it("asks before a change of category throws the built form away", async () => {
  serve();
  const { user } = open();
  await fillCustom(user);
  const formTitle = () => screen.queryByText("Form title", { selector: "label" })?.control;

  await pick(user, "Select a Category to Work in:", "Monolingual");
  expect(screen.getByText("Discard your questions?")).toBeInTheDocument();
  await user.click(button("Keep my form"));
  await waitFor(() => expect(screen.queryByText("Discard your questions?")).not.toBeInTheDocument());
  expect(formTitle()).toHaveValue(keepDrop.title);

  await pick(user, "Select a Category to Work in:", "Monolingual");
  await user.click(button("Discard it"));
  await waitFor(() => expect(formTitle()).toBeUndefined());
  await pick(user, "Select a Project Type:", "MonolingualTranscription");
});

it("changes the category without asking while nothing is built", async () => {
  serve();
  const { user } = open();
  await fillIn(user, "Custom", "CustomAnnotation");
  await pick(user, "Select a Category to Work in:", "Monolingual");
  expect(screen.queryByText("Discard your questions?")).not.toBeInTheDocument();
  await pick(user, "Select a Project Type:", "MonolingualTranscription");
});

it("does not take the person to the new project if they left while it was being created", async () => {
  serve({ "POST /projects/": { status: 201, body: { id: 42 } } });
  const answer = global.fetch;
  let release;
  global.fetch = (input, init) =>
    init?.method === "POST" && /\/projects\/$/.test(String(input))
      ? new Promise((resolve) => (release = () => resolve(answer(input, init))))
      : answer(input, init);
  const { user, getLocation } = open();
  await fillCustom(user);
  await enabled();
  await user.click(createButton());
  await user.click(button("Cancel"));
  await act(async () => release());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  expect(getLocation().pathname).toBe("/workspaces/3");
  global.fetch = answer;
});

const chooseLanguage = (user, language) => choose(user, document.body, /^Target language/, language);

it("sends the target language chosen for a custom project, and none for “None”", async () => {
  serve({ "POST /projects/": { status: 400, body: { message: "Not yet." } } });
  const { user } = open();
  await fillCustom(user);
  await enabled();
  await chooseLanguage(user, "Bengali");
  await user.click(createButton());
  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body).toStrictEqual({
    ...customRequest(),
    annotation_schema: keepDrop,
    preset_id: "web_text_keep_drop",
    tgt_language: "Bengali",
  });

  await chooseLanguage(user, "None");
  await enabled();
  await user.click(createButton());
  await waitFor(() => expect(created()).toHaveLength(2));
  expect(created()[1].body).not.toHaveProperty("tgt_language");
});

it("does not carry the custom language over to a fixed type", async () => {
  serve();
  const { user } = open();
  await fillIn(user, "Custom", "CustomAnnotation");
  await chooseLanguage(user, "Hindi");

  await pick(user, "Select a Category to Work in:", "Monolingual");
  await pick(user, "Select a Project Type:", "MonolingualTranscription");
  await pick(user, "Select sources to fetch data from:", "Seven");
  await user.keyboard("{Escape}");
  await user.click(button("Confirm Selections"));
  await pick(user, "Select Sampling Type:", "Full");
  await waitFor(() => expect(createButton()).toBeEnabled());
  await user.click(createButton());
  await waitFor(() => expect(created()).toHaveLength(1));
  expect(created()[0].body).not.toHaveProperty("tgt_language");
});
