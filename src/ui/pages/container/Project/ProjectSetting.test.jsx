import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProjectSetting from "./ProjectSetting";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";

// Card P2-3: a custom project's settings lead to its "Questions" page. The other tabs are other tasks' screens.
jest.mock("../../component/Tabs/BasicSettings", () => () => null);
jest.mock("../../component/Tabs/ReadonlyConfigurations", () => () => null);
jest.mock("../../component/Tabs/AdvancedOperation", () => () => null);
jest.mock("./ProjectLogs", () => () => null);

let http;
beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => http.restore());

function open(details) {
  http = mockHttp({ "GET /projects/7": { body: details } });
  const user = userEvent.setup();
  const result = renderWithProviders(<ProjectSetting />, {
    route: "/projects/7/projectsetting",
    path: "/projects/:id/projectsetting",
    role: 5,
    preloadedState: { getProjectDetails: { data: details } },
  });
  return { user, ...result };
}

test("the Questions tab appears only for custom projects, and leads to the page", async () => {
  const { user, getLocation } = open({ id: 7, project_type: "CustomAnnotation" });
  await user.click(screen.getByRole("tab", { name: "Questions" }));
  await user.click(screen.getByRole("link", { name: "Edit the questions" }));
  expect(getLocation().pathname).toBe("/projects/7/questions");
});

test.each([
  ["another project type", { id: 7, project_type: "MonolingualTranslation" }],
  ["another project's details still in the store", { id: 8, project_type: "CustomAnnotation" }],
])("there is no Questions tab for %s", (_what, details) => {
  open(details);
  expect(screen.getAllByRole("tab")).toHaveLength(4);
  expect(screen.queryByRole("tab", { name: "Questions" })).not.toBeInTheDocument();
});
