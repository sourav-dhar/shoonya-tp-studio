// Characterization (P1, card 3a-1.2): what the desktop Header does today, at 1440 px, per role. These tests describe
// the code as it is, including its quirks; the cards that change the shell (3a-3, 3a-3b, 3a-4) change the tests they
// replace on purpose, each with a `Characterization-change:` line.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Header from "./Header";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { setViewportWidth, resetViewport } from "../../../../test-utils/viewport";
import { userForRole } from "../../../../test-utils/users";

// The real component loads the transliteration library; what is pinned here is Header's behaviour around it.
jest.mock("../../container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

// The style element Header writes into <head> when the RTL box changes (the page keeps it for the rest of the test file).
const RTL_STYLE = /input, textarea \{\s*direction: rtl;\s*unicode-bidi: isolate/;
const LTR_STYLE = /input, textarea \{\s*direction: ltr;\s*unicode-bidi: plaintext/;

const ME = "GET /users/account/me/fetch/";

const NOTIFICATIONS = (uid) => [
  { id: 11, title: "101-Kokborok QA review published", notification_type: "publish_project", on_click: "/projects/101", created_at: "2026-12-10T09:00:00Z", seen_json: null },
  { id: 12, title: "102-Added to project", notification_type: "add_member", on_click: "/projects/102", created_at: "2026-12-10T09:00:00Z", seen_json: { [uid]: false } },
  { id: 13, title: "103-Added to project", notification_type: "add_member", on_click: "/projects/103", created_at: "2026-12-09T09:00:00Z", seen_json: {} },
  { id: 14, title: "104-Project updated", notification_type: "project_update", on_click: "/projects/104", created_at: "2026-12-08T09:00:00Z", seen_json: { [uid]: true } },
  { id: 15, title: "105-Task updated", notification_type: "task_update", on_click: "/projects/105", created_at: "2026-12-07T09:00:00Z", seen_json: { [uid]: true } },
];

// Header refetches `me` on mount and the answer replaces the store's user: every shell test routes it to the same user.
const shellHttp = (user, notifications = []) =>
  mockHttp({
    [ME]: { body: user },
    "GET /notifications/": { body: notifications },
    "GET /notifications/?seen=False": { body: notifications.filter((n) => !n.seen_json?.[user.id]) },
    "PATCH /notifications/changeState": { body: { message: "ok" } },
  });

let http;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
  setViewportWidth(1440);
});

afterEach(() => {
  jest.restoreAllMocks();
  if (http) http.restore();
  http = undefined;
  resetViewport();
  delete document.documentElement.dataset.rtlTyping;
});

const open = async (name) => userEvent.click(await screen.findByRole("button", { name }));
const meCalls = () => http.calls.filter((c) => c.key === ME);
// the bar's links without the brand (the brand is a link since the fix in 3a-3.1)
const navLinks = (banner) => within(banner).queryAllByRole("link").filter((link) => link.textContent !== "Shoonya");

test("Header renders at 1440 without a crash", async () => {
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />, { role: 5 });
  expect(await screen.findByRole("banner")).toBeInTheDocument();
  await waitFor(() => expect(meCalls().length).toBeGreaterThan(0));
});

test("the store keeps the role user after Header refetches me", async () => {
  const user = userForRole(4);
  http = shellHttp(user);
  const { store } = renderWithProviders(<Header />, { role: 4 });
  await waitFor(() => expect(meCalls().length).toBe(1));
  await waitFor(() => expect(http.calls.some((c) => c.key === "GET /notifications/")).toBe(true));
  expect(store.getState().fetchLoggedInUserData.data.id).toBe(user.id);
  expect(store.getState().fetchLoggedInUserData.data.role).toBe(user.role);
});

test.each([
  [1, ["Projects", "Analytics"]],
  [2, ["Projects", "Analytics"]],
  [3, ["Projects", "Analytics"]],
  [4, ["Workspaces", "Projects", "Datasets", "Analytics"]],
  [5, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
  [6, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
])("desktop links per role (D4): role %i", async (role, names) => {
  http = shellHttp(userForRole(role));
  renderWithProviders(<Header />, { role });
  const banner = await screen.findByRole("banner");
  await waitFor(() =>
    expect(navLinks(banner).map((link) => link.textContent)).toEqual(names)
  );
});

test("the link of the page being shown is highlighted, the others are not (today)", async () => {
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1, route: "/analytics" });
  const banner = await screen.findByRole("banner");
  const analytics = within(banner).getByRole("link", { name: "Analytics" });
  const projects = within(banner).getByRole("link", { name: "Projects" });
  expect(analytics).toHaveAttribute("aria-current", "page");
  expect(analytics.className).toMatch(/highlightedMenu/);
  expect(projects).not.toHaveAttribute("aria-current");
  expect(projects.className).toMatch(/headerMenu/);
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("before me has answered the bar shows no links (today)", async () => {
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />); // no role: the store's user is still `[]`
  const banner = screen.getByRole("banner");
  expect(navLinks(banner)).toHaveLength(0);
  await waitFor(() => expect(meCalls().length).toBe(1));
  await waitFor(() => expect(navLinks(banner).length).toBeGreaterThan(0));
});

test("the desktop links point at today's routes", async () => {
  http = shellHttp(userForRole(6));
  renderWithProviders(<Header />, { role: 6 });
  const banner = await screen.findByRole("banner");
  const hrefs = Object.fromEntries(navLinks(banner).map((link) => [link.textContent, link.getAttribute("href")]));
  expect(hrefs).toEqual({
    Organization: `/my-organization/${userForRole(6).organization.id}`,
    Projects: "/projects",
    Datasets: "/datasets",
    Analytics: "/analytics",
    Admin: "/admin",
  });
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("the brand is a link and a click goes to the projects", async () => {
  http = shellHttp(userForRole(1));
  const { getLocation } = renderWithProviders(<Header />, { role: 1, route: "/analytics" });
  const banner = await screen.findByRole("banner");
  expect(within(banner).getByRole("link", { name: /shoonya/i })).toBeInTheDocument();
  await userEvent.click(within(banner).getByText("Shoonya"));
  expect(getLocation().pathname).toBe("/projects");
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("the brand is a real link to the projects", async () => {
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />, { role: 5 });
  const banner = await screen.findByRole("banner");
  // MemoryRouter hrefs carry no "#"; the HashRouter of the app turns this into #/projects
  expect(within(banner).getByRole("link", { name: /Shoonya/ })).toHaveAttribute("href", "/projects");
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("the organisation link uses the user's organisation, and is left out without one (D4)", async () => {
  http = shellHttp(userForRole(5));
  const { unmount } = renderWithProviders(<Header />, { role: 5 });
  let banner = await screen.findByRole("banner");
  expect(within(banner).getByRole("link", { name: "Organization" })).toHaveAttribute(
    "href",
    `/my-organization/${userForRole(5).organization.id}`
  );
  await waitFor(() => expect(meCalls().length).toBe(1));
  unmount();
  http.restore();

  // the signed-in answer of `me` replaces the store's user, so a user without an organisation is answered by `me` too
  http = shellHttp({ ...userForRole(5), organization: null });
  renderWithProviders(<Header />, { role: 5, user: { organization: null } });
  banner = await screen.findByRole("banner");
  expect(within(banner).queryByRole("link", { name: "Organization" })).toBeNull();
  expect(within(banner).getByRole("link", { name: "Projects" })).toBeInTheDocument();
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("the user menu lists profile, progress, password and logout", async () => {
  const user = userForRole(4);
  http = shellHttp(user);
  renderWithProviders(<Header />, { role: 4 });
  await open("User Options");
  const items = await screen.findAllByRole("menuitem");
  expect(items.map((item) => item.textContent)).toEqual(["My Profile", "My Progress", "Change Password", "Logout"]);
  expect(screen.getByText("Signed in as")).toBeInTheDocument();
  expect(screen.getByText(user.last_name)).toBeInTheDocument();
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test.each([
  ["My Profile", (user) => `/profile/${user.id}`],
  ["My Progress", (user) => `/progress/${user.id}`],
  ["Change Password", () => "/Change-Password"],
])("the user menu item %s navigates (it is a menu item with a handler, not a link)", async (name, expected) => {
  const user = userForRole(4);
  http = shellHttp(user);
  const { getLocation } = renderWithProviders(<Header />, { role: 4 });
  await open("User Options");
  await userEvent.click(await screen.findByRole("menuitem", { name }));
  expect(getLocation().pathname).toBe(expected(user));
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("logout clears storage and returns to the start page", async () => {
  http = shellHttp(userForRole(1));
  const { store, getLocation } = renderWithProviders(<Header />, { role: 1, route: "/projects", path: "/projects" });
  await waitFor(() => expect(meCalls().length).toBe(1));
  await waitFor(() => expect(http.calls.some((c) => c.key === "GET /notifications/")).toBe(true));
  localStorage.setItem("rtl", "true");
  await open("User Options");
  await userEvent.click(await screen.findByRole("menuitem", { name: "Logout" }));
  expect(localStorage.length).toBe(0);
  expect(getLocation().pathname).toBe("/");
  expect(store.getState().fetchLoggedInUserData.data).toEqual([]);
});

test("the RTL setting writes storage, the data attribute and the event", async () => {
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1 });
  await waitFor(() => expect(meCalls().length).toBe(1));
  expect(document.documentElement.dataset.rtlTyping).toBe("false"); // written once on mount
  let events = 0;
  const count = () => {
    events += 1;
  };
  window.addEventListener("rtltypingchange", count);
  try {
    await open("Settings");
    const box = await screen.findByRole("checkbox", { name: "Enable RTL-typing" });
    await userEvent.click(box);
    expect(localStorage.getItem("rtl")).toBe("true");
    expect(document.documentElement.dataset.rtlTyping).toBe("true");
    expect(events).toBe(1);
    expect(document.head.textContent).toMatch(RTL_STYLE);
    expect(document.head.textContent).not.toMatch(LTR_STYLE);
    await userEvent.click(box);
    expect(localStorage.getItem("rtl")).toBe("false");
    expect(document.documentElement.dataset.rtlTyping).toBe("false");
    expect(events).toBe(2);
    expect(document.head.textContent).toMatch(LTR_STYLE);
    expect(document.head.textContent).not.toMatch(RTL_STYLE);
  } finally {
    window.removeEventListener("rtltypingchange", count);
  }
});

test("Escape closes the transliteration modal", async () => {
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1 });
  await open("Settings");
  await userEvent.click(await screen.findByRole("menuitem", { name: "Transliteration" }));
  expect(await screen.findByText("Transliteration panel")).toBeInTheDocument();
  fireEvent.keyDown(window, { code: "Escape" });
  await waitFor(() => expect(screen.queryByText("Transliteration panel")).toBeNull());
});

test("clicking outside the transliteration dialog closes it", async () => {
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />, { role: 5 });
  await open("Settings");
  await userEvent.click(await screen.findByRole("menuitem", { name: "Transliteration" }));
  expect(await screen.findByText("Transliteration panel")).toBeInTheDocument();
  // MUI renders the backdrop as an unnamed, aria-hidden div, so there is no role or text to find it by; the closed
  // menus are kept mounted and own backdrops too, so the one of this dialog is found from the panel inside it
  // eslint-disable-next-line testing-library/no-node-access
  const dialogRoot = screen.getByText("Transliteration panel").closest('[role="presentation"]');
  // eslint-disable-next-line testing-library/no-node-access
  fireEvent.click(dialogRoot.querySelector(".MuiBackdrop-root"));
  await waitFor(() => expect(screen.queryByText("Transliteration panel")).toBeNull());
});

test("the menus render without a duplicate-key warning", async () => {
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />, { role: 5 });
  await screen.findByRole("banner");
  await waitFor(() => expect(meCalls().length).toBe(1));
  // the menus are keepMounted: the warning fires on render, not when a menu opens
  expect(spy.mock.calls.flat().join(" ")).not.toMatch(/same key/);
});

test("help opens the AI4Bharat FAQ in a new window", async () => {
  http = shellHttp(userForRole(1));
  jest.spyOn(window, "open").mockImplementation(() => null);
  renderWithProviders(<Header />, { role: 1 });
  await open("help");
  await userEvent.click(await screen.findByRole("menuitem", { name: "Shoonya (AI4Bharat) FAQ" }));
  expect(window.open).toHaveBeenCalledWith("https://github.com/AI4Bharat/Shoonya/wiki/Shoonya-FAQ", "_blank");
});

test("the unread count is shown", async () => {
  const user = userForRole(4);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 4 });
  const bell = await screen.findByRole("button", { name: "Notifications" });
  expect(await within(bell).findByText("3")).toBeInTheDocument();
});

test("marking one read patches changeState", async () => {
  const user = userForRole(4);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  // the first "More" is mark-all in the header of the panel, then one per unread notification (11, 12, 13)
  const more = await screen.findAllByRole("button", { name: "More" });
  expect(more).toHaveLength(4);
  await userEvent.click(more[1]);
  await waitFor(() => expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
  const patch = http.calls.find((c) => c.method === "PATCH");
  expect(patch.via).toBe("axios");
  expect(patch.url).toMatch(/\/notifications\/changeState$/);
  expect(patch.body).toEqual({ notif_id: 11 });
});

test("marking all read sends every listed id, read or not", async () => {
  const user = userForRole(4);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  const more = await screen.findAllByRole("button", { name: "More" });
  await userEvent.click(more[0]);
  await waitFor(() => expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
  expect(http.calls.find((c) => c.method === "PATCH").body).toEqual({ notif_id: [11, 12, 13, 14, 15] });
});

test("the Unread tab asks for seen=False", async () => {
  const user = userForRole(4);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  await userEvent.click(await screen.findByRole("tab", { name: "Unread" }));
  await waitFor(() =>
    expect(http.calls.some((c) => c.via === "fetch" && c.key === "GET /notifications/?seen=False")).toBe(true)
  );
});

test("the notification panel links each notification to the address it carries", async () => {
  const user = userForRole(4);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  const link = (await screen.findByText("ID: 101")).closest("a"); // eslint-disable-line testing-library/no-node-access
  expect(link).toHaveAttribute("href", "/projects/101");
  expect(screen.getByText("TITLE: publish_project")).toBeInTheDocument();
  expect(screen.getAllByText("Sent on: Dec 10, 2026")).toHaveLength(2); // notifications 11 and 12
});

test("no notifications: the panel says so", async () => {
  http = shellHttp(userForRole(4), []);
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  expect(await screen.findByText("No notifications found")).toBeInTheDocument();
  await waitFor(() => expect(http.calls.some((c) => c.key === "GET /notifications/")).toBe(true));
});

test("a failed notifications request leaves the panel empty and the bar working", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  http = mockHttp({
    [ME]: { body: userForRole(4) },
    "GET /notifications/": { status: 500, body: {} },
  });
  renderWithProviders(<Header />, { role: 4 });
  await open("Notifications");
  expect(await screen.findByText("No notifications found")).toBeInTheDocument();
  expect(console.error).toHaveBeenCalledWith("Error fetching notifications:", 500, "");
});

test("the profile photo is the avatar of the user menu button", async () => {
  const user = { ...userForRole(4), profile_photo: "https://photos.example.invalid/me.png" };
  http = shellHttp(user);
  renderWithProviders(<Header />, { role: 4 });
  const button = await screen.findByRole("button", { name: "User Options" });
  expect(await within(button).findByRole("img", { name: "user_profile_pic" })).toHaveAttribute(
    "src",
    "https://photos.example.invalid/me.png"
  );
});

test("the audio task page gives the bar's container its own class (today)", async () => {
  http = shellHttp(userForRole(1));
  const { unmount } = renderWithProviders(<Header />, { role: 1, route: "/projects/1/AudioTranscriptionLandingPage/7" });
  // eslint-disable-next-line testing-library/no-node-access
  expect((await screen.findByRole("banner")).parentElement.className).toMatch(/AudioparentContainers/);
  await waitFor(() => expect(meCalls().length).toBe(1));
  unmount();
  http.restore();
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1, route: "/projects" });
  // eslint-disable-next-line testing-library/no-node-access
  expect((await screen.findByRole("banner")).parentElement.className).not.toMatch(/AudioparentContainers/);
  await waitFor(() => expect(meCalls().length).toBe(1));
});

test("the desktop bar stays empty while the role is unknown (me fails)", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  http = mockHttp({
    [ME]: { status: 500, body: {} },
    "GET /notifications/": { body: [] },
  });
  const { store } = renderWithProviders(<Header />);
  const banner = await screen.findByRole("banner");
  await waitFor(() => expect(meCalls().length).toBe(1));
  expect(store.getState().fetchLoggedInUserData.data).toEqual([]);
  expect(navLinks(banner)).toHaveLength(0);
});

test("the brand link is named Shoonya, not logo Shoonya", async () => {
  http = shellHttp(userForRole(5));
  renderWithProviders(<Header />, { role: 5 });
  const banner = await screen.findByRole("banner");
  // the text beside the logo names the link; the logo image is decoration
  expect(within(banner).getByRole("link", { name: "Shoonya" })).toHaveAttribute("href", "/projects");
  await waitFor(() => expect(meCalls().length).toBe(1));
});
