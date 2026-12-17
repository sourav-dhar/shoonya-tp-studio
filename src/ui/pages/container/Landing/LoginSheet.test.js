/* eslint-disable testing-library/no-node-access -- structural assertions (DOM attributes and shared markup) have no accessible-role equivalent */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import store from "../../../../redux/store/store";
import constants from "../../../../redux/constants";
import { translate } from "../../../../config/localisation";
import LoginSheet from "./LoginSheet";

// After login the sheet dispatches the logged-in-user fetch through axios. Keep
// it pending so the tests never touch the network.
jest.mock("axios", () => ({ get: jest.fn() }));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

const CONNECTION_MESSAGE =
  "Could not reach the server. Check your connection and try again.";
const FALLBACK_MESSAGE = "Could not sign in. Check your details and try again.";

const okResponse = () => ({
  ok: true,
  json: async () => ({ access: "a", refresh: "r" }),
});

const renderSheet = (props = {}) =>
  renderWithProviders(<LoginSheet open onClose={() => {}} {...props} />);

// Fills the fields and presses the submit button, returning the dialog.
const fillAndSubmit = async (user, email, password) => {
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByLabelText("Email"), email);
  await user.type(within(dialog).getByLabelText("Password"), password);
  await user.click(within(dialog).getByRole("button", { name: "Log in" }));
  return dialog;
};

describe("LoginSheet", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn();
    axios.get.mockReturnValue(new Promise(() => {}));
    mockNavigate.mockClear();
    store.dispatch({ type: constants.GET_LOGGED_IN_USER_DATA, payload: [] });
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("is a right-hand dialog titled Log in with labelled fields", () => {
    renderSheet();

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Log in" })
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Email")).toHaveAttribute(
      "placeholder",
      translate("enterEmailId")
    );
    expect(within(dialog).getByLabelText("Password")).toHaveAttribute(
      "placeholder",
      translate("enterPassword")
    );
    expect(
      within(dialog).getByRole("button", { name: "Log in" })
    ).toHaveAttribute("type", "submit");
    expect(document.querySelector(".MuiDrawer-paperAnchorRight")).not.toBeNull();
  });

  it("puts focus in the Email field when the sheet opens", () => {
    renderSheet();

    expect(
      within(screen.getByRole("dialog")).getByLabelText("Email")
    ).toHaveFocus();
  });

  it("renders nothing while closed", () => {
    renderSheet({ open: false });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("submits trimmed lowercase email", async () => {
    global.fetch.mockResolvedValue(okResponse());
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "  Test@Example.com ", "pw");

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    const [url, options] = global.fetch.mock.calls[0];
    expect(url.endsWith("/users/auth/jwt/create")).toBe(true);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      email: "test@example.com",
      password: "pw",
    });
  });

  it("stores tokens on success and fetches the logged-in user", async () => {
    global.fetch.mockResolvedValue(okResponse());
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "Test@Example.com", "pw");

    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
    expect(localStorage.getItem("shoonya_refresh_token")).toBe("r");
    expect(localStorage.getItem("email_id")).toBe("test@example.com");
    expect(localStorage.getItem("userCustomTranscriptionSettings")).toBe("{}");
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    expect(axios.get.mock.calls[0][0]).toMatch(/\/me\/fetch\/$/);
  });

  it("navigates to /projects once the logged-in user is loaded", async () => {
    global.fetch.mockResolvedValue(okResponse());
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "test@example.com", "pw");
    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
    expect(mockNavigate).not.toHaveBeenCalled();

    act(() => {
      store.dispatch({
        type: constants.GET_LOGGED_IN_USER_DATA,
        payload: { id: 1, role: 1 },
      });
    });

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/projects"));
  });

  it("shows the server message on failure", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: "Invalid credentials" }),
    });
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "test@example.com", "bad");

    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
    expect(localStorage.getItem("shoonya_access_token")).toBeNull();
  });

  it("keeps the message and colour of the alert while the snackbar closes", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: "Invalid credentials" }),
    });
    const user = userEvent.setup();
    renderSheet();
    await fillAndSubmit(user, "test@example.com", "bad");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid credentials");

    await user.click(within(alert).getByRole("button", { name: "Close" }));

    // During the exit transition the alert still shows the same error, not an
    // empty green box.
    const closing = screen.getByRole("alert");
    expect(closing).toHaveTextContent("Invalid credentials");
    expect(closing.className).toMatch(/filledError/);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows a fallback when the response has no message", async () => {
    global.fetch.mockResolvedValue({ ok: false, json: async () => ({}) });
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "test@example.com", "bad");

    expect(await screen.findByText(FALLBACK_MESSAGE)).toBeInTheDocument();
  });

  it.each([
    [
      "an unreadable body",
      {
        ok: true,
        json: async () => {
          throw new SyntaxError("x");
        },
      },
    ],
    ["no tokens", { ok: true, json: async () => ({}) }],
    [
      "no refresh token",
      { ok: true, json: async () => ({ access: "a" }) },
    ],
  ])(
    "treats a 2xx with %s as a failed sign-in and stores nothing",
    async (_name, response) => {
      global.fetch.mockResolvedValue(response);
      const user = userEvent.setup();
      renderSheet();

      await fillAndSubmit(user, "test@example.com", "pw");

      expect(await screen.findByText(FALLBACK_MESSAGE)).toBeInTheDocument();
      [
        "shoonya_access_token",
        "shoonya_refresh_token",
        "email_id",
        "userCustomTranscriptionSettings",
      ].forEach((key) => expect(localStorage.getItem(key)).toBeNull());
      expect(axios.get).not.toHaveBeenCalled();
    }
  );

  it("shows a connection message when fetch rejects", async () => {
    global.fetch.mockRejectedValue(new Error("x"));
    const user = userEvent.setup();
    renderSheet();

    await fillAndSubmit(user, "test@example.com", "pw");

    expect(await screen.findByText(CONNECTION_MESSAGE)).toBeInTheDocument();
  });

  it("allows another attempt after a failure", async () => {
    global.fetch.mockRejectedValueOnce(new Error("x"));
    global.fetch.mockResolvedValueOnce(okResponse());
    const user = userEvent.setup();
    renderSheet();

    const dialog = await fillAndSubmit(user, "test@example.com", "pw");
    await screen.findByText(CONNECTION_MESSAGE);
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));

    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("ignores a second submit while one is in flight", async () => {
    let resolveFetch;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      })
    );
    const user = userEvent.setup();
    renderSheet();

    const dialog = await fillAndSubmit(user, "test@example.com", "pw");
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));

    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFetch(okResponse());
    });
    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
  });

  it("Enter in the password field submits", async () => {
    global.fetch.mockResolvedValue(okResponse());
    const user = userEvent.setup();
    renderSheet();
    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByLabelText("Email"), "test@example.com");
    await user.type(within(dialog).getByLabelText("Password"), "pw{Enter}");

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
  });

  it("toggles password visibility", async () => {
    const user = userEvent.setup();
    renderSheet();
    const dialog = screen.getByRole("dialog");
    const password = within(dialog).getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");

    await user.click(
      within(dialog).getByRole("button", { name: "Show password" })
    );
    expect(password).toHaveAttribute("type", "text");

    await user.click(
      within(dialog).getByRole("button", { name: "Hide password" })
    );
    expect(password).toHaveAttribute("type", "password");
  });

  it("Forgot password link points to /forgot-password", () => {
    renderSheet();
    const dialog = screen.getByRole("dialog");

    const link = within(dialog).getByRole("link", {
      name: translate("forgotPassword"),
    });
    expect(link.getAttribute("href")).toMatch(/\/forgot-password$/);
  });
});
