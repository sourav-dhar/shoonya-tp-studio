/* eslint-disable testing-library/no-node-access -- the only node access is reading the SVG path of a button's icon: a glyph has no accessible-role equivalent */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { userForRole } from "../../../../test-utils/users";
import MobileNavbar from "./MobileNavbar";

// MUI 4 and MUI 5 write the same Material glyph with different path command letters: pin the coordinates only.
const coords = (el) => el.querySelector("svg path").getAttribute("d").match(/-?\d*\.?\d+/g).join(" ");
const MENU = "3 18 18 -2 3 2 0 -5 18 -2 3 2 0 -7 2 18 6 3";
const CLOSE = "19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12";
const closeButton = () =>
  screen.queryAllByRole("button").find((b) => b.querySelector("svg path") && coords(b) === CLOSE);

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({}, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

test("the menu button shows the menu glyph and opens the drawer; its close button shows the close glyph and closes it", async () => {
  renderWithProviders(
    <MobileNavbar tabs={[]} userSettings={[]} appSettings={[]} appInfo={[]} loggedInUserData={userForRole(5)} />,
    { role: 5 }
  );
  const menu = within(screen.getByRole("banner")).getByRole("button");
  expect(coords(menu)).toBe(MENU);
  expect(closeButton()).toBeUndefined();
  await userEvent.click(menu);
  await waitFor(() => expect(closeButton()).toBeDefined());
  await userEvent.click(closeButton());
  await waitFor(() => expect(closeButton()).toBeUndefined());
});
