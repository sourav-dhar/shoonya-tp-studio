// The advice names a task and its questions: it must not outlive the session it was given in.
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import Header from "./Header";
import AnswerAdvice from "./AnswerAdvice";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { setViewportWidth, resetViewport } from "../../../../test-utils/viewport";
import { userForRole } from "../../../../test-utils/users";
import configs from "../../../../config/config";
import { keepAdvice, keptAdvice } from "../../../../utils/answerAdvice";
import { handleUnauthorized } from "../../../../utils/sessionExpiry";
import useLogin from "../../container/UserManagement/useLogin";

jest.mock("../../container/Transliteration/Transliteration", () =>
  function MockTransliteration() {
    return "Transliteration panel";
  }
);

const save = () => keepAdvice(5, { status: 200, data: { advice: [{ message: "Write it: much shorter." }] } });
let http;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
});

afterEach(() => {
  if (http) http.restore();
  http = undefined;
  resetViewport();
});

it("is taken off the screen and out of the tab by Logout", async () => {
  setViewportWidth(1440);
  http = mockHttp({
    "GET /users/account/me/fetch/": { body: userForRole(1) },
    "GET /notifications/": { body: [] },
    "GET /notifications/?seen=False": { body: [] },
  });
  renderWithProviders(
    <>
      <Header />
      <AnswerAdvice />
    </>,
    { role: 1, route: "/projects", path: "/projects" }
  );
  await waitFor(() => expect(http.calls.length).toBeGreaterThan(1));
  act(save);
  expect(screen.getByText("Write it: much shorter.")).toBeInTheDocument();

  await userEvent.click(await screen.findByRole("button", { name: "User Options" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Logout" }));

  expect(screen.queryByText("Write it: much shorter.")).not.toBeInTheDocument();
  expect(keptAdvice()).toBeNull();
});

it("is taken off the screen and out of the tab when the session expires", () => {
  renderWithProviders(<AnswerAdvice />);
  act(save);

  act(() => {
    handleUnauthorized(`${configs.BASE_URL}/projects/`, jest.fn());
  });

  expect(screen.queryByText("Write it: much shorter.")).not.toBeInTheDocument();
  expect(keptAdvice()).toBeNull();
});

it("is taken off when the session ended in another tab and this one then hears a 401", () => {
  renderWithProviders(<AnswerAdvice />);
  act(save);
  localStorage.clear(); // what Logout in another tab leaves this one with: its own sessionStorage is untouched

  act(() => {
    handleUnauthorized(`${configs.BASE_URL}/projects/`, jest.fn());
  });

  expect(screen.queryByText("Write it: much shorter.")).not.toBeInTheDocument();
  expect(keptAdvice()).toBeNull();
});

// the login sheet's own logic, without its page
const SignIn = () => {
  const { submit } = useLogin();
  return (
    <button type="button" onClick={submit}>
      sign in
    </button>
  );
};

it("is not shown to whoever signs in next at this tab", async () => {
  localStorage.clear();
  http = mockHttp({
    "POST /users/auth/jwt/create": { body: { access: "a", refresh: "r" } },
    "GET /users/account/me/fetch/": { body: userForRole(1) },
  });
  save();
  renderWithProviders(
    <>
      <SignIn />
      <AnswerAdvice />
    </>
  );
  expect(screen.getByText("Write it: much shorter.")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "sign in" }));

  await waitFor(() => expect(localStorage.getItem("shoonya_access_token")).toBe("a"));
  expect(screen.queryByText("Write it: much shorter.")).not.toBeInTheDocument();
  expect(keptAdvice()).toBeNull();
});
