/** The link from a project's page to its "Answers" page (card P3-5b). */
import { screen, waitFor } from "@testing-library/react";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import ProjectDetails from "./ProjectDetails";

// the task tables are not under test, and pull in packages Jest cannot load
jest.mock("../../component/Project/TaskTable", () => () => null);
jest.mock("../../component/Project/MembersTable", () => () => null);
jest.mock("../../component/Project/ReportsTable", () => () => null);
jest.mock("../../component/Project/AllTaskTable", () => () => null);
jest.mock("../../component/Project/SuperCheckerTasks", () => () => null);
jest.mock("../../component/Project/SuperChecker", () => () => null);
jest.mock("../../component/Project/ProjectAnalytics", () => () => null);

const project = (over) => ({
  id: 9,
  title: "Keep or drop",
  project_type: "CustomAnnotation",
  project_stage: 1,
  annotators: [],
  annotation_reviewers: [],
  review_supercheckers: [],
  ...over,
});

let http;
afterEach(() => http.restore());

async function open({ role = 5, details = project() } = {}) {
  http = mockHttp({ "GET /projects/9/": { body: details } }, { unmatched: "empty" });
  renderWithProviders(<ProjectDetails />, {
    route: "/projects/9",
    path: "/projects/:id",
    role,
    preloadedState: { getProjectDetails: { data: details } },
  });
  await screen.findByRole("heading", { name: details.title });
  await waitFor(() => expect(http.calls.some((c) => c.key.startsWith("GET /projects/9"))).toBe(true));
}

const link = () => screen.queryByRole("link", { name: "Answers" });

test.each([4, 5, 6])("role %i is offered the Answers page of a custom project", async (role) => {
  await open({ role });
  expect(link()).toHaveAttribute("href", "/projects/9/answers");
});

test.each([1, 2, 3])("role %i is not offered it", async (role) => {
  await open({ role });
  expect(link()).not.toBeInTheDocument();
});

test("the Answers link appears only for custom projects", async () => {
  await open({ details: project({ project_type: "MonolingualTranslation" }) });
  expect(link()).not.toBeInTheDocument();
});

test("details of another project left in the store offer no link", async () => {
  await open({ details: project({ id: 8 }) });
  expect(link()).not.toBeInTheDocument();
});
