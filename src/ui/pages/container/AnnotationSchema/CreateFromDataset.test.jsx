import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CreateFromDataset from "./CreateFromDataset";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { choose } from "../../../../test-utils/schemaBuilder";

// K-p4-3b-2: from an imported dataset to the create page, which needs a workspace.

let http;
afterEach(() => http.restore());

function open(answer) {
  localStorage.setItem("shoonya_access_token", "tok");
  http = mockHttp({ "GET /workspaces/": answer });
  renderWithProviders(<CreateFromDataset datasetId="7" />, { role: 5 });
  return userEvent.setup();
}

const workspace = (id, extra = {}) => ({ id, workspace_name: `Workspace ${id}`, is_archived: false, ...extra });
const NAME = "Create a project from this dataset";

it("goes straight to the create page of the only workspace, with the dataset", async () => {
  open({ body: [workspace(3), workspace(4, { is_archived: true })] });
  expect(await screen.findByRole("link", { name: NAME })).toHaveAttribute("href", "/create-annotation-project/3?dataset=7");
});

it("asks which workspace when there are several", async () => {
  const user = open({ body: [workspace(3), workspace(4)] });
  expect(await screen.findByRole("button", { name: NAME })).toBeDisabled();
  await choose(user, document.body, "Workspace of the new project", "Workspace 4");
  expect(screen.getByRole("link", { name: NAME })).toHaveAttribute("href", "/create-annotation-project/4?dataset=7");
});

it.each([
  [{ status: 403, body: { message: "Not authorized!" } }, /workspace manager or the organisation's owner/],
  [{ body: [] }, /no workspace/i],
  [{ status: 500, body: {} }, /could not be read/],
])("says why there is no link (%#)", async (answer, message) => {
  open(answer);
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.queryByRole("link")).toBeNull();
});
