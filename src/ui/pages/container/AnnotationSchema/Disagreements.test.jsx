/**
 * "Tasks where annotators disagree" on the Answers page (card P8-4): a list of task numbers with links, a page at a
 * time, over GET /projects/<id>/schema/disagreements/.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import Disagreements from "./Disagreements";

const QUESTIONS = [
  { name: "decision", title: "Keep this document?" },
  { name: "quality", title: "Content quality" },
];
const answer = (tasks, next = null, checked = 40) => ({
  body: { schema_version: 2, questions: QUESTIONS, tasks, next, checked },
});
const row = (task_id, questions = ["decision"], annotations = 2) => ({ task_id, annotations, questions });
const url = (after) => `GET /projects/9/schema/disagreements/?after=${after}`;

let http;
afterEach(() => http.restore());

function open(routes, route = "/projects/9/answers") {
  http = mockHttp(routes);
  return renderWithProviders(<Disagreements projectId="9" />, { route, path: "/projects/:id/answers", role: 5 });
}

const section = () => screen.getByRole("region", { name: "Tasks where annotators disagree" });
const links = () => within(section()).queryAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
const asked = () => http.calls.map((c) => c.key);
const next = () => within(section()).getByRole("button", { name: "Next page" });
const previous = () => within(section()).queryByRole("button", { name: "Previous page" });

test("lists each task with a link to it, what differs and how many answered", async () => {
  open({ [url(0)]: answer([row(17, ["decision", "quality"], 3), row(21)]) });
  await within(section()).findByRole("table");
  expect(links()).toEqual([
    ["Task 17", "/projects/9/Alltask/17"],
    ["Task 21", "/projects/9/Alltask/21"],
  ]);
  const first = within(section()).getByRole("row", { name: /Task 17/ });
  expect(first).toHaveTextContent("Keep this document?");
  expect(first).toHaveTextContent("Content quality");
  expect(first).toHaveTextContent("3");
  expect(within(section()).queryByRole("button", { name: "Next page" })).not.toBeInTheDocument();
});

test("says what is compared", async () => {
  open({ [url(0)]: answer([]) });
  await within(section()).findByText(/No disagreement/);
  expect(section()).toHaveTextContent("Only annotators who answered a question are compared");
  expect(section()).toHaveTextContent("nothing ticked and a pre-filled box left as it was count as answers");
  expect(section()).toHaveTextContent("Comments and removed questions are left out");
  // the task page shows somebody who annotates the project only their own answer
  expect(section()).toHaveTextContent("If you annotate this project yourself, it may show only your own");
});

test("turns the pages with the server's cursor, forward and back", async () => {
  open({
    [url(0)]: answer([row(17)], 30),
    [url(30)]: answer([row(31)], 52),
    [url(52)]: answer([row(60)]),
  });
  await within(section()).findByRole("link", { name: "Task 17" });
  expect(previous()).not.toBeInTheDocument();

  await userEvent.click(next());
  await within(section()).findByRole("link", { name: "Task 31" });
  expect(section()).toHaveTextContent("Page 2");
  expect(within(section()).getByRole("heading", { level: 2 })).toHaveFocus();

  await userEvent.click(next());
  await within(section()).findByRole("link", { name: "Task 60" });
  expect(within(section()).queryByRole("button", { name: "Next page" })).not.toBeInTheDocument();

  await userEvent.click(previous());
  await within(section()).findByRole("link", { name: "Task 31" });
  expect(asked()).toEqual([url(0), url(30), url(52), url(30)]);
});

test("coming back to the address opens the page that was left", async () => {
  open({ [url(30)]: answer([row(31)]) }, { pathname: "/projects/9/answers", state: { disagreements: [0, 30] } });
  await within(section()).findByRole("link", { name: "Task 31" });
  expect(section()).toHaveTextContent("Page 2");
  expect(asked()).toEqual([url(30)]);
});

test("a stretch with no disagreement can be looked past", async () => {
  open({ [url(0)]: answer([], 5000, 5000), [url(5000)]: answer([row(6001)]) });
  expect(await within(section()).findByText(/No disagreement in the 5000 tasks just checked/)).toBeInTheDocument();
  await userEvent.click(next());
  expect(await within(section()).findByRole("link", { name: "Task 6001" })).toBeInTheDocument();
});

test.each([
  [0, "No task has answers from two or more annotators yet."],
  [1, "No disagreement found in 1 task with two or more answers."],
  [40, "No disagreement found in 40 tasks with two or more answers."],
])("with %i tasks compared and none listed it says so", async (checked, sentence) => {
  open({ [url(0)]: answer([], null, checked) });
  expect(await within(section()).findByText(sentence)).toBeInTheDocument();
  expect(within(section()).queryByRole("table")).not.toBeInTheDocument();
});

test("an empty last page says there are no more", async () => {
  open({ [url(0)]: answer([row(17)], 30), [url(30)]: answer([], null, 3) });
  await within(section()).findByRole("link", { name: "Task 17" });
  await userEvent.click(next());
  expect(await within(section()).findByText("Nothing more to list.")).toBeInTheDocument();
  expect(previous()).toBeInTheDocument();
});

test.each([
  [429, "Too many requests for this list. Wait a minute, then try again."],
  [500, "The list of tasks could not be loaded."],
])("after a %i the person can try again", async (status, sentence) => {
  let tries = 0;
  open({ [url(0)]: () => (++tries === 1 ? { status, body: {} } : answer([row(17)])) });
  expect(await within(section()).findByRole("alert")).toHaveTextContent(sentence);
  await userEvent.click(within(section()).getByRole("button", { name: "Try again" }));
  expect(await within(section()).findByRole("link", { name: "Task 17" })).toBeInTheDocument();
  expect(within(section()).getByRole("heading", { level: 2 })).toHaveFocus();
});

test("an answer that does not hold the list is not shown as an empty one", async () => {
  open({ [url(0)]: { body: {} } });
  expect(await within(section()).findByRole("alert")).toHaveTextContent("The list of tasks could not be loaded.");
  expect(section()).not.toHaveTextContent("No disagreement");
});

test("a second press while a page is loading asks once", async () => {
  open({ [url(0)]: answer([row(17)], 30), [url(30)]: answer([row(31)], 52), [url(52)]: answer([row(60)]) });
  await within(section()).findByRole("link", { name: "Task 17" });
  const button = next();
  // both presses happen before the answer of the first can arrive
  act(() => {
    button.click();
    button.click();
  });
  await within(section()).findByRole("link", { name: "Task 31" });
  await waitFor(() => expect(asked()).toEqual([url(0), url(30)]));
});

test("one status says what is being read and what came, so a new page is announced", async () => {
  open({ [url(0)]: answer([row(17), row(21)], 30), [url(30)]: answer([row(31)]) });
  const status = within(section()).getByRole("status");
  expect(status).toHaveTextContent("Looking for disagreements.");
  await within(section()).findByRole("table");
  expect(status).toBeInTheDocument();
  expect(status).toHaveTextContent("Page 1: 2 tasks listed.");
  await userEvent.click(next());
  await within(section()).findByRole("link", { name: "Task 31" });
  expect(status).toHaveTextContent("Page 2: 1 task listed.");
});
