import { useState } from "react";
import { fireEvent, screen } from "@testing-library/react";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import EditProfile from "../../container/Admin/EditProfile";
import InviteUsersDialog from "./InviteUsersDialog";

// Only an organisation owner (or a superuser) may make somebody an Organisation Owner: the backend refuses the Admin
// role, so its pickers do not offer it. Somebody who is an owner already keeps the entry, or their role would show blank.
const BELOW_OWNER = ["Annotator", "Reviewer", "SuperChecker", "WorkspaceManager"];
const ALL = [...BELOW_OWNER, "OrganizationOwner", "Admin"];
const WITHOUT_OWNER = [...BELOW_OWNER, "Admin"];

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({}, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const offered = () => screen.getAllByRole("option").map((option) => option.textContent);
// Found by the value it shows: the form's selects share one DOM id, so they cannot be told apart by their names.
const open = (shown) => fireEvent.mouseDown(screen.getByText(shown, { selector: '[role="button"]' }));

const editProfile = (loggedIn, Role, setRole = () => {}) =>
  renderWithProviders(<EditProfile Role={Role} setRole={setRole} Language={[]} ParticipationType={1} active />, {
    role: loggedIn,
  });

test.each([
  [6, 1, "Annotator", WITHOUT_OWNER],
  [6, 4, "WorkspaceManager", WITHOUT_OWNER],
  [6, 5, "OrganizationOwner", ALL],
  [5, 1, "Annotator", ALL],
  [5, 5, "OrganizationOwner", ALL],
])("edit user: signed in as role %i, editing a role %i, the role picker offers the right roles", (me, role, shown, roles) => {
  editProfile(me, role);
  open(shown);
  expect(offered()).toEqual(roles);
});

const Editing = ({ start }) => {
  const [role, setRole] = useState(start);
  return <EditProfile Role={role} setRole={setRole} Language={[]} ParticipationType={1} active />;
};

test("edit user: an Admin who moves an owner to another role can still put it back before saving", () => {
  const alert = jest.spyOn(window, "alert").mockImplementation(() => {});
  renderWithProviders(<Editing start={5} />, { role: 6 });
  open("OrganizationOwner");
  fireEvent.click(screen.getByRole("option", { name: "Annotator" }));
  open("Annotator");
  expect(offered()).toEqual(ALL);
  alert.mockRestore();
});

test.each([
  [6, WITHOUT_OWNER],
  [5, ALL],
])("invite users: signed in as role %i, the role picker offers the right roles", (me, roles) => {
  const nothing = () => {};
  renderWithProviders(
    <InviteUsersDialog
      isOpen
      handleDialogClose={nothing}
      selectedUsers={[]}
      setSelectedUsers={nothing}
      userType="1"
      setUserType={nothing}
      addBtnClickHandler={nothing}
      selectedEmails={[]}
      setSelectedEmails={nothing}
      setCsvFile={nothing}
      setbtn={nothing}
    />,
    { role: me }
  );
  open("Annotator");
  expect(offered()).toEqual(roles);
});
