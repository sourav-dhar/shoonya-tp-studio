/* eslint-disable testing-library/no-node-access -- the only node access is reading the SVG path of a button's icon: a glyph has no accessible-role equivalent */
import { screen, within } from "@testing-library/react";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import AddUsersDialog from "./AddUsersDialog";
import InviteUsersDialog from "./InviteUsersDialog";

// The plus glyph of the Material icon set (the same path in MUI 4 and MUI 5): what the "Add" button shows.
const PLUS = "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z";

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({}, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const glyphOf = (button) => button.querySelector("svg path")?.getAttribute("d");

test("AddUsersDialog: the Add button shows the plus glyph and is disabled until users are chosen", async () => {
  renderWithProviders(<AddUsersDialog isOpen handleDialogClose={() => {}} userType="dataset" id={1} />, {
    role: 5,
    route: "/datasets/5/members",
    path: "/datasets/:datasetId/members",
  });
  const add = await screen.findByRole("button", { name: "Add" });
  expect(glyphOf(add)).toBe(PLUS);
  expect(add).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
});

test("InviteUsersDialog: the Add button shows the plus glyph and is disabled with nobody selected", () => {
  renderWithProviders(
    <InviteUsersDialog
      isOpen
      handleDialogClose={() => {}}
      selectedUsers={[]}
      setSelectedUsers={() => {}}
      userType={1}
      setUserType={() => {}}
      addBtnClickHandler={() => {}}
      selectedEmails={[]}
      csvFile={null}
      setSelectedEmails={() => {}}
      setCsvFile={() => {}}
      loading={false}
      btn={false}
      setbtn={() => {}}
      value={[]}
      setvalue={() => {}}
      popUpLabel="Invite"
    />,
    { role: 5 }
  );
  const dialog = screen.getByRole("dialog");
  const add = within(dialog).getByRole("button", { name: "Add" });
  expect(glyphOf(add)).toBe(PLUS);
  expect(add).toBeDisabled();
});
