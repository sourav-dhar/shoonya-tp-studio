import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { translate } from "../../../../config/localisation";
import Login from "./Login";

// After login, Login dispatches the logged-in-user fetch through axios. Keep it
// pending so the tests never touch the network and never trigger a redirect.
jest.mock("axios", () => ({ get: jest.fn() }));

// These tests characterise the login behaviour. They were written against the
// original login page; the form now lives in the landing page's login sheet, so
// each test first presses "Log in" to open it (a deliberate change), then
// asserts the same behaviour.
const openSheet = async (user) => {
  await user.click(screen.getByRole("button", { name: "Log in" }));
  return screen.findByRole("dialog");
};

describe("Login", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn();
    axios.get.mockReturnValue(new Promise(() => {}));
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders the email and password fields", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Login />);
    const dialog = await openSheet(user);

    expect(
      within(dialog).getByPlaceholderText(translate("enterEmailId"))
    ).toBeInTheDocument();
    expect(
      within(dialog).getByPlaceholderText(translate("enterPassword"))
    ).toBeInTheDocument();
  });

  it("posts the lowercased email to the login endpoint", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ access: "a", refresh: "r" }),
    });
    const user = userEvent.setup();
    renderWithProviders(<Login />);
    const dialog = await openSheet(user);

    await user.type(
      within(dialog).getByPlaceholderText(translate("enterEmailId")),
      "Test@Example.com"
    );
    await user.type(
      within(dialog).getByPlaceholderText(translate("enterPassword")),
      "pw"
    );
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));

    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url.endsWith("/users/auth/jwt/create")).toBe(true);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      email: "test@example.com",
      password: "pw",
    });
    expect(options.body).toBe('{"email":"test@example.com","password":"pw"}');
    expect(localStorage.getItem("shoonya_refresh_token")).toBe("r");
    expect(localStorage.getItem("email_id")).toBe("test@example.com");
  });

  it("shows the server message when login fails", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: "Invalid credentials" }),
    });
    const user = userEvent.setup();
    renderWithProviders(<Login />);
    const dialog = await openSheet(user);

    await user.type(
      within(dialog).getByPlaceholderText(translate("enterEmailId")),
      "test@example.com"
    );
    await user.type(
      within(dialog).getByPlaceholderText(translate("enterPassword")),
      "bad"
    );
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
  });
});
