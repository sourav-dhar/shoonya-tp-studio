// Characterization (P1, card 3a-1.2): an address the app does not know renders an empty page, signed in or not (there
// is no catch-all route and no 404 page). 3a-3.2 adds the 404 page and replaces these two tests on purpose
// (`Characterization-change: D3 adds the 404 page`).
import { render } from "@testing-library/react";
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

test("an unknown route renders an empty page (today)", () => {
  localStorage.setItem("shoonya_access_token", "t");
  const { container } = render(
    <Provider store={makeStore()}>
      <App />
    </Provider>
  );
  expect(container).toBeEmptyDOMElement();
});

test("an unknown route signed out is empty too (today)", () => {
  const { container } = render(
    <Provider store={makeStore()}>
      <App />
    </Provider>
  );
  expect(container).toBeEmptyDOMElement();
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
