import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useNavigate, useParams } from "react-router-dom";
import renderWithProviders from "./renderWithProviders";
import { userForRole } from "./users";
import store, { makeStore } from "../redux/store/store";
import constants from "../redux/constants";

test("each render gets a fresh store", () => {
  const { store: first, unmount } = renderWithProviders(<p>one</p>);
  first.dispatch({ type: constants.GET_LOGGED_IN_USER_DATA, payload: { id: 99 } });
  unmount();
  const { store: second } = renderWithProviders(<p>two</p>);
  expect(second.getState().fetchLoggedInUserData.data).toEqual([]);
});

test("a rendered store is not the application's singleton", () => {
  const { store: rendered } = renderWithProviders(<p />);
  expect(rendered).not.toBe(store);
});

test("role seeds the logged-in user", () => {
  const { store: rendered } = renderWithProviders(<p />, { role: 4 });
  expect(rendered.getState().fetchLoggedInUserData.data).toEqual(userForRole(4));
});

test("user overrides fields of the role user", () => {
  const { store: rendered } = renderWithProviders(<p />, { role: 1, user: { organization: null } });
  expect(rendered.getState().fetchLoggedInUserData.data).toEqual(
    expect.objectContaining({ role: 1, email: userForRole(1).email, organization: null })
  );
});

test("user without a role is the whole logged-in user", () => {
  const { store: rendered } = renderWithProviders(<p />, { user: { id: 5, role: 2 } });
  expect(rendered.getState().fetchLoggedInUserData.data).toEqual({ id: 5, role: 2 });
});

test("preloadedState seeds other slices and an explicit user wins over it", () => {
  const { store: rendered } = renderWithProviders(<p />, {
    role: 2,
    preloadedState: { fetchLoggedInUserData: { data: { id: 1 } }, getWorkspaces: { data: [{ id: 3 }] } },
  });
  expect(rendered.getState().getWorkspaces.data).toEqual([{ id: 3 }]);
  expect(rendered.getState().fetchLoggedInUserData.data.role).toBe(2);
});

test("path makes useParams work", () => {
  const Show = () => <p>{useParams().id}</p>;
  renderWithProviders(<Show />, { route: "/projects/7", path: "/projects/:id" });
  expect(screen.getByText("7")).toBeInTheDocument();
});

test("route history and getLocation", async () => {
  const Back = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>back</button>;
  };
  const { getLocation } = renderWithProviders(<Back />, { route: ["/projects", "/workspaces/1"] });
  expect(getLocation().pathname).toBe("/workspaces/1");
  await userEvent.click(screen.getByRole("button", { name: "back" }));
  expect(getLocation().pathname).toBe("/projects");
});

test("getLocation follows navigation and reports the query string", async () => {
  const Go = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate("/projects?page=2")}>go</button>;
  };
  const { getLocation } = renderWithProviders(<Go />);
  expect(getLocation()).toEqual({ pathname: "/", search: "" });
  await userEvent.click(screen.getByRole("button", { name: "go" }));
  expect(getLocation()).toEqual({ pathname: "/projects", search: "?page=2" });
});

test("the helper adds nothing to the page", () => {
  const { container } = renderWithProviders(<p>only</p>);
  expect(container.innerHTML).toBe("<p>only</p>");
});

test("LOGOUT still resets a made store", () => {
  const made = makeStore({ fetchLoggedInUserData: { data: { id: 1 } } });
  expect(made.getState().fetchLoggedInUserData.data).toEqual({ id: 1 });
  made.dispatch({ type: constants.LOGOUT });
  expect(made.getState().fetchLoggedInUserData.data).toEqual([]);
});

test("makeStore gives independent stores", () => {
  const a = makeStore();
  const b = makeStore();
  a.dispatch({ type: constants.GET_LOGGED_IN_USER_DATA, payload: { id: 1 } });
  expect(b.getState().fetchLoggedInUserData.data).toEqual([]);
  expect(typeof store.dispatch).toBe("function");
});
