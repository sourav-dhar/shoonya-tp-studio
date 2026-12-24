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

const editProfile = (loggedIn, Role) =>
  renderWithProviders(<EditProfile Role={Role} Language={[]} ParticipationType={1} active />, { role: loggedIn });

test.each([
  [6, 1, "Annotator", WITHOUT_OWNER],
  [6, 4, "WorkspaceManager", WITHOUT_OWNER],
  [5, 1, "Annotator", ALL],
  [5, 5, "OrganizationOwner", ALL],
])("edit user: signed in as role %i, editing a role %i, the role picker offers the right roles", (me, role, shown, roles) => {
  editProfile(me, role);
  open(shown);
  expect(offered()).toEqual(roles);
});

// Only an owner (or a superuser) may demote, deactivate or reactivate an Organisation Owner: for the Admin role the
// backend refuses any change of those two fields on an owner, so the form does not offer one.
const LOCKED = "Only an organisation owner can change an owner's role or active status.";
const picker = (shown) => screen.getByText(shown, { selector: '[role="button"]' });

test.each([
  [true, "Active"],
  [false, "Not Active"],
])("edit user: an Admin cannot change the role or the status (active: %s) of an owner", (active, status) => {
  renderWithProviders(
    <EditProfile Role={5} Language={[]} ParticipationType={1} active={active} />,
    { role: 6 }
  );
  [picker("OrganizationOwner"), picker(status)].forEach((select) => {
    expect(select).toHaveAttribute("aria-disabled", "true");
    fireEvent.mouseDown(select);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });
  expect(screen.getByText(LOCKED)).toBeInTheDocument();
});

test.each([
  [5, 5, "OrganizationOwner"],
  [6, 4, "WorkspaceManager"],
  [6, 1, "Annotator"],
])("edit user: signed in as role %i, the role and status of a role %i can be changed", (me, role, shown) => {
  editProfile(me, role);
  expect(picker(shown)).not.toHaveAttribute("aria-disabled");
  expect(picker("Active")).not.toHaveAttribute("aria-disabled");
  expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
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
