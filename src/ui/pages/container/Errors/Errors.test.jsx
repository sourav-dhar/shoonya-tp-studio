import { screen } from "@testing-library/react";
import NotFoundPage from "./NotFoundPage";
import NotAvailablePage from "./NotAvailablePage";
import renderWithProviders from "../../../../test-utils/renderWithProviders";

beforeEach(() => localStorage.clear());

test("not found, signed in, links to the projects", () => {
  localStorage.setItem("shoonya_access_token", "t");
  renderWithProviders(<NotFoundPage />, { route: "/nothing" });
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  expect(screen.getByText("There is no page at this address.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to your projects" })).toHaveAttribute("href", "/projects");
  expect(screen.queryByRole("link", { name: "Go to the start page" })).toBeNull();
});

test("not found, signed out, links to the start page", () => {
  renderWithProviders(<NotFoundPage />, { route: "/nothing" });
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to the start page" })).toHaveAttribute("href", "/");
  expect(screen.queryByRole("link", { name: "Go to your projects" })).toBeNull();
});

test("not available says why and links to the projects", () => {
  renderWithProviders(<NotAvailablePage />, { role: 1, route: "/admin" });
  expect(screen.getByRole("heading", { level: 1, name: "Not available for your role" })).toBeInTheDocument();
  expect(
    screen.getByText("Your role cannot open this page. Ask your organisation owner if you need it.")
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to your projects" })).toHaveAttribute("href", "/projects");
});

test("the pages carry no request address, e-mail or token", () => {
  localStorage.setItem("shoonya_access_token", "secret-token");
  localStorage.setItem("email_id", "someone@example.invalid");
  const { container } = renderWithProviders(<NotFoundPage />, { route: "/nothing?next=https://elsewhere.example" });
  expect(container.textContent).not.toMatch(/secret-token|someone@|elsewhere/);
});

describe("landmark and tab title", () => {
  beforeEach(() => {
    document.title = "Shoonya";
  });

  test.each([
    ["not found", <NotFoundPage />, "Page not found"],
    ["not available", <NotAvailablePage />, "Not available for your role"],
  ])("%s is a main landmark and sets the tab title, then restores it", (_name, page, title) => {
    const { unmount } = renderWithProviders(page, { route: "/nothing?next=https://elsewhere.example", role: 1 });
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { level: 1, name: title }));
    expect(document.title).toBe(title);
    expect(document.title).not.toMatch(/nothing|elsewhere/);
    unmount();
    expect(document.title).toBe("Shoonya");
  });
});
