// The value on a detail card takes a tab stop and a name only while it has more than it shows.
import { render, screen } from "@testing-library/react";
import React from "react";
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
