import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AppErrorBoundary from "./AppErrorBoundary";

const Boom = () => {
  throw new Error("secret-name@example.invalid exploded");
};

let consoleError;
beforeEach(() => {
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

const shell = (resetKey, child) => (
  <>
    <nav>
      <a href="/projects">Projects</a>
    </nav>
    <AppErrorBoundary resetKey={resetKey}>{child}</AppErrorBoundary>
  </>
);

test("a throwing page shows Something went wrong and the shell stays", () => {
  render(shell("/a", <Boom />), { wrapper: MemoryRouter });
  expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
  expect(screen.getByText("This page hit an error. Reload it or go back to your projects.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Projects" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to your projects" })).toHaveAttribute("href", "/projects");
  expect(consoleError.mock.calls.some((call) => call[0] === "AppErrorBoundary")).toBe(true);
});

test("the page never shows the error's message or stack", () => {
  const { container } = render(shell("/a", <Boom />), { wrapper: MemoryRouter });
  expect(container.textContent).not.toMatch(/secret-name|exploded|at Boom|\.jsx/);
});

test("Reload calls window.location.reload", () => {
  const original = window.location;
  const reload = jest.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { ...original, reload } });
  try {
    render(shell("/a", <Boom />), { wrapper: MemoryRouter });
    screen.getByRole("button", { name: "Reload" }).click();
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(window, "location", { configurable: true, value: original });
  }
});

test("resets when resetKey changes", () => {
  const { rerender } = render(shell("/a", <Boom />), { wrapper: MemoryRouter });
  expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
  rerender(shell("/b", <p>the next page</p>));
  expect(screen.getByText("the next page")).toBeInTheDocument();
  expect(screen.queryByText("Something went wrong")).toBeNull();
});

test("does not reset while resetKey stays the same", () => {
  const { rerender } = render(shell("/a", <Boom />), { wrapper: MemoryRouter });
  rerender(shell("/a", <p>the next page</p>));
  expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
});

test("a page that does not throw renders as is", () => {
  render(shell("/a", <p>fine page</p>));
  expect(screen.getByText("fine page")).toBeInTheDocument();
});

test("the fallback is a main landmark and sets the tab title, then restores it", () => {
  document.title = "Shoonya";
  const { rerender } = render(shell("/a", <Boom />), { wrapper: MemoryRouter });
  expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { level: 1, name: "Something went wrong" }));
  expect(document.title).toBe("Something went wrong");
  expect(document.title).not.toMatch(/exploded|secret/);
  rerender(shell("/b", <p>the next page</p>));
  expect(document.title).toBe("Shoonya");
});
