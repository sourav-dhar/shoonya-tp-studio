/**
 * The "Answers" page of a project with custom questions (card P3-5b): counts and shares per question, agreement with
 * its number of tasks or the reason it is hidden, the reviewer change rate, and the downloads.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import AnswersPage from "./AnswersPage";
import stats from "./__fixtures__/stats.json";
import keepDrop from "./__fixtures__/presets/web_text_keep_drop.json";

const PROJECT = { id: 9, title: "Keep or drop", project_type: "CustomAnnotation" };
const TOO_FEW = "fewer than 30 tasks with two or more answers";

let http;
afterEach(() => http.restore());

const copy = (change) => {
  const data = JSON.parse(JSON.stringify(stats));
  change?.(data);
  return data;
};
const question = (data, name) => data.questions.find((q) => q.name === name);

function open({ role = 5, answer = { body: stats }, form, project = { body: PROJECT }, extra = {} } = {}) {
  http = mockHttp({
    "GET /projects/9/schema/stats/": answer,
    "GET /projects/9/schema/": form || { body: { active: { version: 2, schema: keepDrop } } },
    "GET /projects/9": project,
    "GET /projects/9/schema/disagreements/": {
      body: { schema_version: 2, questions: [], tasks: [{ task_id: 17, annotations: 2, questions: [] }], next: null, checked: 1 },
    },
    ...extra,
  });
  return renderWithProviders(<AnswersPage />, { route: "/projects/9/answers", path: "/projects/:id/answers", role });
}

const card = (title) => screen.findByRole("region", { name: title });
const rowOf = (region, table, name) =>
  within(within(region).getByRole("table", { name: table })).getByRole("row", { name: new RegExp(`^${name}`) });

test("reads the statistics of this project and names it", async () => {
  open();
  expect(await screen.findByRole("heading", { level: 1, name: "Answers" })).toBeInTheDocument();
  expect(await screen.findByText("Keep or drop")).toBeInTheDocument();
  expect(http.calls.map((c) => c.key)).toContain("GET /projects/9/schema/stats/");
});

test("sums the project up in figures", async () => {
  open();
  await card("Keep this document?");
  const summary = screen.getByRole("group", { name: "Summary" });
  expect(summary).toHaveTextContent("Tasks with answers214");
  expect(summary).toHaveTextContent("Answers handed in428");
  expect(summary).toHaveTextContent("Reviews accepted40");
  expect(summary).toHaveTextContent("Median time per answer1 min 35 s");
});

test("renders counts and shares for each option, with colour names", async () => {
  open();
  const region = await card("Keep this document?");
  const keep = rowOf(region, "Answers per option", "Keep");
  expect(keep).toHaveTextContent("300");
  expect(keep).toHaveTextContent("70%");
  expect(await within(keep).findByText("Green")).toBeInTheDocument();
  const drop = rowOf(region, "Answers per option", "Drop");
  expect(drop).toHaveTextContent("128");
  expect(drop).toHaveTextContent("30%");
  expect(within(drop).getByText("Red")).toBeInTheDocument();
});

test("a removed option is marked, a tiny share is not rounded to nothing, several ticks are explained", async () => {
  open();
  const region = await card("Why drop it?");
  expect(rowOf(region, "Answers per option", "Adult content")).toHaveTextContent("removed from the form");
  expect(rowOf(region, "Answers per option", "Other")).toHaveTextContent("<1%");
  expect(region).toHaveTextContent("add up to more than 100%");
});

test("a rating shows the answers at each level", async () => {
  open();
  const region = await card("Content quality");
  expect(rowOf(region, "Answers per level", "1 · Very poor")).toHaveTextContent("10");
  expect(rowOf(region, "Answers per level", "4")).toHaveTextContent("47%");
});

test("shows agreement with n, or the reason it is hidden", async () => {
  open();
  const decision = await card("Keep this document?");
  expect(decision).toHaveTextContent("alpha 0.82 on 214 tasks: good agreement");
  expect(decision).toHaveTextContent("92% on 214 tasks");

  const corrected = await card("Corrected text");
  expect(corrected).toHaveTextContent(`Not shown: ${TOO_FEW} (4 so far).`);
  expect(corrected).not.toHaveTextContent(/good agreement|fair agreement|low agreement/);
});

test("low and fair agreement are not called good, and a value is never rounded up into a better one", async () => {
  const data = copy((d) => {
    question(d, "decision").agreement.alpha.value = 0.7999;
  });
  open({ answer: { body: data } });
  expect(await card("Keep this document?")).toHaveTextContent("alpha 0.79 on 214 tasks: fair agreement");
  const rating = await card("Content quality");
  expect(rating).toHaveTextContent("alpha 0.69 on 214 tasks: fair agreement");
  expect(rating).toHaveTextContent("alpha -0.04 on 214 tasks: no better than chance");
  expect(rating).toHaveTextContent("0.6 points");
});

test("agreement per ticked option has its own reading or reason", async () => {
  open();
  const region = await card("Why drop it?");
  const table = "Agreement on each option";
  expect(rowOf(region, table, "Spam or advertising")).toHaveTextContent("0.71");
  expect(rowOf(region, table, "Spam or advertising")).toHaveTextContent("fair agreement");
  expect(rowOf(region, table, "Menus, cookie notices, boilerplate")).toHaveTextContent("low agreement");
  expect(rowOf(region, table, "Adult content")).toHaveTextContent(`Not shown: ${TOO_FEW}.`);
  expect(rowOf(region, table, "Other")).toHaveTextContent("Not shown: no variation.");
  expect(region).toHaveTextContent("74% on 61 tasks");
});

test("every reason the server gives is shown", async () => {
  const data = copy((d) => {
    question(d, "decision").agreement = {
      percent_agreement: { value: null, reason: "too much to compute in time" },
      alpha: { value: null, reason: "no variation" },
    };
  });
  open({ answer: { body: data } });
  const region = await card("Keep this document?");
  expect(region).toHaveTextContent("Not shown: too much to compute in time.");
  expect(region).toHaveTextContent("Not shown: no variation.");
  expect(region).toHaveTextContent("Every answer compared was the same");
});

test("a kind of question without a measure says so", async () => {
  open();
  const note = await card("Comment (optional)");
  expect(note).toHaveTextContent("37 answers");
  expect(note).toHaveTextContent("Agreement is not measured for this kind of question.");
  expect(within(note).queryByRole("table")).not.toBeInTheDocument();
});

test("shows how often reviewers changed an answer", async () => {
  open();
  expect(await card("Keep this document?")).toHaveTextContent("Reviewers changed 6 of 40 reviewed answers (15%).");
  expect(await card("Why drop it?")).toHaveTextContent("Reviewers changed 0 of 12 reviewed answers (0%).");
  expect(await card("Comment (optional)")).toHaveTextContent("No reviewed answers yet.");
  const removed = await card("Corrected text");
  expect(removed).toHaveTextContent("Removed from the form");
  expect(removed).toHaveTextContent("Not measured for a removed question.");
});

test("says so when the figures are not complete", async () => {
  open({ answer: { body: copy((d) => (d.complete = false)) } });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "These figures are not complete. The server stopped at its size or time limit"
  );
});

test("says nothing about completeness when the figures are complete", async () => {
  open();
  await card("Keep this document?");
  expect(screen.queryByText(/not complete/)).not.toBeInTheDocument();
});

test("a project with one annotator per task is told there is nothing to compare", async () => {
  const data = copy((d) => {
    d.required_annotators_per_task = 1;
    d.questions.forEach((q) => (q.tasks_with_two_or_more = 0));
  });
  open({ answer: { body: data } });
  expect(await screen.findByText(/one annotator per task, so there is nothing to compare/)).toBeInTheDocument();
});

test("a project nobody has answered yet", async () => {
  const data = copy((d) => {
    Object.assign(d, { tasks: 0, annotations: 0, reviews: 0, median_seconds_per_task: null });
    d.questions = [{ ...question(d, "decision"), answers: 0, tasks_with_two_or_more: 0 }];
    d.questions[0].options.forEach((o) => (o.count = 0));
    d.questions[0].agreement = { alpha: { value: null, reason: TOO_FEW } };
    d.questions[0].review = { compared: 0, changed: 0, rate: null };
  });
  open({ answer: { body: data } });
  const region = await card("Keep this document?");
  expect(region).toHaveTextContent("No answers yet.");
  expect(region).not.toHaveTextContent("%");
  expect(screen.getByRole("group", { name: "Summary" })).toHaveTextContent("Not recorded");
});

test("the form's colours are not needed to show the figures", async () => {
  open({ form: { status: 500, body: {} } });
  const region = await card("Keep this document?");
  expect(rowOf(region, "Answers per option", "Keep")).toHaveTextContent("300");
  expect(within(region).queryByText("Green")).not.toBeInTheDocument();
});

test.each([
  [403, { message: "no" }, "Only the organisation's owner, admins and the workspace's manager can see these figures."],
  [404, { message: "This project has no custom questions." }, "This project has no custom questions."],
  [404, { detail: "Not found." }, "This project was not found, or you cannot see it."],
])("a %i is explained and offers no downloads", async (status, body, sentence) => {
  open({ answer: { status, body } });
  expect(await screen.findByRole("alert")).toHaveTextContent(sentence);
  expect(screen.queryByRole("button", { name: /Download/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
});

test.each([
  [429, "Too many requests for these figures. Wait a minute, then try again."],
  [500, "The figures could not be loaded."],
])("after a %i the person can try again", async (status, sentence) => {
  let tries = 0;
  open({ answer: () => (++tries === 1 ? { status, body: {} } : { body: stats }) });
  expect(await screen.findByRole("alert")).toHaveTextContent(sentence);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await card("Keep this document?")).toBeInTheDocument();
});

test("an answer that does not hold the figures is not shown as figures", async () => {
  open({ answer: { body: {} } });
  expect(await screen.findByRole("alert")).toHaveTextContent("The figures could not be loaded.");
});

test.each(["JSONL", "CSV"])("the %s button requests that export_type", async (type) => {
  open({
    extra: {
      [`GET /projects/9/download/?export_type=${type}`]: { status: 404, body: { rows: 0, message: "Nothing yet." } },
    },
  });
  await card("Keep this document?");
  await userEvent.click(screen.getByRole("button", { name: `Download ${type}` }));
  await waitFor(() =>
    expect(http.calls.map((c) => c.key)).toContain(`GET /projects/9/download/?export_type=${type}`)
  );
  expect(await screen.findByText("Nothing yet.")).toBeInTheDocument();
});

test("a manager sees the figures, with the downloads switched off", async () => {
  open({ role: 4 });
  await card("Keep this document?");
  expect(screen.getByRole("button", { name: "Download CSV" })).toBeDisabled();
});

test("one reason for every option is said once, not on a row each", async () => {
  const data = copy((d) => {
    const drop = question(d, "drop_reasons");
    drop.tasks_with_two_or_more = 10;
    const none = { value: null, reason: TOO_FEW };
    drop.agreement = {
      jaccard: none,
      alpha_by_option: Object.fromEntries(drop.options.map((o) => [o.code, none])),
    };
  });
  open({ answer: { body: data } });
  const region = await card("Why drop it?");
  expect(region).toHaveTextContent(`Agreement on each option is not shown for any option: ${TOO_FEW}.`);
  expect(within(region).queryByRole("table", { name: "Agreement on each option" })).not.toBeInTheDocument();
});

test("does not claim the answers are free of the reviewer, and says what a change rate cannot see", async () => {
  open();
  const region = await card("Keep this document?");
  expect(screen.getByText(/An answer sent back in review and handed in again/)).toBeInTheDocument();
  expect(screen.queryByText(/before any review/)).not.toBeInTheDocument();
  expect(region).toHaveTextContent("Corrections made after work was sent back are not counted.");
});

test("a small gap or a rare change is not rounded to none, nor almost all to all", async () => {
  const data = copy((d) => {
    question(d, "quality").agreement.mean_absolute_difference.value = 0.033;
    question(d, "decision").review = { compared: 500, changed: 1, rate: 0.002 };
    question(d, "quality").review = { compared: 200, changed: 199, rate: 0.995 };
  });
  open({ answer: { body: data } });
  expect(await card("Keep this document?")).toHaveTextContent("1 of 500 reviewed answers (<1%).");
  const rating = await card("Content quality");
  expect(rating).toHaveTextContent("less than 0.1 points");
  expect(rating).toHaveTextContent("199 of 200 reviewed answers (99%).");
});

test("alpha is explained, and the table of options says how many tasks it rests on", async () => {
  open();
  expect(await card("Keep this document?")).toHaveTextContent("1 means they always agree");
  const several = await card("Why drop it?");
  expect(several).toHaveTextContent("1 means they always agree");
  expect(several).toHaveTextContent(
    "Up to 61 tasks answered by two or more. An option added or removed part-way uses fewer, never fewer than 30."
  );
});

test("trying again keeps the keyboard on the page", async () => {
  let tries = 0;
  open({ answer: () => (++tries === 1 ? { status: 500, body: {} } : { body: stats }) });
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(screen.getByRole("heading", { level: 1, name: "Answers" })).toHaveFocus();
});

test("ends with the tasks where annotators disagree", async () => {
  open();
  await card("Keep this document?");
  const list = screen.getByRole("region", { name: "Tasks where annotators disagree" });
  expect(await within(list).findByRole("link", { name: "Task 17" })).toHaveAttribute("href", "/projects/9/Alltask/17");
});

test("the list is not asked for when the figures are refused", async () => {
  open({ answer: { status: 403, body: {} } });
  await screen.findByRole("alert");
  expect(http.calls.map((c) => c.key).join()).not.toContain("disagreements");
});
