// Characterization (P1, card 3a-1.2): what Layout does today around the page it frames: a lazily loaded Header, the
// optional back button, the RTL style it adds on mount. 3a-3b.1 (layout frame) changes these on purpose, each with a
// `Characterization-change:` line.
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Layout from "./Layout";
import renderWithProviders from "../test-utils/renderWithProviders";
import { mockHttp } from "../test-utils/http";
import { setViewportWidth, resetViewport } from "../test-utils/viewport";
import { userForRole } from "../test-utils/users";

// The real component loads the transliteration library; Layout's behaviour is what is pinned.
jest.mock("./pages/container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

const ME = "GET /users/account/me/fetch/";

const shellHttp = (user) =>
  mockHttp({
    [ME]: { body: user },
    "GET /notifications/": { body: [] },
    "GET /notifications/?seen=False": { body: [] },
  });

let http;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
  setViewportWidth(1440);
  http = shellHttp(userForRole(5));
});

afterEach(() => {
  if (http) http.restore();
  http = undefined;
  resetViewport();
  delete document.documentElement.dataset.rtlTyping;
});

const settled = () => waitFor(() => expect(http.calls.some((c) => c.key === ME)).toBe(true));

test("the page renders below a lazily loaded header", async () => {
  renderWithProviders(<Layout component={<p>page body</p>} />, { role: 5 });
  expect(await screen.findByRole("banner", {}, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.getByText("page body")).toBeInTheDocument();
  await settled();
});

test("there is no back button unless Backbutton is set", async () => {
  renderWithProviders(<Layout component={<p>page body</p>} />, { role: 5 });
  await screen.findByRole("banner", {}, { timeout: 5000 });
  expect(screen.queryByRole("button", { name: "Back To Previous Page" })).toBeNull();
  await settled();
});

test("back goes to backPressNavigationPath", async () => {
  const { getLocation } = renderWithProviders(
    <Layout Backbutton backPressNavigationPath="/projects" component={<p>page body</p>} />,
    { role: 5, route: "/workspaces/1", path: "/workspaces/:id" }
  );
  await userEvent.click(await screen.findByRole("button", { name: "Back To Previous Page" }));
  expect(getLocation().pathname).toBe("/projects");
  await settled();
});

test("back without a path goes back one step", async () => {
  const { getLocation } = renderWithProviders(<Layout Backbutton component={<p>page body</p>} />, {
    role: 5,
    route: ["/projects", "/workspaces/1"],
    path: "/workspaces/:id",
  });
  await userEvent.click(await screen.findByRole("button", { name: "Back To Previous Page" }));
  expect(getLocation().pathname).toBe("/projects");
  await settled();
});

test("RTL typing in storage adds a style for inputs when Layout mounts", async () => {
  localStorage.setItem("rtl", "true");
  renderWithProviders(<Layout component={<p>page body</p>} />, { role: 5 });
  await screen.findByRole("banner", {}, { timeout: 5000 });
  expect(document.head.textContent).toContain("input, textarea { direction: RTL; }");
  await settled();
});
