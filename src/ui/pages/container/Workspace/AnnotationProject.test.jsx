import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnnotationProject from "./AnnotationProject";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";

// The create-project page. A fixed project type's request is pinned here as it was before custom questions (P2-2b).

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
};

let http;
afterEach(() => http.restore());

function serve(routes = {}) {
  localStorage.setItem("shoonya_access_token", "tok");
  http = mockHttp(
    {
      "GET /projects/types/": { body: DOMAINS },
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
const createButton = () => screen.getByRole("button", { name: "Create Project" });

/** Title, description, category, type, one dataset confirmed, the whole of it. */
async function fillIn(user, category, type) {
  await user.type(textBox("Title:"), "A title");
  await user.type(textBox("Description:"), "Words");
  await pick(user, "Select a Category to Work in:", category);
  await pick(user, "Select a Project Type:", type);
  await pick(user, "Select sources to fetch data from:", "Seven");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Confirm Selections" }));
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
