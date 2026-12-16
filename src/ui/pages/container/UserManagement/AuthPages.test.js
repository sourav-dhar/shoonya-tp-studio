import { screen, waitFor, within } from "@testing-library/react";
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
      expect(screen.getByPlaceholderText("Re-enter your Password")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change Password" })).toBeInTheDocument();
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
      expect(screen.getByPlaceholderText("Re-enter your Password.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
      expect(screen.getByText("Already have an account ?")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute("href", "/");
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
