/**
 * The Advanced tab of a project with custom questions (card P3-5a): the answers as JSONL or CSV, what was left out,
 * a file that did not arrive whole, and the export into the dataset.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import AdvancedOperation from "./AdvancedOperation";

const PROJECT = {
  id: 9,
  title: "Keep or drop",
  project_type: "CustomAnnotation",
  project_stage: 1,
  project_mode: "Annotation",
  sampling_mode: "f",
  is_archived: false,
  datasets: [{ instance_id: 3, instance_name: "Set" }],
  review_supercheckers: [],
};

const JSONL = '{"task_id":1,"answers":{"keep":"রাখুন 🙂"}}\n{"task_id":2,"answers":{"keep":"drop"}}\n';
// two rows: a quoted cell holds a line break, a doubled quote and a comma
const CSV = '﻿task_id,answers.why\r\n1,"two\r\nlines, ""quoted""\nhere"\r\n2,plain\r\n';

const COUNTS = { rows: 2, finalMissing: 0, withdrawn: 0, noRecord: 0 };

const file = (text, counts = {}, name = "project-9-answers-2026-12-23-10-00.jsonl") => {
  const all = { ...COUNTS, ...counts };
  return new Response(text, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson",
      "Content-Disposition": `attachment; filename="${name}"`,
      "X-Export-Rows": String(all.rows),
      "X-Export-Without-Final-Answer": String(all.finalMissing),
      "X-Export-Withdrawn": String(all.withdrawn),
      "X-Export-Without-Record": String(all.noRecord),
    },
  });
};
const refusal = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let http;
let downloads;
let saved;

beforeEach(() => {
  saved = [];
  downloads = [];
  window.URL.createObjectURL = jest.fn((blob) => {
    saved.push({ blob });
    return "blob:file";
  });
  window.URL.revokeObjectURL = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
    saved[saved.length - 1].name = this.getAttribute("download");
  });
});

afterEach(() => {
  http.restore();
  jest.restoreAllMocks();
});

async function open({ role = 5, details = PROJECT, answer, types = {}, exported } = {}) {
  http = mockHttp(
    {
      "GET /projects/9": { body: details },
      "GET /projects/types/": { body: types },
      "POST /projects/9/project_export/": exported || { body: {} },
    },
    { unmatched: "empty" }
  );
  const others = global.fetch;
  global.fetch = (url, init) => {
    if (!String(url).includes("/download/")) return others(url, init);
    downloads.push({ url: String(url), ...init });
    return Promise.resolve(typeof answer === "function" ? answer() : answer);
  };
  renderWithProviders(<AdvancedOperation />, {
    route: "/projects/9/projectsetting",
    path: "/projects/:id/projectsetting",
    role,
    preloadedState: { getProjectDetails: { data: details }, getProjectTypeDetails: { data: types } },
  });
  await waitFor(() => expect(http.calls.some((call) => call.key.startsWith("GET /projects/9"))).toBe(true));
  await screen.findByRole("button", { name: "Export Project into Dataset" });
}

const jsonl = () => screen.getByRole("button", { name: "Download JSONL" });
const csv = () => screen.getByRole("button", { name: "Download CSV" });
const exportButton = () => screen.getByRole("button", { name: "Export Project into Dataset" });

test.each([5, 6])("role %i gets the two answer buttons instead of the generic menus", async (role) => {
  await open({ role });
  expect(screen.getByRole("heading", { name: "Download answers" })).toBeInTheDocument();
  expect(jsonl()).toBeEnabled();
  expect(csv()).toBeEnabled();
  expect(screen.queryByText("Download Project")).not.toBeInTheDocument();
  expect(screen.queryByText("Email Project Data")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Select Task Statuses")).not.toBeInTheDocument();
});

test("a manager is told who may download and export", async () => {
  await open({ role: 4 });
  expect(jsonl()).toBeDisabled();
  expect(csv()).toBeDisabled();
  expect(exportButton()).toBeDisabled();
  expect(
    screen.getByText("Only the organisation's owner and admins can download or export the answers.")
  ).toBeInTheDocument();
});

test("details of another project left in the store do not change this project's buttons", async () => {
  const stale = { ...PROJECT, id: 8 };
  http = mockHttp({ "GET /projects/9": () => ({ status: 500, body: {} }) }, { unmatched: "empty" });
  renderWithProviders(<AdvancedOperation />, {
    route: "/projects/9/projectsetting",
    path: "/projects/:id/projectsetting",
    role: 5,
    preloadedState: { getProjectDetails: { data: stale }, getProjectTypeDetails: { data: {} } },
  });
  expect(await screen.findByText("Download Project")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Download JSONL" })).not.toBeInTheDocument();
});

test.each([
  ["JSONL", jsonl, JSONL, "project-9-answers-2026-12-23-10-00.jsonl"],
  ["CSV", csv, CSV, "project-9-answers-2026-12-23-10-00.csv"],
])("Download %s asks for that type only and saves the file under the server's name", async (type, button, text, name) => {
  localStorage.setItem("shoonya_access_token", "token");
  await open({ answer: () => file(text, {}, name) });
  await userEvent.click(button());

  await screen.findByText(`Saved ${name} with 2 rows, one per finished task.`);
  expect(screen.getByText("No finished task was left out.")).toBeInTheDocument();
  expect(downloads).toHaveLength(1);
  expect(downloads[0].url).toMatch(new RegExp(`/projects/9/download/\\?export_type=${type}$`));
  expect(downloads[0].method).toBe("GET");
  expect(downloads[0].headers.Authorization).toBe("JWT token");
  expect(saved).toHaveLength(1);
  expect(saved[0].name).toBe(name);
  expect(saved[0].blob.size).toBe(Buffer.byteLength(text));
});

test("the tasks left out of the file are counted", async () => {
  await open({ answer: () => file(JSONL, { finalMissing: 3, withdrawn: 1, noRecord: 2 }) });
  await userEvent.click(jsonl());

  const list = await screen.findByRole("list", { name: /Left out of the file/ });
  expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "3 finished tasks with no final answer",
    "1 task of a withdrawn record",
    "2 tasks with no readable record",
  ]);
});

test("a file with more rows than were counted is whole: tasks were finished meanwhile", async () => {
  await open({ answer: () => file(JSONL, { rows: 1 }) });
  await userEvent.click(jsonl());
  await screen.findByText(/with 2 rows, one per finished task/);
  expect(saved).toHaveLength(1);
});

test("with no finished task the server's sentence and counts are shown and no file is saved", async () => {
  const message = "No finished task with a final answer to download. 2 finished tasks have no final answer and are left out.";
  await open({
    answer: () => refusal(404, { rows: 0, without_final_answer: 2, withdrawn: 0, without_record: 0, message }),
  });
  await userEvent.click(jsonl());
  await screen.findByText(message);
  expect(saved).toHaveLength(0);
});

test.each([
  [
    "a stream that breaks off",
    () => Object.assign(file(""), { arrayBuffer: () => Promise.reject(new TypeError("network error")) }),
    "The download was cut short, so nothing was saved. Try again.",
  ],
  [
    "a last line with no end",
    () => file(JSONL.slice(0, -5)),
    "The download was cut short, so nothing was saved. Try again.",
  ],
  [
    "fewer lines than counted",
    () => file(JSONL, { rows: 3 }),
    "The file that arrived holds 2 of the 3 rows the server counted, so nothing was saved. Try again.",
  ],
  [
    "nothing at all",
    () => file(""),
    "The download was cut short, so nothing was saved. Try again.",
  ],
])("%s is not saved and is said to be incomplete", async (_name, answer, sentence) => {
  await open({ answer });
  await userEvent.click(jsonl());
  expect(await screen.findByRole("alert")).toHaveTextContent(sentence);
  expect(saved).toHaveLength(0);
});

test.each([
  ["a CSV that ends inside a quoted cell", 'task_id,why\r\n1,plain\r\n2,"first line\r\n'],
  ["a CSV that lost its last row", "task_id,why\r\n1,plain\r\n"],
])("%s is not saved", async (_name, text) => {
  await open({ answer: () => file(text) });
  await userEvent.click(csv());
  expect(await screen.findByRole("alert")).toHaveTextContent("nothing was saved");
  expect(saved).toHaveLength(0);
});

test.each([
  [
    "the server's refusal",
    () => refusal(400, { message: "This project has no questions yet." }),
    "This project has no questions yet.",
  ],
  ["a server error without a sentence", () => new Response("<h1>oops</h1>", { status: 500 }), "The download failed (error 500). Nothing was saved."],
  ["no answer at all", () => Promise.reject(new TypeError("Failed to fetch")), "The server could not be reached. Nothing was saved."],
])("%s is shown", async (_name, answer, sentence) => {
  await open({ answer });
  await userEvent.click(jsonl());
  expect(await screen.findByRole("alert")).toHaveTextContent(sentence);
  expect(saved).toHaveLength(0);
});

test("a second press while the file is on its way asks once", async () => {
  let arrive;
  await open({ answer: () => new Promise((resolve) => (arrive = resolve)) });
  await userEvent.click(jsonl());
  await userEvent.click(screen.getByRole("button", { name: "Downloading JSONL…" }));
  await userEvent.click(csv());
  expect(downloads).toHaveLength(1);
  arrive(file(JSONL));
  await screen.findByText(/with 2 rows/);
});

test.each([5, 6])("role %i exports into the dataset and reads what was left out", async (role) => {
  const message = "Project Export Started. 1 task of a withdrawn record is left out.";
  await open({
    role,
    // left behind by a fixed project that was open before: a custom project never asks for a target dataset
    types: { output_dataset: { save_type: "new_record" } },
    exported: { body: { exported: 4, without_final_answer: 0, withdrawn: 1, without_record: 0, message } },
  });
  await userEvent.click(exportButton());

  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.getByText("Tasks being written to the dataset: 4.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const sent = http.calls.filter((call) => call.method === "POST");
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toMatch(/\/projects\/9\/project_export\/$/);
  expect(sent[0].body).toEqual({});
});

test.each([
  [
    "nothing to export",
    { body: { exported: 0, without_final_answer: 2, message: "No tasks to export! 2 finished tasks have no final answer and are left out." } },
    "No tasks to export! 2 finished tasks have no final answer and are left out.",
  ],
  ["an archived project", { status: 403, body: { message: "This Project is archived!" } }, "This Project is archived!"],
  ["a server error", { status: 500, body: {} }, "The export could not be started (error 500)."],
])("the export says so for %s", async (_name, exported, sentence) => {
  await open({ exported });
  await userEvent.click(exportButton());
  expect(await screen.findByText(sentence)).toBeInTheDocument();
  expect(screen.queryByText(/Tasks being written/)).not.toBeInTheDocument();
});

// card P5-4a
test.each([5, 6])("role %i has the way to the Hugging Face export, which opens its window", async (role) => {
  await open({ role });
  await userEvent.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
  expect(await screen.findByRole("dialog", { name: "Export to Hugging Face" })).toBeInTheDocument();
  expect(within(screen.getByRole("dialog")).getByText("Keep or drop")).toBeInTheDocument();
});

test("a manager has no way to the Hugging Face export", async () => {
  await open({ role: 4 });
  expect(screen.queryByRole("button", { name: "Export to Hugging Face" })).not.toBeInTheDocument();
});
