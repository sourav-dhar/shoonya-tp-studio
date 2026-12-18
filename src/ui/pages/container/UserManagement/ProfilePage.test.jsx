import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import store from "../../../../redux/store/store";
import constants from "../../../../redux/constants";
import ProfilePage from "./ProfilePage";

// The page loads the profile through the redux action; here the store is filled directly.
jest.mock("../../../../redux/actions/apitransport/apitransport", () => () => ({ type: "NOOP" }));
jest.mock("../../component/Tabs/MyProgress", () => () => null);
jest.mock("../../component/Tabs/RecentTasks", () => () => null);
jest.mock("./ProfileDetails", () => () => null);
jest.mock("./ScheduleMails", () => () => null);
jest.mock("../../../../utils/bookmarkService", () => ({ getUserProjects: () => Promise.resolve({ results: [] }) }));

// What the profile route answers since backend wave 6: the full record for the person themselves, a superuser, an
// owner/Admin and the person's workspace manager, the slim one (no e-mail, phone, role, mail setting) for everybody else.
const FULL = {
  id: 5, username: "rita", first_name: "Rita", last_name: "S", email: "rita@example.org", phone: "8888800000",
  role: 2, enable_mail: true, languages: ["Hindi"], organization: { id: 1, title: "Org A" },
};
const SLIM = {
  id: 5, username: "rita", first_name: "Rita", last_name: "S", profile_photo: null, languages: ["Hindi"],
  participation_type: 1, organization: { id: 1, title: "Org A" },
};

const renderProfile = (profile, viewer = { id: 9, role: 1 }) => {
  store.dispatch({ type: constants.GET_LOGGED_IN_USER_DATA, payload: viewer });
  store.dispatch({ type: constants.FETCH_USER_BY_ID, payload: profile });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/profile/5"]}>
        <Routes>
          <Route path="/profile/:id" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
};

describe("ProfilePage", () => {
  it("shows e-mail, phone and role when the record has them", async () => {
    renderProfile(FULL);
    expect(await screen.findByText("rita@example.org")).toBeInTheDocument();
    expect(screen.getByText("8888800000")).toBeInTheDocument();
    expect(screen.getByText("Reviewer")).toBeInTheDocument();
    expect(screen.getByText("Org A")).toBeInTheDocument();
  });

  it("renders the slim record without crashing and without 'undefined'", async () => {
    const { container } = renderProfile(SLIM);
    expect(await screen.findByText("Org A")).toBeInTheDocument();
    expect(screen.getByText("Rita S")).toBeInTheDocument();
    expect(screen.getByText("rita")).toBeInTheDocument();
    expect(screen.getByText("Hindi")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("undefined");
    expect(container).not.toHaveTextContent("null");
    expect(container.querySelector('[data-testid="MailOutlineIcon"]')).toBeNull();
  });

  it("copes with a record that has no organisation and no languages", async () => {
    const { container } = renderProfile({ id: 5, username: "rita", first_name: "Rita", last_name: "S" });
    expect(await screen.findByText("rita")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("undefined");
  });
});
