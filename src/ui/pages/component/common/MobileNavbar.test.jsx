// Characterization (P1, card 3a-1.2): what the mobile bar and drawer do today, at 390 px. Header builds the drawer's
// props (tabs, userSettings, appSettings, appInfo), so the tests render Header. 3a-3.1 (navigation table, D4) and 3a-4.2
// (mobile shell) change these on purpose, each with a `Characterization-change:` line.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Header from "./Header";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { setViewportWidth, resetViewport } from "../../../../test-utils/viewport";
import { userForRole } from "../../../../test-utils/users";

// The real component loads the transliteration library; what is pinned here is the drawer.
jest.mock("../../container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

const ME = "GET /users/account/me/fetch/";

const NOTIFICATIONS = (uid) => [
  { id: 11, title: "101-Kokborok QA review published", notification_type: "publish_project", on_click: "/projects/101", created_at: "2026-12-10T09:00:00Z", seen_json: null },
  { id: 12, title: "102-Added to project", notification_type: "add_member", on_click: "/projects/102", created_at: "2026-12-10T09:00:00Z", seen_json: { [uid]: false } },
  { id: 14, title: "104-Project updated", notification_type: "project_update", on_click: "/projects/104", created_at: "2026-12-08T09:00:00Z", seen_json: { [uid]: true } },
];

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
  setViewportWidth(390);
});

afterEach(() => {
  jest.restoreAllMocks();
  if (http) http.restore();
  http = undefined;
  resetViewport();
  delete document.documentElement.dataset.rtlTyping;
});

// useMediaQuery is false on the first render: wait for the mobile bar, then press its only button (the menu button is
// unnamed today; this finds it with MUI 4 or MUI 5 icons).
const openDrawer = async () => {
  const banner = await screen.findByRole("banner");
  await userEvent.click(within(banner).getByRole("button"));
  return screen.findByText("View Profile");
};

const settled = () => waitFor(() => expect(http.calls.some((c) => c.key === ME)).toBe(true));

test.each([
  [1, ["Projects", "Analytics"]],
  [2, ["Projects", "Analytics"]],
  [3, ["Projects", "Analytics"]],
  [4, ["Workspaces", "Projects", "Datasets", "Analytics"]],
  [5, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
  [6, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
])("mobile links per role (D4): role %i", async (role, names) => {
  http = shellHttp(userForRole(role));
  renderWithProviders(<Header />, { role });
  await openDrawer();
  const links = screen
    .getAllByRole("link")
    .map((link) => link.textContent)
    .filter((text) => !/View Profile/.test(text));
  expect(links).toEqual(names);
  await settled();
});

test("the drawer lists the profile, app and user items", async () => {
  const user = userForRole(4);
  http = shellHttp(user);
  renderWithProviders(<Header />, { role: 4 });
  await openDrawer();
  [
    "View Profile",
    "Shoonya (AI4Bharat) FAQ",
    "Notifications",
    "Transliteration",
    "Enable RTL-typing",
    "My Profile",
    "My Progress",
    "Change Password",
    "Logout",
  ].forEach((text) => expect(screen.getByText(text)).toBeInTheDocument());
  expect(screen.getByText(user.username)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /View Profile/ })).toHaveAttribute("href", `/profile/${user.id}`);
  await settled();
});

test("the brand is not a link at 390 (today)", async () => {
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1 });
  const banner = await screen.findByRole("banner");
  await waitFor(() => expect(within(banner).queryAllByRole("button")).toHaveLength(1));
  expect(within(banner).queryAllByRole("link")).toHaveLength(0);
  expect(within(banner).getByText("Shoonya")).toBeInTheDocument();
  await settled();
});

test("the desktop bar is not rendered at 390 (today)", async () => {
  http = shellHttp(userForRole(1));
  renderWithProviders(<Header />, { role: 1 });
  const banner = await screen.findByRole("banner");
  await waitFor(() => expect(within(banner).queryAllByRole("button")).toHaveLength(1));
  expect(screen.queryByRole("button", { name: "User Options" })).toBeNull();
  await settled();
});

test("a drawer link navigates and closes the drawer", async () => {
  http = shellHttp(userForRole(1));
  const { getLocation } = renderWithProviders(<Header />, { role: 1, route: "/analytics" });
  await openDrawer();
  await userEvent.click(screen.getByRole("link", { name: "Projects" }));
  expect(getLocation().pathname).toBe("/projects");
  await waitFor(() => expect(screen.queryByText("View Profile")).toBeNull());
  await settled();
});

test("the user items navigate (My Profile, My Progress, Change Password)", async () => {
  const user = userForRole(1);
  http = shellHttp(user);
  const { getLocation } = renderWithProviders(<Header />, { role: 1 });
  for (const [name, expected] of [
    ["My Profile", `/profile/${user.id}`],
    ["My Progress", `/progress/${user.id}`],
    ["Change Password", "/Change-Password"],
  ]) {
    await openDrawer();
    await userEvent.click(screen.getByText(name));
    expect(getLocation().pathname).toBe(expected);
    await waitFor(() => expect(screen.queryByText("View Profile")).toBeNull());
  }
  await settled();
});

test("help opens the AI4Bharat FAQ in a new window", async () => {
  http = shellHttp(userForRole(1));
  jest.spyOn(window, "open").mockImplementation(() => null);
  renderWithProviders(<Header />, { role: 1 });
  await openDrawer();
  await userEvent.click(screen.getByText("Shoonya (AI4Bharat) FAQ"));
  expect(window.open).toHaveBeenCalledWith("https://github.com/AI4Bharat/Shoonya/wiki/Shoonya-FAQ", "_blank");
  await settled();
});

test("Notifications in the drawer closes it and opens the list of notifications", async () => {
  const user = userForRole(1);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 1 });
  await openDrawer();
  await userEvent.click(screen.getByText("Notifications"));
  expect(await screen.findByText("101-Kokborok QA review published")).toBeInTheDocument();
  expect(screen.getByText("102-Added to project")).toBeInTheDocument();
  expect(screen.getByText("104-Project updated")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText("View Profile")).toBeNull());
});

test("marking one notification read at 390 patches changeState with its id", async () => {
  const user = userForRole(1);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 1 });
  await openDrawer();
  await userEvent.click(screen.getByText("Notifications"));
  await screen.findByText("101-Kokborok QA review published");
  // one button per unread notification (11 and 12)
  const buttons = await screen.findAllByRole("button", { name: "Mark as read" });
  expect(buttons).toHaveLength(2);
  await userEvent.click(buttons[0]);
  await waitFor(() => expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
  expect(http.calls.find((c) => c.method === "PATCH").body).toEqual({ notif_id: 11 });
});

const openNotifications = async () => {
  await openDrawer();
  await userEvent.click(screen.getByText("Notifications"));
};

test("the Unread tab at 390 lists only the unread notifications", async () => {
  const user = userForRole(1);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  renderWithProviders(<Header />, { role: 1 });
  await openNotifications();
  await screen.findByText("104-Project updated");
  await userEvent.click(screen.getByRole("tab", { name: "Unread" }));
  await waitFor(() => expect(screen.queryByText("104-Project updated")).toBeNull());
  expect(screen.getByText("101-Kokborok QA review published")).toBeInTheDocument();
  expect(screen.getByText("102-Added to project")).toBeInTheDocument();
});

test("a notification card at 390 opens the address it carries", async () => {
  const user = userForRole(1);
  http = shellHttp(user, NOTIFICATIONS(user.id));
  const { getLocation } = renderWithProviders(<Header />, { role: 1, route: "/analytics" });
  await openNotifications();
  await userEvent.click(await screen.findByText("102-Added to project"));
  expect(getLocation().pathname).toBe("/projects/102");
  await waitFor(() => expect(http.calls.some((c) => c.key === ME)).toBe(true));
});

test("no notifications at 390: both tabs say so", async () => {
  http = shellHttp(userForRole(1), []);
  renderWithProviders(<Header />, { role: 1 });
  await openNotifications();
  expect(await screen.findByText("No notifications available")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "Unread" }));
  expect(await screen.findByText("No unread notifications")).toBeInTheDocument();
});

test("a failed notifications request at 390 shows the empty list", async () => {
  http = mockHttp({
    [ME]: { body: userForRole(1) },
    "GET /notifications/": { status: 500, body: {} },
  });
  renderWithProviders(<Header />, { role: 1 });
  await openNotifications();
  expect(await screen.findByText("No notifications available")).toBeInTheDocument();
});

test("a notification without a title or message shows the fallbacks at 390", async () => {
  const user = userForRole(1);
  http = shellHttp(user, [
    { id: 30, notification_type: "task_update", on_click: "/projects/1", created_at: "2026-12-10T09:00:00Z", seen_json: { [user.id]: true } },
  ]);
  renderWithProviders(<Header />, { role: 1 });
  await openNotifications();
  expect(await screen.findByText("Notification")).toBeInTheDocument();
  expect(screen.getByText("No message content")).toBeInTheDocument();
  // seen: no "Mark as read" button
  expect(screen.queryByRole("button", { name: "Mark as read" })).toBeNull();
});

test("Logout in the drawer clears storage and returns to the start page", async () => {
  http = shellHttp(userForRole(1));
  const { store, getLocation } = renderWithProviders(<Header />, { role: 1, route: "/projects", path: "/projects" });
  await openDrawer();
  localStorage.setItem("rtl", "true");
  await userEvent.click(screen.getByText("Logout"));
  expect(localStorage.length).toBe(0);
  expect(getLocation().pathname).toBe("/");
  expect(store.getState().fetchLoggedInUserData.data).toEqual([]);
});

test("an unread notification without a title or message shows the fallbacks in the Unread tab", async () => {
  const user = userForRole(1);
  http = shellHttp(user, [
    { id: 31, notification_type: "task_update", on_click: "/projects/1", created_at: "2026-12-10T09:00:00Z", seen_json: null },
  ]);
  renderWithProviders(<Header />, { role: 1 });
  await openNotifications();
  await screen.findByText("Notification");
  await userEvent.click(screen.getByRole("tab", { name: "Unread" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: "Mark as read" })).toHaveLength(1));
  expect(screen.getByText("Notification")).toBeInTheDocument();
  expect(screen.getByText("No message content")).toBeInTheDocument();
});

// Nothing is rehydrated (K-44): after a hard reload, or when `me` fails, the store's user stays `[]`. The drawer keeps the
// two links it always showed in that state, so a phone user is never left without navigation (the desktop bar stays empty).
const meFails = () =>
  mockHttp({
    [ME]: { status: 500, body: {} },
    "GET /notifications/": { body: [] },
  });

test("the drawer lists Projects and Analytics while the role is unknown (me fails)", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  http = meFails();
  const { store } = renderWithProviders(<Header />);
  await openDrawer();
  await settled();
  expect(store.getState().fetchLoggedInUserData.data).toEqual([]);
  const links = screen
    .getAllByRole("link")
    .map((link) => link.textContent)
    .filter((text) => !/View Profile/.test(text));
  expect(links).toEqual(["Projects", "Analytics"]);
  expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("href", "/projects");
  expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("href", "/analytics");
});
