import { fireEvent, screen, waitFor } from "@testing-library/react";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import UserDetail from "./UserDetail";

// Saving a user must say what happened also when the server's answer is not JSON (a crash answers an HTML page) or
// there is no answer at all.
const PERSON = {
  id: 7,
  email: "person@example.org",
  username: "person",
  first_name: "P",
  last_name: "Q",
  languages: [],
  participation_type: 1,
  role: 1,
  is_active: true,
};

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  http = mockHttp({ "GET /users/account/user_details": { body: [PERSON] } }, { unmatched: "empty" });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const saveWhenTheServerAnswers = async (patch) => {
  const mocked = global.fetch;
  global.fetch = (url, init) => (init?.method === "PATCH" ? patch() : mocked(url, init));
  renderWithProviders(<UserDetail />, { role: 6, preloadedState: { getUserDetails: { data: [PERSON] } } });
  fireEvent.click(await screen.findByTestId("EditOutlinedIcon"));
  fireEvent.click(await screen.findByRole("button", { name: /submit/i }));
};

test.each([
  ["an HTML error page", () => Promise.resolve(new Response("<h1>Server Error (500)</h1>", { status: 500 }))],
  ["no answer", () => Promise.reject(new TypeError("Failed to fetch"))],
])("saving with %s shows an error and closes the form", async (_, patch) => {
  await saveWhenTheServerAnswers(patch);
  expect(await screen.findByText("The user could not be saved. Please try again.")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText("Edit Profile")).not.toBeInTheDocument());
});

test("saving a refused change shows the server's reason", async () => {
  await saveWhenTheServerAnswers(() =>
    Promise.resolve(new Response(JSON.stringify({ message: "Not allowed here" }), { status: 403 }))
  );
  expect(await screen.findByText("Not allowed here")).toBeInTheDocument();
});
