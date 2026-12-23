/**
 * What the Advanced tab of the project settings does for the project types that existed before custom questions
 * (card P3-5a): the generic download and e-mail menus, the export button and their requests.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { userForRole } from "../../../../test-utils/users";
import AdvancedOperation from "./AdvancedOperation";

const PROJECT = {
  id: 9,
  title: "Sentences",
  project_type: "MonolingualTranslation",
  project_stage: 1,
  project_mode: "Annotation",
  sampling_mode: "r",
  is_archived: false,
  datasets: [{ instance_id: 3, instance_name: "Set" }],
  review_supercheckers: [],
};
const STATUSES = "incomplete,annotated,reviewed,super_checked,exported";

let http;

beforeEach(() => {
  window.URL.createObjectURL = jest.fn(() => "blob:file");
  window.URL.revokeObjectURL = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  http.restore();
  jest.restoreAllMocks();
});

async function open(role) {
  http = mockHttp(
    {
      "GET /projects/9": { body: PROJECT },
      "GET /projects/types/": { body: { output_dataset: { save_type: "in_place" } } },
      "POST /projects/9/download/": { body: { message: "sent" } },
      "POST /projects/9/project_export/": { body: { message: "Project Export Started." } },
    },
    { unmatched: "empty" }
  );
  renderWithProviders(<AdvancedOperation />, {
    route: "/projects/9/projectsetting",
    path: "/projects/:id/projectsetting",
    role,
    preloadedState: { getProjectDetails: { data: PROJECT }, getProjectTypeDetails: { data: {} } },
  });
  await waitFor(() => expect(http.calls.some((call) => call.key.startsWith("GET /projects/9"))).toBe(true));
  await screen.findByRole("button", { name: DOWNLOAD_PROJECT });
  return userForRole(role);
}

// The tooltips of these two replace their accessible names.
const DOWNLOAD_PROJECT = "Download project tasks as CSV, TSV, or JSON";
const EMAIL_DATA = "Email the project report as CSV, TSV, or JSON to your registered address";
const downloadProject = () => screen.getByRole("button", { name: DOWNLOAD_PROJECT });
const emailData = () => screen.getByRole("button", { name: EMAIL_DATA });

const sent = () => http.calls.filter((call) => call.method === "POST");

test.each([
  ["CSV", "CSV"],
  ["TSV", "TSV"],
  ["JSON", "JSON"],
])("Download Project, %s, asks for every task status", async (item, type) => {
  await open(6);
  await userEvent.click(downloadProject());
  await userEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: item }));

  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0].url).toContain(`/projects/9/download/?export_type=${type}&task_status=${STATUSES}&delivery=download`);
  expect(sent()[0].body).toEqual({});
  await screen.findByText("Download complete.");
});

test("Email Project Data asks for delivery by e-mail and shows the server's sentence", async () => {
  await open(6);
  await userEvent.click(emailData());
  await userEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "TSV" }));

  await screen.findByText("sent");
  expect(sent()[0].url).toContain(`/projects/9/download/?export_type=TSV&task_status=${STATUSES}&delivery=email`);
});

test("an Admin exports into the dataset with an empty body", async () => {
  await open(6);
  await userEvent.click(screen.getByRole("button", { name: "Export Project into Dataset" }));

  await screen.findByText("Project Export Started.");
  expect(sent()[0].url).toContain("/projects/9/project_export/");
  expect(sent()[0].body).toEqual({});
});

test.each([4, 5])("role %i cannot press Export Project into Dataset", async (role) => {
  await open(role);
  expect(screen.getByRole("button", { name: "Export Project into Dataset" })).toBeDisabled();
});

test("a manager cannot download or e-mail, and has no task status choice", async () => {
  await open(4);
  expect(downloadProject()).toBeDisabled();
  expect(emailData()).toBeDisabled();
  expect(screen.queryByLabelText("Select Task Statuses")).not.toBeInTheDocument();
});

test("an owner sees the task status choice and no panel of custom answers", async () => {
  await open(5);
  expect(screen.getByRole("button", { name: "Select Task Statuses" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Download answers" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /JSONL/ })).not.toBeInTheDocument();
});

// card P5-4a: only a project with custom questions can be exported to Hugging Face
test("a project of a fixed type has no export to Hugging Face", async () => {
  await open(5);
  expect(screen.queryByRole("button", { name: "Export to Hugging Face" })).not.toBeInTheDocument();
});
