// 3a-3.2: Layout puts the page inside the error boundary, keyed by the address (D3). A page that throws leaves the
// header usable, and following a header link shows the next page.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Routes, Route, useLocation } from "react-router-dom";
import Layout from "./Layout";
import renderWithProviders from "../test-utils/renderWithProviders";
import { mockHttp } from "../test-utils/http";
import { setViewportWidth, resetViewport } from "../test-utils/viewport";
import { userForRole } from "../test-utils/users";

jest.mock("./pages/container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

// Throws on /workspaces, renders on every other address; `brokenProjects.on` makes /projects throw too.
const brokenProjects = { on: false };
const Page = () => {
  const { pathname } = useLocation();
  if (pathname === "/workspaces" || (brokenProjects.on && pathname === "/projects")) throw new Error("a page broke");
  return <p>page at {pathname}</p>;
};

let http;
let consoleError;
beforeEach(() => {
  brokenProjects.on = false;
  localStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
  setViewportWidth(1440);
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  http = mockHttp({
    "GET /users/account/me/fetch/": { body: userForRole(4) },
    "GET /notifications/": { body: [] },
    "GET /notifications/?seen=False": { body: [] },
  });
});
afterEach(() => {
  http.restore();
  consoleError.mockRestore();
  resetViewport();
});

const app = () => (
  <Routes>
    <Route path="*" element={<Layout component={<Page />} />} />
  </Routes>
);

test("a page that throws shows Something went wrong and the header stays; a header link recovers", async () => {
  renderWithProviders(app(), { role: 4, route: "/workspaces" });
  expect(await screen.findByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
  const banner = await screen.findByRole("banner");
  expect(banner).toBeInTheDocument();
  expect(consoleError.mock.calls.some((call) => call[0] === "AppErrorBoundary")).toBe(true);

  await userEvent.click(await screen.findByRole("link", { name: "Projects" }));
  expect(await screen.findByText("page at /projects")).toBeInTheDocument();
  expect(screen.queryByText("Something went wrong")).toBeNull();
});

test("the page's message and stack are not shown", async () => {
  renderWithProviders(app(), { role: 4, route: "/workspaces" });
  await screen.findByRole("heading", { level: 1, name: "Something went wrong" });
  expect(document.body.textContent).not.toMatch(/a page broke|at Page/);
});

// "Go to your projects" is a link to the address the person is already on when /projects itself threw: the pathname
// does not change, the navigation does (a new location key), and that is what clears the error.
test("Go to your projects recovers when /projects itself threw", async () => {
  brokenProjects.on = true;
  renderWithProviders(app(), { role: 4, route: "/projects" });
  expect(await screen.findByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
  brokenProjects.on = false; // the cause is gone (a failed request now answers)
  await userEvent.click(screen.getByRole("link", { name: "Go to your projects" }));
  expect(await screen.findByText("page at /projects")).toBeInTheDocument();
  expect(screen.queryByText("Something went wrong")).toBeNull();
});
