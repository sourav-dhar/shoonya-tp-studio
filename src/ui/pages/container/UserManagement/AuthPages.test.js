/* eslint-disable testing-library/no-node-access -- structural assertions (DOM attributes and shared markup) have no accessible-role equivalent */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import ForgotPassword from "./ForgotPassword";
import ConfirmForgetPassword from "./ConfirmForgetPassword";
import SignUp from "./SignUp";

// Characterisation tests for the three auth pages. They were written against the
// original purple two-panel pages and pin what each page sends and which fields
// it keeps, so the restyle onto AuthShell cannot change behaviour.

const okResponse = (body = { message: "done" }) =>
  Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

// After an invalid submit the field is aria-invalid, its aria-describedby points
// at the message, and the message is a live region so it is announced.
const expectAnnounced = (input, message) => {
  expect(input).toHaveAttribute("aria-invalid", "true");
  const ids = input.getAttribute("aria-describedby");
  expect(ids).toBeTruthy();
  const described = ids.split(" ").map((id) => document.getElementById(id));
  const element = described.find((el) => el && el.textContent === message);
  expect(element).toBeTruthy();
  expect(element).toHaveAttribute("role", "alert");
  expect(screen.getByRole("alert")).toBe(element);
};

describe("auth pages", () => {
  beforeEach(() => {
    global.fetch = jest.fn(() => okResponse());
  });

  describe("ForgotPassword", () => {
    it("renders its email field and heading", () => {
      renderWithProviders(<ForgotPassword />);

      expect(
        screen.getByRole("heading", { name: "Forgot password?" })
      ).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter your Email ID.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Send link" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Back to Login/ })).toHaveAttribute("href", "/");
    });

    it("submits the email to the existing endpoint", async () => {
      const user = userEvent.setup();
      renderWithProviders(<ForgotPassword />);

      await user.type(screen.getByPlaceholderText("Enter your Email ID."), "Test.User@Example.COM");
      await user.click(screen.getByRole("button", { name: "Send link" }));

      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toMatch(/\/users\/auth\/users\/reset_password\/$/);
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body)).toEqual({ email: "test.user@example.com" });
      expect(init.headers).toEqual({ "Content-Type": "application/json" });
      expect(await screen.findByText("done")).toBeInTheDocument();
    });

    it("does not submit an invalid email and shows the error", async () => {
      const user = userEvent.setup();
      renderWithProviders(<ForgotPassword />);

      await user.type(screen.getByPlaceholderText("Enter your Email ID."), "not-an-email");
      await user.click(screen.getByRole("button", { name: "Send link" }));

      expect(await screen.findByText("Please enter an email ID")).toBeInTheDocument();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("error announcements", () => {
    const type = (user, placeholder, text) =>
      user.type(screen.getByPlaceholderText(placeholder), text);

    it("ForgotPassword links and announces the invalid email message", async () => {
      const user = userEvent.setup();
      renderWithProviders(<ForgotPassword />);
      await type(user, "Enter your Email ID.", "not-an-email");
      await user.click(screen.getByRole("button", { name: "Send link" }));

      await screen.findByText("Please enter an email ID");
      expectAnnounced(screen.getByPlaceholderText("Enter your Email ID."), "Please enter an email ID");
    });

    it("SignUp links and announces the invalid email message", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <Routes><Route path="/invite/:inviteCode" element={<SignUp />} /></Routes>,
        { route: "/invite/abc" }
      );
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await screen.findByText("Invalid email");
      expectAnnounced(screen.getByPlaceholderText("Enter your Email ID."), "Invalid email");
    });

    it("SignUp links and announces the short password message", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <Routes><Route path="/invite/:inviteCode" element={<SignUp />} /></Routes>,
        { route: "/invite/abc" }
      );
      await type(user, "Enter your Email ID.", "a@b.co");
      await type(user, "Enter your Username.", "Name");
      await type(user, "Enter your Password.", "short");
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const message =
        "Minimum length is 8 characters with combination of uppercase, lowercase, number and a special character";
      await screen.findByText(message);
      expectAnnounced(screen.getByPlaceholderText("Enter your Password."), message);
    });

    it("SignUp links and announces the password mismatch message", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <Routes><Route path="/invite/:inviteCode" element={<SignUp />} /></Routes>,
        { route: "/invite/abc" }
      );
      await type(user, "Enter your Email ID.", "a@b.co");
      await type(user, "Enter your Username.", "Name");
      await type(user, "Enter your Password.", "Str0ng!pass");
      await type(user, "Re-enter your Password.", "different");
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await screen.findByText("Both password must match.");
      expectAnnounced(screen.getByPlaceholderText("Re-enter your Password."), "Both password must match.");
    });

    it("ConfirmForgetPassword links and announces the short password and mismatch messages", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <Routes>
          <Route path="/forget-password/confirm/:key/:token" element={<ConfirmForgetPassword />} />
        </Routes>,
        { route: "/forget-password/confirm/uid1/tok1" }
      );
      await type(user, "Enter your Password.", "short");
      await user.click(screen.getByRole("button", { name: "Change Password" }));
      const rule =
        "Minimum length is 8 characters with combination of uppercase, lowercase, number and a special character";
      await screen.findByText(rule);
      expectAnnounced(screen.getByPlaceholderText("Enter your Password."), rule);

      await user.clear(screen.getByPlaceholderText("Enter your Password."));
      await type(user, "Enter your Password.", "Str0ng!pass");
      await type(user, "Re-enter your Password", "different");
      await user.click(screen.getByRole("button", { name: "Change Password" }));
      await screen.findByText("Both password must match.");
      expect(screen.getByPlaceholderText("Re-enter your Password")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText("Both password must match.")).toHaveAttribute("role", "alert");
      expect(screen.getByPlaceholderText("Re-enter your Password").getAttribute("aria-describedby")).toBe(
        screen.getByText("Both password must match.").id
      );
    });
  });

  describe("ConfirmForgetPassword", () => {
    const renderPage = () =>
      renderWithProviders(
        <Routes>
          <Route path="/forget-password/confirm/:key/:token" element={<ConfirmForgetPassword />} />
        </Routes>,
        { route: "/forget-password/confirm/uid1/tok1" }
      );

    it("renders its password fields", () => {
      renderPage();

      expect(
        screen.getByRole("heading", { name: "Confirm Forgot Password" })
      ).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter your Password.")).toHaveAttribute("type", "password");
      expect(screen.getByPlaceholderText("Re-enter your Password")).toHaveAttribute("type", "password");
      expect(screen.getByPlaceholderText("Re-enter your Password")).toHaveAttribute("autocomplete", "new-password");
      expect(screen.getByRole("button", { name: "Change Password" })).toBeInTheDocument();
    });

    it("one toggle shows or hides both password fields", async () => {
      const user = userEvent.setup();
      renderPage();
      const first = screen.getByPlaceholderText("Enter your Password.");
      const second = screen.getByPlaceholderText("Re-enter your Password");

      await user.click(screen.getByRole("button", { name: "Show password" }));
      expect(first).toHaveAttribute("type", "text");
      expect(second).toHaveAttribute("type", "text");

      await user.click(screen.getByRole("button", { name: "Hide password" }));
      expect(first).toHaveAttribute("type", "password");
      expect(second).toHaveAttribute("type", "password");
    });

    it("submits the new password with the key and token from the URL", async () => {
      const user = userEvent.setup();
      renderPage();

      await user.type(screen.getByPlaceholderText("Enter your Password."), "Str0ng!pass");
      await user.type(screen.getByPlaceholderText("Re-enter your Password"), "Str0ng!pass");
      await user.click(screen.getByRole("button", { name: "Change Password" }));

      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toMatch(/\/users\/auth\/users\/reset_password\/$/);
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body)).toEqual({
        new_password: "Str0ng!pass",
        uid: "uid1",
        token: "tok1",
      });
    });

    it("rejects a mismatch without calling the API", async () => {
      const user = userEvent.setup();
      renderPage();

      await user.type(screen.getByPlaceholderText("Enter your Password."), "Str0ng!pass");
      await user.type(screen.getByPlaceholderText("Re-enter your Password"), "different");
      await user.click(screen.getByRole("button", { name: "Change Password" }));

      expect(await screen.findByText("Both password must match.")).toBeInTheDocument();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("SignUp", () => {
    const renderPage = () =>
      renderWithProviders(
        <Routes>
          <Route path="/invite/:inviteCode" element={<SignUp />} />
        </Routes>,
        { route: "/invite/abc" }
      );

    it("renders under the invite route and keeps its fields", () => {
      renderPage();

      expect(
        screen.getByRole("heading", { name: "Create new account" })
      ).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter your Email ID.")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter your Username.")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter your Password.")).toHaveAttribute("type", "password");
      expect(screen.getByPlaceholderText("Re-enter your Password.")).toHaveAttribute("type", "password");
      expect(screen.getByPlaceholderText("Re-enter your Password.")).toHaveAttribute("autocomplete", "new-password");
      expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
      expect(screen.getByText("Already have an account ?")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute("href", "/");
    });

    it("one toggle shows or hides both password fields", async () => {
      const user = userEvent.setup();
      renderPage();
      const first = screen.getByPlaceholderText("Enter your Password.");
      const second = screen.getByPlaceholderText("Re-enter your Password.");

      await user.click(screen.getByRole("button", { name: "Show password" }));
      expect(first).toHaveAttribute("type", "text");
      expect(second).toHaveAttribute("type", "text");

      await user.click(screen.getByRole("button", { name: "Hide password" }));
      expect(first).toHaveAttribute("type", "password");
      expect(second).toHaveAttribute("type", "password");
    });

    it("submits the sign-up to the invite endpoint", async () => {
      const user = userEvent.setup();
      renderPage();

      await user.type(screen.getByPlaceholderText("Enter your Email ID."), "New.User@Example.com");
      await user.type(screen.getByPlaceholderText("Enter your Username."), "New User");
      await user.type(screen.getByPlaceholderText("Enter your Password."), "Str0ng!pass");
      await user.type(screen.getByPlaceholderText("Re-enter your Password."), "Str0ng!pass");
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toMatch(/\/users\/invite\/abc\/accept\/$/);
      expect(init.method).toBe("PATCH");
      expect(JSON.parse(init.body)).toEqual({
        username: "New User",
        email: "new.user@example.com",
        password: "Str0ng!pass",
      });
      expect(await screen.findByText("done")).toBeInTheDocument();
    });

    it("rejects an invalid email without calling the API", async () => {
      const user = userEvent.setup();
      renderPage();

      await user.type(screen.getByPlaceholderText("Enter your Email ID."), "nope");
      await user.click(screen.getByRole("button", { name: "Submit" }));

      expect(await screen.findByText("Invalid email")).toBeInTheDocument();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });
});
