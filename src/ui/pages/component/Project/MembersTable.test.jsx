import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../../../redux/store/store";
import constants from "../../../../redux/constants";
import MembersTable from "./MembersTable";
import addUserTypes from "../../../../constants/addUserTypes";

// The real store (the dialogs nested in the table read several slices), with the slices this table reads set.
const setStore = (role) => {
  store.dispatch({ type: constants.GET_LOGGED_IN_USER_DATA, payload: { id: 1, role } });
  store.dispatch({ type: constants.GET_PROJECT_DETAILS, payload: { id: 1, is_archived: false, frozen_users: [] } });
};

const renderTable = (dataSource, role) => {
  setStore(role);
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <MembersTable
          dataSource={dataSource}
          type={addUserTypes.PROJECT_ANNOTATORS}
          onRemoveSuccessGetUpdatedMembers={() => {}}
        />
      </MemoryRouter>
    </Provider>
  );
};

const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent.trim());

// What an editor of the project receives, and what everybody else receives since backend wave 5
// (SLIM_MEMBER_FIELDS: id, username, first_name, last_name).
const FULL = [
  { id: 2, username: "asha", first_name: "Asha", last_name: "R", email: "asha@example.org", role: 1, phone: "100", is_active: true },
  { id: 3, username: "bob", first_name: "Bob", last_name: "K", email: "bob@example.org", role: 2, phone: "200", is_active: true },
];
const SLIM = FULL.map(({ id, username, first_name, last_name }) => ({ id, username, first_name, last_name }));

describe("MembersTable (characterisation of the editor view)", () => {
  it("shows Name, Email, Role and Actions with the values, for full member records", () => {
    renderTable(FULL, 4);
    expect(headers()).toEqual(expect.arrayContaining(["Name", "Email", "Role", "Actions"]));
    expect(screen.getByText("asha@example.org")).toBeInTheDocument();
    expect(screen.getByText("bob@example.org")).toBeInTheDocument();
    expect(screen.getByText("asha")).toBeInTheDocument();
  });
});

describe("MembersTable for slim member records (a person who does not run the project)", () => {
  it("hides the Email and Role columns instead of showing empty ones", () => {
    renderTable(SLIM, 1);
    const names = headers();
    expect(names).toEqual(expect.arrayContaining(["Name", "Actions"]));
    expect(names).not.toContain("Email");
    expect(names).not.toContain("Role");
    expect(screen.getByText("asha")).toBeInTheDocument();
    expect(screen.getByText("bob")).toBeInTheDocument();
  });

  it("keeps the row actions in the Actions column", () => {
    renderTable(SLIM, 1);
    const row = screen.getByText("asha").closest("tr");
    expect(within(row).getByRole("button", { name: "View" })).toBeInTheDocument();
  });

  it("shows the Email column when at least one record carries an email (mixed or partial data)", () => {
    renderTable([SLIM[0], FULL[1]], 4);
    expect(headers()).toContain("Email");
    expect(screen.getByText("bob@example.org")).toBeInTheDocument();
  });

  it("keeps the columns for an empty list", () => {
    renderTable([], 4);
    expect(headers()).toEqual(expect.arrayContaining(["Name", "Email", "Role", "Actions"]));
  });
});
