/* eslint-disable testing-library/no-node-access -- the only node access is reading the SVG path of a button's icon: a glyph has no accessible-role equivalent */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import MetaAnalytics from "./MetaAnalytics/MetaAnalytics";
import WorkspaceMetaAnalytics from "./Workspace/MetaAnalytics";
import TaskAnalytics from "./TaskAnalytics/TaskAnalytics";
import WorkspaceTaskAnalytics from "./Workspace/TaskAnalytics";

// MUI 4 and MUI 5 write the same Material glyph with different path command letters (for example an explicit "L"
// after the first move), so a glyph is pinned by its coordinates alone.
const coords = (el) => el.querySelector("svg path").getAttribute("d").match(/-?\d*\.?\d+/g).join(" ");
const ARROW_DOWN = "7.41 8.59 12 13.17 4.59 -4.58 18 10 -6 6 -6 -6 1.41 -1.41";
const FILTER = "10 18 4 -2 -4 2 3 6 2 18 6 3 3 7 12 -2 6 2";

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({}, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const arrowOf = (name) => coords(screen.getByRole("button", { name }));

test.each([
  ["Meta analytics", MetaAnalytics],
  ["Workspace meta analytics", WorkspaceMetaAnalytics],
  ["Task analytics", TaskAnalytics],
  ["Workspace task analytics", WorkspaceTaskAnalytics],
])("%s: the Download button ends with the down arrow and is disabled while loading", (_, Page) => {
  renderWithProviders(<Page />, { role: 5, route: "/analytics/1", path: "/analytics/:id" });
  const download = screen.getByRole("button", { name: "Download" });
  expect(download).toBeDisabled();
  expect(arrowOf("Download")).toBe(ARROW_DOWN);
});

test.each([
  ["Task analytics", TaskAnalytics],
  ["Workspace task analytics", WorkspaceTaskAnalytics],
])("%s: the filter button shows the filter glyph and opens the filter box", async (_, Page) => {
  renderWithProviders(<Page />, { role: 5, route: "/analytics/1", path: "/analytics/:id" });
  const filter = screen.getByRole("button", { name: "filter" });
  expect(coords(filter)).toBe(FILTER);
  expect(screen.queryByText("Project Type")).not.toBeInTheDocument();
  await userEvent.click(filter);
  expect(await screen.findByRole("button", { name: "Apply" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
});
