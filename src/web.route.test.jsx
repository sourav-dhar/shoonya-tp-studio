// Characterization (P1, card 3a-1.2): an address the app does not know used to render an empty page, signed in or not
// (no catch-all route, no 404 page). 3a-3.2 added the 404 page and replaced the first two tests on purpose
// (`Characterization-change: D3 adds the 404 page`); the third is the control and is unchanged.
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import App from "./web.route";
import { makeStore } from "./redux/store/store";

// Several screens import "date-fns/esm", which Jest cannot parse (ES module syntax in node_modules). The CommonJS
// build has the same functions; nothing in these tests renders a date.
jest.mock("date-fns/esm", () => jest.requireActual("date-fns"));

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "#/no-such-page";
});

afterEach(() => {
  window.location.hash = "";
});

test("an unknown route renders Page not found", async () => {
  localStorage.setItem("shoonya_access_token", "t");
  const { container } = render(
    <Provider store={makeStore()}>
      <App />
    </Provider>
  );
  expect(container).not.toBeEmptyDOMElement();
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Go to your projects" })).toBeInTheDocument();
});

test("an unknown route signed out renders Page not found too", () => {
  render(
    <Provider store={makeStore()}>
      <App />
    </Provider>
  );
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to the start page" })).toBeInTheDocument();
});

test("a known route is not empty (the control for the two tests above)", () => {
  window.location.hash = "#/";
  const { container } = render(
    <Provider store={makeStore()}>
      <App />
    </Provider>
  );
  expect(container).not.toBeEmptyDOMElement();
});
