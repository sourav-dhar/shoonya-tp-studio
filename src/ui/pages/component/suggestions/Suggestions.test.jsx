import React, { useRef } from "react";
import PropTypes from "prop-types";
import { act, render, screen, waitFor } from "@testing-library/react";
import Suggestions from "./Suggestions";

const entry = { value: "drop", labels: ["Drop"], score: 0.93, field: "guess", column: "predicted_label" };
const DROP = "Suggested: Drop, 0.93, from predicted_label";
const FAILED = "Suggestions could not be loaded. You can label as usual.";

const answer = (status, data) => Promise.resolve({ status, ok: status < 300, json: () => Promise.resolve(data) });
const body = (suggestions) => ({ schema_version: 1, ignored: 0, suggestions });

beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "tok");
  global.fetch = jest.fn(() => answer(200, body({ decision: entry })));
});
afterEach(() => {
  delete global.fetch;
  localStorage.clear();
});

// the screen: Label Studio's root, which the screen keeps and Label Studio fills
const Screen = ({ taskId, places, gone }) => {
  const root = useRef(null);
  return (
    <>
      <Suggestions taskId={taskId} rootRef={root} />
      <div ref={root}>
        {places.map((name) => (
          // as Label Studio hides a conditional question: the view stays, with a style
          <div key={name} style={name === gone ? { display: "none" } : undefined}>
            <div className={`shoonya-suggest-${name}`} data-testid={name} />
          </div>
        ))}
        <div className="shoonya-detail-guess">Predicted label - drop</div>
      </div>
    </>
  );
};
Screen.propTypes = { taskId: PropTypes.number, places: PropTypes.array, gone: PropTypes.string };
Screen.defaultProps = { taskId: 5, places: ["decision", "other"] };

const detail = () => screen.getByText("Predicted label - drop");
// the request has been made and its answer read
const answered = async () => {
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
};

it("asks for the task's suggestions and shows each in its question's place", async () => {
  render(<Screen />);
  expect(await screen.findByText(DROP)).toBeVisible();
  expect(screen.getByTestId("decision")).toHaveTextContent(DROP);
  expect(screen.getByTestId("other")).toBeEmptyDOMElement();
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toContain("/task/5/suggestions/");
  expect(init).toMatchObject({ method: "GET", headers: { Authorization: "JWT tok" } });
  // shown only: nothing here can be pressed or filled in
  for (const role of ["button", "checkbox", "radio", "textbox", "combobox", "link"]) {
    expect(screen.queryByRole(role)).toBeNull();
  }
});

it("leaves out the detail line that would say a shown value a second time", async () => {
  render(<Screen />);
  await screen.findByText(DROP);
  expect(detail()).not.toBeVisible();
});

it("keeps a detail line while the question of its suggestion is hidden", async () => {
  const { rerender } = render(<Screen gone="decision" />);
  await answered();
  expect(detail()).toBeVisible();
  rerender(<Screen />);
  await waitFor(() => expect(detail()).not.toBeVisible());
  rerender(<Screen gone="decision" />);
  await waitFor(() => expect(detail()).toBeVisible());
});

it("keeps the detail lines when the server left a value out: the line is then the only place that says it", async () => {
  global.fetch = jest.fn(() => answer(200, { ...body({ decision: entry }), ignored: 1 }));
  render(<Screen />);
  expect(await screen.findByText(DROP)).toBeVisible();
  expect(detail()).toBeVisible();
});

it("asks for nothing and shows nothing where there is no custom task", () => {
  render(<Screen taskId={null} />);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(screen.queryByText(/Suggested/)).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("follows the places: a hidden question has none, and it comes back with the question", async () => {
  const { rerender } = render(<Screen places={[]} />);
  await answered();
  expect(screen.queryByText(DROP)).toBeNull();
  rerender(<Screen places={["decision"]} />);
  expect(await screen.findByText(DROP)).toBeVisible();
  rerender(<Screen places={[]} />);
  await waitFor(() => expect(screen.queryByText(DROP)).toBeNull());
});

it.each([
  ["a server error", () => answer(500, { message: "x" })],
  ["no network", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["an answer that is not the contract's", () => answer(200, { rows: [] })],
])("says so on %s, and keeps the detail lines", async (name, respond) => {
  global.fetch = jest.fn(respond);
  render(<Screen />);
  expect(await screen.findByRole("status")).toHaveTextContent(FAILED);
  expect(screen.queryByText(/^Suggested/)).toBeNull();
  expect(detail()).toBeVisible();
});

it("is silent where the server has no suggestions to give (404)", async () => {
  global.fetch = jest.fn(() => answer(404, { message: "This project has no custom questions." }));
  render(<Screen />);
  await answered();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByText(/Suggested/)).toBeNull();
});

it("never shows a task's suggestion on another task", async () => {
  let late;
  global.fetch = jest.fn((url) =>
    url.includes("/task/5/")
      ? answer(200, body({ decision: entry }))
      : new Promise((resolve) => (late = () => resolve(answer(200, body({ decision: { ...entry, labels: ["Keep"] } })))))
  );
  const { rerender } = render(<Screen />);
  await screen.findByText(DROP);
  rerender(<Screen taskId={6} />);
  expect(screen.queryByText(DROP)).toBeNull();
  expect(detail()).toBeVisible();
  // task 6 is left before its answer is in
  rerender(<Screen taskId={5} />);
  await act(async () => {
    late();
  });
  expect(await screen.findByText(DROP)).toBeVisible();
  expect(screen.queryByText(/Keep/)).toBeNull();
});
