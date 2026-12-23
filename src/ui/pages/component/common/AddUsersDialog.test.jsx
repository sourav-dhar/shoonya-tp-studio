import React, { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import addUserTypes from "../../../../constants/addUserTypes";
import AddUsersDialog from "./AddUsersDialog";

const PEOPLE = [
  { id: 6, username: "asha", email: "asha@example.invalid", role: 1 },
  { id: 13, username: "biman", email: "biman@example.invalid", role: 1 },
];
const ADD = "POST /projects/4/add_project_annotators/";

let http;
afterEach(() => {
  http.restore();
  localStorage.clear();
});

// As MembersTable holds it: the dialog stays on the page and is only opened and shut.
function Holder() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <AddUsersDialog
        isOpen={open}
        handleDialogClose={() => setOpen(false)}
        userType={addUserTypes.PROJECT_ANNOTATORS}
        id={4}
      />
    </>
  );
}

function show(answer) {
  localStorage.setItem("shoonya_access_token", "t");
  const project = { id: 4, workspace_id: 1, annotators: [], annotation_reviewers: [], review_supercheckers: [] };
  http = mockHttp({ "GET /workspaces/*": { body: PEOPLE }, "GET /projects/4*": { body: project }, [ADD]: answer }, { unmatched: "empty" });
  return renderWithProviders(<Holder />, {
    role: 5,
    preloadedState: { getProjectDetails: { data: project }, getWorkspacesAnnotatorsData: { data: PEOPLE } },
  });
}

async function choose(user, name) {
  await user.click(screen.getByRole("combobox"));
  await user.click(await screen.findByRole("option", { name }));
}

test("after a person is added, the dialog opens empty again", async () => {
  const user = userEvent.setup();
  show({ body: { message: "Annotator added to the project" } });
  await choose(user, "asha");
  await user.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  await user.click(screen.getByRole("button", { name: "Open" }));
  // sending "asha" again would make the server refuse the whole request, and nobody new would be added
  expect(screen.queryByRole("button", { name: "asha" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
});

test("a refused add says why, and the dialog stays", async () => {
  const user = userEvent.setup();
  show({ status: 400, body: { message: "Annotator already added to project" } });
  await choose(user, "asha");
  await user.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Annotator already added to project");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
