import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import ProjectDetails from "./ProjectDetails";

// The panels are tables with their own requests and tests: here only which one is shown.
jest.mock("../../component/Project/TaskTable", () => ({ type }) => <p>{`${type} task list`}</p>);
jest.mock("../../component/Project/MembersTable", () => () => <p>member list</p>);
jest.mock("../../component/Project/ReportsTable", () => () => null);
jest.mock("../../component/Project/ProjectAnalytics", () => () => null);
jest.mock("../../component/Project/AllTaskTable", () => () => null);
jest.mock("../../component/Project/SuperCheckerTasks", () => () => null);
jest.mock("../../component/Project/SuperChecker", () => () => null);

const details = (id) => ({ id, title: `Project ${id}`, project_stage: 2, project_type: "CustomAnnotation" });

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({ "GET /projects/1": { body: details(1) } }, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const renderProject = (preloadedState) =>
  renderWithProviders(<ProjectDetails />, { role: 5, route: "/projects/1", path: "/projects/:id", preloadedState });

// The tabs depend on the project's stage and the choice is kept as a position, so a tab pressed before the details
// arrive shows another one after (K-p7-1-8).
test.each([
  ["before the project's details arrive", undefined],
  ["while the details of the project seen before are still held", { getProjectDetails: { data: details(2) } }],
])("no tab is offered %s", async (_, preloadedState) => {
  renderProject(preloadedState);
  expect(screen.queryAllByRole("tab")).toEqual([]);
  expect(await screen.findByRole("tab", { name: "Review Tasks" })).toBeInTheDocument();
});

test("the tab that is pressed is the one shown", async () => {
  renderProject();
  await userEvent.click(await screen.findByRole("tab", { name: "Annotators" }));
  expect(within(screen.getByRole("tabpanel")).getByText("member list")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Annotators" })).toHaveAttribute("aria-selected", "true");
});
