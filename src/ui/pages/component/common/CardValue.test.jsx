// The value on a detail card takes a tab stop and a name only while it has more than it shows.
import { act, render, screen } from "@testing-library/react";
import React, { Suspense } from "react";
import CardValue from "./CardValue";

const size = (scrollHeight, clientHeight) => {
  jest.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(scrollHeight);
  jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(clientHeight);
};

const card = (value) =>
  render(
    <>
      <span id="title">Description</span>
      <CardValue labelledBy="title">{value}</CardValue>
    </>
  );

afterEach(() => jest.restoreAllMocks());

test("a value longer than its box can be focused and is named by the card's title", () => {
  size(600, 176);
  card("লম্বা বিবরণ");
  const box = screen.getByRole("group", { name: "Description" });
  expect(box).toHaveAttribute("tabindex", "0");
  expect(box).toHaveTextContent("লম্বা বিবরণ");
});

test("a value that fits takes no tab stop", () => {
  size(22, 22);
  card("ছোট");
  expect(screen.queryByRole("group")).toBeNull();
  // a plain paragraph, as the specs against the real backend find it
  expect(screen.getByText("ছোট").tagName).toBe("P");
  expect(screen.getByText("ছোট")).not.toHaveAttribute("tabindex");
});

// React hides a screen while the next one loads: it takes the ref away but leaves the effect, and with it the observer,
// running. The observer then reports the hidden box.
test("a resize reported while the screen is hidden behind a loading one is no error", () => {
  const reports = [];
  window.ResizeObserver = class {
    constructor(report) {
      reports.push(report);
    }
    observe() {}
    disconnect() {}
  };
  const loading = new Promise(() => {});
  const Next = ({ wait }) => {
    if (wait) throw loading;
    return null;
  };
  const screenOf = (wait) => (
    <Suspense fallback="Loading">
      <CardValue labelledBy="title">বিবরণ</CardValue>
      <Next wait={wait} />
    </Suspense>
  );
  const { rerender } = render(screenOf(false));
  rerender(screenOf(true));
  expect(screen.getByText("Loading")).toBeInTheDocument();
  expect(() => act(() => reports.forEach((report) => report()))).not.toThrow();
  delete window.ResizeObserver;
});
