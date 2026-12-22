import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PreviewTable from "./PreviewTable";
import { HOSTILE_COLUMNS, HOSTILE_ROWS } from "./__fixtures__/jobs";
import { resetViewport, setViewportWidth } from "../../../../test-utils/viewport";

afterEach(() => {
  delete window.__pwned;
  resetViewport();
});

/* eslint-disable testing-library/no-container, testing-library/no-node-access -- the point is which elements exist */
const show = (columns = HOSTILE_COLUMNS, rows = HOSTILE_ROWS) =>
  render(<PreviewTable columns={columns} rows={rows} label="First rows of trp_Latn, train" />);

describe.each([
  ["a table on a wide screen", 1280],
  ["a list of rows on a phone", 360],
])("the preview renders HTML and scripts as text: %s", (_, width) => {
  it("makes no element out of a value or a column name", () => {
    setViewportWidth(width);
    const { container } = show();
    expect(container.querySelectorAll("img, a, script, iframe, [onerror], [href]")).toHaveLength(0);
    expect(container.textContent).toContain("<a href=javascript:window.__pwned=1>click</a>");
    expect(container.textContent).toContain("<img src=x onerror=window.__pwned=1>");
    expect(container.textContent).toContain("<script>window.__pwned=1</script>");
    expect(container.textContent).toContain("https://example.invalid/never/a/link");
    expect(window.__pwned).toBeUndefined();
  });

  it("reads a column named __proto__ or constructor as its own value, never the object's", () => {
    setViewportWidth(width);
    const { container } = show();
    expect(screen.getByText("a value named proto")).toBeInTheDocument();
    expect(container.textContent).not.toContain("[object Object]");
    expect(container.textContent).not.toContain("function");
    // the second row has neither column
    expect(screen.getAllByText("no value").length).toBeGreaterThanOrEqual(3);
  });

  it("keeps each value and name in a direction of its own", () => {
    setViewportWidth(width);
    show();
    expect(screen.getByText("বাংলা ‮abc").closest("[dir]")).toHaveAttribute("dir", "auto");
    screen.getAllByText("‮gnp.exe").forEach((name) => expect(name.closest("bdi")).not.toBeNull());
  });
});

it("is a labelled region that the keyboard can scroll", () => {
  setViewportWidth(1280);
  show();
  const region = screen.getByRole("region", { name: "First rows of trp_Latn, train" });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(within(region).getByRole("table", { name: "First rows of trp_Latn, train" })).toBeInTheDocument();
  expect(within(region).getAllByRole("columnheader")).toHaveLength(HOSTILE_COLUMNS.length + 1);
  expect(within(region).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["1", "2"]);
});

it("says what an empty value, a missing one, a number and false are", () => {
  setViewportWidth(1280);
  show();
  expect(screen.getByText("empty text")).toBeInTheDocument();
  expect(screen.getByText("42")).toBeInTheDocument();
  expect(screen.getByText("false")).toBeInTheDocument();
});

it("shortens a long value and shows the same text in full on request", async () => {
  const long = `<b>${"ক".repeat(400)}</b>`;
  show([{ name: "text", type: "string" }], [{ text: long }]);
  expect(screen.queryByText(long)).toBeNull();
  const more = screen.getByRole("button", { name: "Show more: row 1, text" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(more);
  expect(screen.getByText(long)).toBeInTheDocument();
  expect(screen.queryByText(/Cut at 1,000 characters/)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Show less: row 1, text" }));
  expect(screen.queryByText(long)).toBeNull();
});

it("never shows more than 1,000 characters, counted as characters, and says that the value was cut", async () => {
  // each of these is two UTF-16 units: a cut by units would show 500
  const { container } = show([{ name: "text", type: "string" }], [{ text: "𑄌".repeat(1500) }]);
  await userEvent.click(screen.getByRole("button", { name: "Show more: row 1, text" }));
  expect(Array.from(container.querySelector("[dir=auto]").textContent)).toHaveLength(1000);
  expect(screen.getByText("Cut at 1,000 characters.")).toBeInTheDocument();
});

it("says so when there are no rows", () => {
  show([{ name: "text", type: "string" }], []);
  expect(screen.getByText("The viewer gave no rows for this subset.")).toBeInTheDocument();
});
