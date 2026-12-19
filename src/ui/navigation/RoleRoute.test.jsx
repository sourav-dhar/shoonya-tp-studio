import { screen, waitFor } from "@testing-library/react";
import RoleRoute from "./RoleRoute";
import Layout from "../Layout";
import renderWithProviders from "../../test-utils/renderWithProviders";
import { mockHttp } from "../../test-utils/http";
import { setViewportWidth, resetViewport } from "../../test-utils/viewport";
import { userForRole } from "../../test-utils/users";

// The real component loads the transliteration library; the shell is what is exercised here.
jest.mock("../pages/container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

const Admin = () => <h1>Admin page</h1>;
const NOT_AVAILABLE = { level: 1, name: "Not available for your role" };

test.each([[5], [6]])("allowed role sees the page (role %i)", (role) => {
  renderWithProviders(<RoleRoute roles={[5, 6]}><Admin /></RoleRoute>, { role });
  expect(screen.getByRole("heading", { level: 1, name: "Admin page" })).toBeInTheDocument();
});

test.each([[1], [2], [3], [4]])("other roles see Not available (role %i)", (role) => {
  renderWithProviders(<RoleRoute roles={[5, 6]}><Admin /></RoleRoute>, { role });
  expect(screen.getByRole("heading", NOT_AVAILABLE)).toBeInTheDocument();
  expect(screen.queryByText("Admin page")).toBeNull();
});

test("a role that is not in the table's list never renders the page", () => {
  renderWithProviders(<RoleRoute roles={[]}><Admin /></RoleRoute>, { role: 6 });
  expect(screen.getByRole("heading", NOT_AVAILABLE)).toBeInTheDocument();
});

test("unknown role shows the loader", () => {
  renderWithProviders(<RoleRoute roles={[5, 6]}><Admin /></RoleRoute>, {
    preloadedState: { fetchLoggedInUserData: { data: [] } },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Checking access");
  expect(screen.queryByText("Admin page")).toBeNull();
  expect(screen.queryByText("Not available for your role")).toBeNull();
});

// What the store can hold instead of a user while `me` has not answered, or after a reply that is not a user: none
// of these is a role, so none may open a guarded page (and none may show "Not available" either).
test.each([
  ["a string role", { role: "5" }],
  ["a fractional role", { role: 5.5 }],
  ["role 0", { role: 0 }],
  ["role 7", { role: 7 }],
  ["a null role", { role: null }],
  ["an error body", { detail: "Given token not valid for any token type" }],
  ["no data at all", undefined],
  ["null", null],
])("%s is not a role: loader, never the page", (_, data) => {
  renderWithProviders(<RoleRoute roles={[5, 6]}><Admin /></RoleRoute>, {
    preloadedState: { fetchLoggedInUserData: { data } },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Checking access");
  expect(screen.queryByText("Admin page")).toBeNull();
});

test("a route outside the table renders for every role", () => {
  renderWithProviders(<RoleRoute><p>Projects</p></RoleRoute>, { route: "/projects", role: 1 });
  expect(screen.getByText("Projects")).toBeInTheDocument();
});

test("a route outside the table does not wait for the role", () => {
  renderWithProviders(<RoleRoute><p>Projects</p></RoleRoute>, {
    route: "/projects",
    preloadedState: { fetchLoggedInUserData: { data: [] } },
  });
  expect(screen.getByText("Projects")).toBeInTheDocument();
});

test("roles come from the table when not given", () => {
  renderWithProviders(<RoleRoute><p>Automate</p></RoleRoute>, { route: "/datasets/automate", role: 4 });
  expect(screen.getByText("Not available for your role")).toBeInTheDocument();
  expect(screen.queryByText("Automate")).toBeNull();
});

test("roles 5 and 6 open /datasets/automate (P-126)", () => {
  renderWithProviders(<RoleRoute><p>Automate</p></RoleRoute>, { route: "/datasets/automate", role: 5 });
  expect(screen.getByText("Automate")).toBeInTheDocument();
});

test("the guarded page's component is not rendered, so it makes no request", () => {
  const mounted = jest.fn();
  const Page = () => {
    mounted();
    return <p>Page body</p>;
  };
  renderWithProviders(<RoleRoute roles={[6]}><Page /></RoleRoute>, { role: 1 });
  expect(mounted).not.toHaveBeenCalled();
});

// Inside Layout, as web.route.js mounts it: Header fetches `me` and the answer decides.
describe("inside Layout (Header loads `me`)", () => {
  const ME = "GET /users/account/me/fetch/";
  let http;
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("shoonya_access_token", "t");
    setViewportWidth(1440);
  });
  afterEach(() => {
    if (http) http.restore();
    http = undefined;
    resetViewport();
  });

  const guarded = () => <Layout component={<RoleRoute roles={[5, 6]}><Admin /></RoleRoute>} />;
  const routes = (meRoute) => ({
    [ME]: meRoute,
    "GET /notifications/": { body: [] },
    "GET /notifications/?seen=False": { body: [] },
  });

  test("a reload of a guarded page waits for `me`, then shows the page", async () => {
    http = mockHttp(routes({ body: userForRole(5) }));
    renderWithProviders(guarded(), { preloadedState: { fetchLoggedInUserData: { data: [] } } });
    expect(await screen.findByRole("heading", { level: 1, name: "Admin page" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText("Not available for your role")).toBeNull();
  });

  test("a reload of a guarded page waits for `me`, then shows Not available for a role 1", async () => {
    http = mockHttp(routes({ body: userForRole(1) }));
    renderWithProviders(guarded(), { preloadedState: { fetchLoggedInUserData: { data: [] } } });
    expect(await screen.findByRole("heading", NOT_AVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText("Admin page")).toBeNull();
  });

  test("a failed me request keeps the loader and does not crash", async () => {
    http = mockHttp(routes({ status: 500, body: {} }));
    renderWithProviders(guarded(), { preloadedState: { fetchLoggedInUserData: { data: [] } } });
    await screen.findByRole("banner");
    await waitFor(() => expect(http.calls.some((c) => c.key === ME)).toBe(true));
    expect(screen.getByRole("status")).toHaveTextContent("Checking access");
    expect(screen.queryByText("Admin page")).toBeNull();
    expect(screen.queryByText("Not available for your role")).toBeNull();
  });
});
