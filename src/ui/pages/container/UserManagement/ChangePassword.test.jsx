/* eslint-disable testing-library/no-node-access -- reads the SVG path of an eye icon and finds the input an unnamed eye button belongs to (3a-8 names the buttons): neither has an accessible-role equivalent */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { createStore } from "redux";
import { MemoryRouter } from "react-router-dom";
import ChangePassword from "./ChangePassword";

const store = createStore(() => ({
  apiStatus: { loading: false, message: null, error: false },
  fetchLoggedInUserData: { data: { id: 7 } },
}));

const renderPage = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ChangePassword />
      </MemoryRouter>
    </Provider>
  );

const fill = async (current, next, confirm) => {
  const fields = screen.getAllByPlaceholderText(/password/i);
  await userEvent.type(fields[0], current);
  await userEvent.type(fields[1], next);
  await userEvent.type(fields[2], confirm);
  await userEvent.click(screen.getByRole("button", { name: "Submit" }));
};

describe("ChangePassword", () => {
  beforeEach(() => {
    localStorage.setItem("shoonya_access_token", "old-access");
    localStorage.setItem("shoonya_refresh_token", "old-refresh");
  });
  afterEach(() => {
    delete global.fetch;
    localStorage.clear();
  });

  it("stores the fresh tokens the backend returns and says the password changed", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ message: "User password changed.", access: "new-access", refresh: "new-refresh" }),
      })
    );
    renderPage();
    await fill("old-pw", "N3w-passw0rd!", "N3w-passw0rd!");

    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    expect(localStorage.getItem("shoonya_access_token")).toBe("new-access");
    expect(localStorage.getItem("shoonya_refresh_token")).toBe("new-refresh");
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/users\/account\/7\/update_my_password\/$/);
    expect(options.method).toBe("PATCH");
    // The request itself still carried the OLD token (the new one did not exist yet).
    expect(options.headers.Authorization).toBe("JWT old-access");
  });

  it("keeps the old tokens and shows the server's message when the change is refused", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, json: () => Promise.resolve({ message: "Your old password was entered incorrectly." }) })
    );
    renderPage();
    await fill("wrong", "N3w-passw0rd!", "N3w-passw0rd!");

    expect(await screen.findByText("Your old password was entered incorrectly.")).toBeInTheDocument();
    expect(localStorage.getItem("shoonya_access_token")).toBe("old-access");
    expect(localStorage.getItem("shoonya_refresh_token")).toBe("old-refresh");
  });

  it("does not call the backend when the confirmation differs", async () => {
    global.fetch = jest.fn();
    renderPage();
    await fill("old-pw", "one", "two");
    expect(await screen.findByText("New Password and Confirm Password must match")).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("still works against a backend that returns no tokens (message only)", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ message: "User password changed." }) })
    );
    renderPage();
    await fill("old-pw", "N3w-passw0rd!", "N3w-passw0rd!");
    await waitFor(() => expect(screen.getByText("Password changed")).toBeInTheDocument());
    expect(localStorage.getItem("shoonya_access_token")).toBe("old-access");
  });
});

describe("ChangePassword (3a-2a pins)", () => {
  beforeEach(() => {
    localStorage.setItem("shoonya_access_token", "old-access");
    localStorage.setItem("shoonya_refresh_token", "old-refresh");
  });
  afterEach(() => {
    delete global.fetch;
    localStorage.clear();
  });

  it("a matching change patches update_my_password with the three fields", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ message: "User password changed." }) })
    );
    renderPage();
    await fill("old-pw", "N3w-passw0rd!", "N3w-passw0rd!");
    await screen.findByText("Password changed");
    const [, options] = global.fetch.mock.calls[0];
    expect(JSON.parse(options.body)).toEqual({
      new_password: "N3w-passw0rd!",
      current_password: "old-pw",
      confirm_password: "N3w-passw0rd!",
    });
    expect(options.headers["Content-Type"]).toBe("application/json");
  });

  it.each([
    ["a change", "N3w-passw0rd!", "N3w-passw0rd!", { ok: true, body: { message: "User password changed." } }],
    [
      "a refused change",
      "N3w-passw0rd!",
      "N3w-passw0rd!",
      { ok: false, body: { message: "Your old password was entered incorrectly." } },
    ],
    ["a mismatch", "one", "two", null],
  ])("the three fields are empty after %s", async (_, next, confirm, reply) => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: reply?.ok, json: () => Promise.resolve(reply?.body) }));
    renderPage();
    await fill("old-pw", next, confirm);
    await waitFor(() => screen.getAllByPlaceholderText(/password/i).forEach((f) => expect(f).toHaveValue("")));
  });

  it("each eye button toggles its own field", async () => {
    renderPage();
    const fields = screen.getAllByPlaceholderText(/password/i);
    for (const [i, field] of fields.entries()) {
      // The eye buttons have no accessible name today (3a-8 names them), so they are found by position.
      const eye = within(field.closest(".MuiInputBase-root")).getByRole("button");
      await userEvent.click(eye);
      expect(field).toHaveAttribute("type", "text");
      fields.filter((_, j) => j !== i).forEach((other) => expect(other).toHaveAttribute("type", "password"));
      await userEvent.click(eye);
      expect(field).toHaveAttribute("type", "password");
    }
  });
  it("each eye shows the crossed-out eye while the field is hidden and the open eye while it is shown", async () => {
    renderPage();
    const field = screen.getAllByPlaceholderText(/password/i)[0];
    const eye = within(field.closest(".MuiInputBase-root")).getByRole("button");
    // MUI 4 and MUI 5 write the same Material glyph with different path command letters: compare coordinates only.
    const coords = () => eye.querySelector("svg path").getAttribute("d").match(/-?\d*\.?\d+/g).join(" ");
    const hidden = coords();
    await userEvent.click(eye);
    const shown = coords();
    expect(hidden.startsWith("12 7 2.76 0 5 2.24 5 5 0 .65 -.13 1.26")).toBe(true); // Visibility off
    expect(shown.startsWith("12 4.5 7 4.5 2.73 7.61 1 12 1.73 4.39")).toBe(true); // Visibility
    await userEvent.click(eye);
    expect(coords()).toBe(hidden);
  });
});
