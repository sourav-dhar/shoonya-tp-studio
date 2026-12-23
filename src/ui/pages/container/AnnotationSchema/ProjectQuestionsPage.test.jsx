/* eslint-disable testing-library/no-node-access -- a control's helper text and a row are reached from the DOM */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProjectQuestionsPage from "./ProjectQuestionsPage";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import {
  box,
  button,
  choose,
  field,
  icon,
  list,
  option,
  question,
  queryButton,
  replaceText,
  restore,
  server,
  textField,
} from "../../../../test-utils/schemaBuilder";

// Card P2-3: the "Questions" page of a running custom project. The server is the authority (schema_views.py and
// annotation_schema/evolution.py of the backend): GET /projects/<id>/schema/ gives the active version, the diff route
// is a dry run, and publishing sends the version the form was loaded from.

jest.setTimeout(30000);

const PROJECT_PATH = "GET /projects/7";
const SCHEMA_PATH = "GET /projects/7/schema/";
const DIFF_PATH = "POST /projects/7/schema/diff/";
const PUBLISH_PATH = "POST /projects/7/schema/";
const COLUMNS_PATH = "GET /data/instances/3/columns/";

const PROJECT = {
  id: 7,
  title: "Web pages",
  project_type: "CustomAnnotation",
  is_archived: false,
  datasets: [{ instance_id: 3, instance_name: "Pages" }],
};

const WARNING =
  "Answers given before keep it, also when an annotation is saved again. It is no longer shown, so it cannot be chosen or taken out, and it cannot be put back.";

const option_ = (code, label, extra = {}) => ({ code, label, ...extra });

/** A stored schema as the server gives it: with its marks of what was removed. */
const stored = () => ({
  format: 1,
  title: "Keep or drop",
  fields: [textField("text", { type: "long_text", source: "text", primary: true })],
  questions: [
    {
      name: "decision",
      title: "Keep it?",
      type: "single_choice",
      options: [option_("keep", "Keep", { hotkey: "k" }), option_("drop", "Drop", { hotkey: "d" })],
    },
    {
      name: "why",
      title: "Why drop it?",
      type: "multi_choice",
      visible_when: { question: "decision", any_of: ["drop"] },
      options: [
        option_("spam", "Spam"),
        option_("adult", "Adult content"),
        option_("old_reason", "Old reason", { deprecated: true }),
      ],
    },
    { name: "question_1", title: "গোপন", type: "text", retired: true },
  ],
});

const schemaAnswer = (over = {}) => ({
  active: { version: 1, schema: stored(), created_at: "2026-12-20T10:00:00Z", created_by: { id: 5, username: "owner" } },
  versions: [{ version: 1, created_at: "2026-12-20T10:00:00Z", change_count: 0 }],
  has_annotations: true,
  ...over,
});

const change = (kind, path, extra = {}) => ({ kind, path, allowed: true, reason: "", warning: "", ...extra });

const diffAnswer = (changes, over = {}) => ({
  current_version: 1,
  has_annotations: true,
  allowed: changes.every((c) => c.allowed),
  changes,
  usage: { decision: { keep: 8, drop: 4 }, why: { spam: 1, adult: 12, old_reason: 2 } },
  answers: { decision: 12, why: 4, question_1: 0 },
  usage_complete: true,
  ...over,
});

beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(restore);

function open(routes = {}) {
  server.http = mockHttp({
    [PROJECT_PATH]: { body: PROJECT },
    [SCHEMA_PATH]: { body: schemaAnswer() },
    [COLUMNS_PATH]: { body: [{ key: "text", kinds: ["str"], samples: [] }] },
    ...routes,
  });
  const user = userEvent.setup();
  renderWithProviders(<ProjectQuestionsPage />, { route: "/projects/7/questions", path: "/projects/:id/questions", role: 5 });
  return user;
}

const loaded = () => screen.findByText("Check changes", { selector: "button" });
const sentTo = (path) => server.http.calls.filter((c) => c.key.startsWith(`${path}`) && c.method === "POST");
const diffs = () => sentTo(DIFF_PATH);
const publishes = () => server.http.calls.filter((c) => c.method === "POST" && c.url.endsWith("/projects/7/schema/"));
const publishButton = (n = 2) => screen.getByText(`Publish version ${n}`, { selector: "button" });
const checkChanges = async (user) => {
  const before = diffs().length;
  await user.click(button("Check changes"));
  await waitFor(() => expect(diffs()).toHaveLength(before + 1));
  await screen.findByText("Check changes", { selector: "button" });
  return diffs().pop().body;
};
const changes = () => screen.getByRole("list", { name: "Changes" });
const readOnly = (element) => element.readOnly === true;
/** A list that cannot be opened. */
const isLocked = async (user, element) => {
  await user.click(element);
  const open_ = screen.queryByRole("listbox");
  if (open_) await user.keyboard("{Escape}");
  return !open_;
};

test("codes, names, types and fields are read-only after annotations, with the reason shown", async () => {
  const user = open();
  await loaded();
  expect(screen.getByRole("heading", { level: 1, name: "Questions" })).toBeInTheDocument();
  expect(screen.getByText(/This project has annotations/)).toBeInTheDocument();

  const first = field(1);
  expect(readOnly(box("Name", first))).toBe(true);
  expect(await isLocked(user, list("Dataset column", first))).toBe(true);
  expect(await isLocked(user, list("Shown as", first))).toBe(true);
  expect(readOnly(box("Title", first))).toBe(false);
  expect(icon("Remove field 1")).toBeDisabled();
  expect(queryButton("Add a field by hand")).not.toBeInTheDocument();
  expect(within(first).getByText(/the tasks hold this field's text/)).toBeInTheDocument();

  const q = question(1);
  expect(readOnly(box("Name", q))).toBe(true);
  expect(await isLocked(user, list("Answer type", q))).toBe(true);
  expect(readOnly(box("Question", q))).toBe(false);
  expect(readOnly(box("Code (a-z, 0-9, _)", option(1, 1)))).toBe(true);
  expect(readOnly(box("Label", option(1, 1)))).toBe(false);
  expect(within(q).getByText(/annotations already use them/)).toBeInTheDocument();
  expect(within(q).getAllByTestId("LockOutlinedIcon").length).toBeGreaterThan(0);
  // a condition cannot be given to a question that had none
  expect(queryButton("Add a condition", q)).not.toBeInTheDocument();
  expect(await isLocked(user, list("Earlier question", question(2)))).toBe(true);

  // what is added now is not locked
  await user.click(button("Add option", q));
  expect(readOnly(box("Code (a-z, 0-9, _)", option(1, 3)))).toBe(false);
  await user.click(button("Add question"));
  expect(readOnly(box("Name", question(3)))).toBe(false);
  expect(await isLocked(user, list("Answer type", question(3)))).toBe(false);
});

test("everything can be changed before the first annotation", async () => {
  open({ [SCHEMA_PATH]: { body: schemaAnswer({ has_annotations: false }) } });
  await loaded();
  expect(screen.queryByText(/This project has annotations/)).not.toBeInTheDocument();
  expect(readOnly(box("Name", field(1)))).toBe(false);
  expect(readOnly(box("Code (a-z, 0-9, _)", option(1, 1)))).toBe(false);
  expect(icon("Remove field 1")).toBeEnabled();
  expect(button("Add a field by hand")).toBeInTheDocument();
});

test("the server's marks are not shown or sent, and nothing offers to put a removed item back", async () => {
  const user = open({ [DIFF_PATH]: { body: diffAnswer([]) } });
  await loaded();
  expect(screen.queryByDisplayValue("Old reason")).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue("গোপন")).not.toBeInTheDocument();
  expect(screen.queryByText(/put back|restore/i, { selector: "button" })).not.toBeInTheDocument();

  const body = await checkChanges(user);
  expect(body.expected_version).toBe(1);
  expect(body.schema.questions.map((q) => q.name)).toEqual(["decision", "why"]);
  expect(body.schema.questions[1].options.map((o) => o.code)).toEqual(["spam", "adult"]);
  expect(JSON.stringify(body.schema)).not.toMatch(/retired|deprecated/);
  expect(await screen.findByText(/nothing to publish/)).toBeInTheDocument();
  expect(publishButton()).toBeDisabled();
});

test("a new question or option does not take the name or code of a removed one", async () => {
  const user = open({ [DIFF_PATH]: { body: diffAnswer([]) } });
  await loaded();
  await user.click(button("Add question"));
  // question_1 is the name of a removed question
  expect(box("Name", question(3)).value).toBe("question_2");
  await user.click(button("Add option", question(2)));
  await replaceText(user, box("Label", option(2, 3)), "Old reason!");
  expect(box("Code (a-z, 0-9, _)", option(2, 3)).value).toBe("old_reason_2");
});

test("removing an option shows it will be deprecated, with its usage count", async () => {
  const user = open({
    [DIFF_PATH]: {
      body: diffAnswer([change("option_deprecated", "questions.why.options.adult", { warning: WARNING })]),
    },
  });
  await loaded();
  await user.click(icon("Remove option 2"));
  await checkChanges(user);
  const items = within(changes()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0]).toHaveTextContent("Option “Adult content” of “Why drop it?” will be removed (deprecated)");
  expect(items[0]).toHaveTextContent("Warning");
  expect(items[0]).toHaveTextContent("12 annotations use this option.");
  expect(items[0]).toHaveTextContent("it cannot be put back");
});

test("counts that are not complete are lower bounds", async () => {
  const user = open({
    [DIFF_PATH]: {
      body: diffAnswer([change("question_retired", "questions.why", { warning: WARNING })], { usage_complete: false }),
    },
  });
  await loaded();
  await checkChanges(user);
  expect(changes()).toHaveTextContent("At least 4 annotations answer this question.");
});

test("a refused change disables Publish and names the rule", async () => {
  const reason = "This cannot change once there are annotations. Add a new question instead.";
  const user = open({
    [DIFF_PATH]: {
      body: diffAnswer([
        change("title_changed", "title"),
        change("question_changed", "questions.decision.type", { allowed: false, reason }),
      ]),
    },
  });
  await loaded();
  expect(publishButton()).toBeDisabled();
  await checkChanges(user);
  expect(screen.getByText("1 of 2 changes is refused.", { exact: false })).toBeInTheDocument();
  // the refused one first
  const items = within(changes()).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent("Refused");
  expect(items[0]).toHaveTextContent("Question “Keep it?”: type changed");
  expect(items[0]).toHaveTextContent(reason);
  expect(items[1]).toHaveTextContent("Allowed");
  expect(publishButton()).toBeDisabled();
});

test("Publish is off until the check is about the form on screen", async () => {
  const user = open({ [DIFF_PATH]: { body: diffAnswer([change("title_changed", "title")]) } });
  await loaded();
  await checkChanges(user);
  expect(publishButton()).toBeEnabled();
  await replaceText(user, box("Form title"), "Another title");
  expect(publishButton()).toBeDisabled();
  expect(screen.getByText("You have changed the form since this check. Check it again.")).toBeInTheDocument();
});

test("publish sends expected_version and shows the new version", async () => {
  let version = 1;
  const next = () =>
    schemaAnswer(
      version === 1
        ? {}
        : {
            active: { ...schemaAnswer().active, version: 2 },
            versions: [...schemaAnswer().versions, { version: 2, created_at: "2026-12-23T10:00:00Z", change_count: 1 }],
          }
    );
  const user = open({
    [SCHEMA_PATH]: () => ({ body: next() }),
    [DIFF_PATH]: { body: diffAnswer([change("option_added", "questions.why.options.machine_translation")]) },
    [PUBLISH_PATH]: () => {
      version = 2;
      return { status: 201, body: { version: 2 } };
    },
  });
  await loaded();
  await user.click(button("Add option", question(2)));
  await replaceText(user, box("Label", option(2, 3)), "Machine translation");
  const checked = await checkChanges(user);
  expect(changes()).toHaveTextContent("New option “Machine translation” in “Why drop it?”");
  await user.click(publishButton());
  expect(await screen.findByText("Version 2 is published.")).toBeInTheDocument();
  expect(publishes()).toHaveLength(1);
  expect(publishes()[0].body).toEqual({ schema: checked.schema, expected_version: 1 });
  // loaded again from the server, and what went into it is still said
  expect(await screen.findByText("Publish version 3", { selector: "button" })).toBeDisabled();
  expect(screen.getByText("New option “Machine translation” in “Why drop it?”")).toBeInTheDocument();
  const history = screen.getByRole("region", { name: "History" });
  const rows = within(history).getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("Version 2 (in use)");
  expect(rows[0]).toHaveTextContent("1 change");
  expect(rows[1]).toHaveTextContent("Version 1");
  expect(rows[1]).toHaveTextContent("first version");
});

test("publishing a removal asks first, with the warning", async () => {
  const user = open({
    [DIFF_PATH]: {
      body: diffAnswer([change("option_deprecated", "questions.why.options.adult", { warning: WARNING })]),
    },
    [PUBLISH_PATH]: { status: 201, body: { version: 2 } },
  });
  await loaded();
  await user.click(icon("Remove option 2"));
  await checkChanges(user);
  await user.click(publishButton());
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("cannot be put back");
  await user.click(button("Not yet", dialog));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(publishes()).toHaveLength(0);
  await user.click(publishButton());
  await user.click(button("Publish", screen.getByRole("dialog")));
  await waitFor(() => expect(publishes()).toHaveLength(1));
});

test("a 409 offers to reload the latest version and keeps the user's draft visible", async () => {
  let loads = 0;
  const user = open({
    [SCHEMA_PATH]: () => {
      loads += 1;
      return { body: schemaAnswer(loads > 1 ? { active: { ...schemaAnswer().active, version: 2 } } : {}) };
    },
    [DIFF_PATH]: { body: diffAnswer([change("title_changed", "title")]) },
    [PUBLISH_PATH]: {
      status: 409,
      body: { message: "The questions were changed in the meantime. Load them again, then publish.", current_version: 2 },
    },
  });
  await loaded();
  await replaceText(user, box("Form title"), "My draft title");
  await checkChanges(user);
  await user.click(publishButton());
  expect(await screen.findByText(/were changed in the meantime/)).toBeInTheDocument();
  expect(box("Form title").value).toBe("My draft title");
  expect(publishButton()).toBeDisabled();
  expect(loads).toBe(1);

  await user.click(button("Reload the latest version"));
  await user.click(button("Reload", screen.getByRole("dialog")));
  expect(await screen.findByText("Publish version 3", { selector: "button" })).toBeInTheDocument();
  expect(box("Form title").value).toBe("Keep or drop");
  expect(screen.queryByText(/were changed in the meantime/)).not.toBeInTheDocument();
});

test("a publish refused because annotations arrived lists what is refused", async () => {
  const reason = "A field cannot be added or removed once there are annotations: the tasks hold the fields' text.";
  const user = open({
    [SCHEMA_PATH]: { body: schemaAnswer({ has_annotations: false }) },
    [DIFF_PATH]: { body: diffAnswer([change("title_changed", "title")], { has_annotations: false }) },
    [PUBLISH_PATH]: {
      status: 409,
      body: {
        message: "Some of these changes cannot be made now that there are annotations.",
        current_version: 1,
        changes: [change("field_removed", "fields.text", { allowed: false, reason })],
      },
    },
  });
  await loaded();
  await replaceText(user, box("Form title"), "New");
  await checkChanges(user);
  await user.click(publishButton());
  expect(await screen.findByText(reason)).toBeInTheDocument();
  expect(changes()).toHaveTextContent("Field “text” removed");
  expect(publishButton()).toBeDisabled();
});

test("problems of the server are shown beside their controls", async () => {
  const user = open({
    [DIFF_PATH]: {
      status: 400,
      body: {
        message: "The questions are not valid.",
        problems: [{ path: "questions[0].title", code: "empty", message: "This may not be empty." }],
        more: 0,
      },
    },
  });
  await loaded();
  await user.clear(box("Question", question(1)));
  await checkChanges(user);
  expect(await screen.findByText("The questions are not valid.")).toBeInTheDocument();
  expect(within(question(1)).getByText("This may not be empty.")).toBeInTheDocument();
  expect(publishButton()).toBeDisabled();
});

test.each([
  [429, { detail: "Request was throttled. Expected available in 20 seconds." }, /Expected available in 20 seconds/],
  [403, { message: "This project is archived." }, /This project is archived/],
  [500, {}, /could not be checked/],
])("a check answered with %i says why and leaves Publish off", async (status, body, words) => {
  const user = open({ [DIFF_PATH]: { status, body } });
  await loaded();
  await checkChanges(user);
  expect(await screen.findByText(words)).toBeInTheDocument();
  expect(publishButton()).toBeDisabled();
});

test("Discard my changes brings back the version in use", async () => {
  const user = open();
  await loaded();
  expect(queryButton("Discard my changes")).not.toBeInTheDocument();
  await user.click(icon("Remove option 2"));
  await user.click(button("Discard my changes"));
  await user.click(button("Discard", screen.getByRole("dialog")));
  expect(await screen.findByDisplayValue("Adult content")).toBeInTheDocument();
});

test.each([
  ["a project without custom questions", { [SCHEMA_PATH]: { status: 404, body: { message: "This project has no custom questions." } } }, "This project has no custom questions."],
  ["somebody who cannot change the project", { [SCHEMA_PATH]: { body: { active: { version: 1, schema: stored() } } } }, "Only people who can change this project can edit its questions."],
  ["an archived project", { [PROJECT_PATH]: { body: { ...PROJECT, is_archived: true } } }, "This project is archived, so its questions cannot be changed."],
])("%s gets no form", async (_who, routes, words) => {
  open(routes);
  expect(await screen.findByText(words)).toBeInTheDocument();
  expect(queryButton("Check changes")).not.toBeInTheDocument();
});

test("a failed load can be tried again", async () => {
  let loads = 0;
  const user = open({
    [SCHEMA_PATH]: () => {
      loads += 1;
      return loads === 1 ? { status: 500, body: {} } : { body: schemaAnswer() };
    },
  });
  await user.click(await screen.findByText("Try again", { selector: "button" }));
  expect(await loaded()).toBeInTheDocument();
});

// ---- after the independent review ----

test("a new question does not take the name of one removed in this draft, and its answers with it", async () => {
  const user = open({ [DIFF_PATH]: { body: diffAnswer([]) } });
  await loaded();
  await user.click(icon("Remove question 2"));
  await user.click(button("Remove it", screen.getByRole("dialog")));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await user.click(button("Add question"));
  await replaceText(user, box("Question", question(2)), "Why");
  expect(box("Name", question(2)).value).toBe("why_2");
  // typed by hand it is said what it would do
  await replaceText(user, box("Name", question(2)), "why");
  expect(within(question(2)).getByText(/answers are stored under it/)).toBeInTheDocument();
});

test("a new option does not take the code of a removed one, unless it is the same answer again", async () => {
  const user = open();
  await loaded();
  // question 2's, the second "Remove option 2" of the page
  await user.click(option(2, 2).querySelector('button[aria-label="Remove option 2"]'));
  await user.click(button("Add option", question(2)));
  await replaceText(user, box("Label", option(2, 2)), "Adult!");
  expect(box("Code (a-z, 0-9, _)", option(2, 2)).value).toBe("adult_2");
  await replaceText(user, box("Code (a-z, 0-9, _)", option(2, 2)), "adult");
  expect(within(option(2, 2)).getByText(/had this code/)).toBeInTheDocument();
});

test("a condition removed by mistake can be added again, as it was", async () => {
  const user = open({ [DIFF_PATH]: { body: diffAnswer([]) } });
  await loaded();
  await user.click(button("Remove condition", question(2)));
  await user.click(button("Add the condition again", question(2)));
  const body = await checkChanges(user);
  expect(body.schema.questions[1].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
});

const titleChange = { [DIFF_PATH]: { body: diffAnswer([change("title_changed", "title")]) } };

async function publishATitle(user) {
  await loaded();
  await replaceText(user, box("Form title"), "New title");
  await checkChanges(user);
  await user.click(publishButton());
}

test("a reload that fails says so and keeps the draft", async () => {
  let loads = 0;
  const user = open({
    ...titleChange,
    [SCHEMA_PATH]: () => {
      loads += 1;
      return loads === 1 ? { body: schemaAnswer() } : { status: 500, body: {} };
    },
    [PUBLISH_PATH]: { status: 409, body: { message: "changed", current_version: 2 } },
  });
  await publishATitle(user);
  await user.click(await screen.findByText("Reload the latest version", { selector: "button" }));
  await user.click(button("Reload", screen.getByRole("dialog")));
  expect(await screen.findByText(/could not be loaded. Try again/)).toBeInTheDocument();
  expect(box("Form title").value).toBe("New title");
});

test("a version that was published but cannot be read back keeps Publish off", async () => {
  let loads = 0;
  const user = open({
    ...titleChange,
    [SCHEMA_PATH]: () => {
      loads += 1;
      return loads === 1 ? { body: schemaAnswer() } : { status: 500, body: {} };
    },
    [PUBLISH_PATH]: { status: 201, body: { version: 2 } },
  });
  await publishATitle(user);
  expect(await screen.findByText("Version 2 is published.")).toBeInTheDocument();
  expect(await screen.findByText(/could not be read back/)).toBeInTheDocument();
  expect(publishButton()).toBeDisabled();
  expect(screen.queryByText("Publishing…")).not.toBeInTheDocument();
});

test("what is typed while the version is being published is not thrown away", async () => {
  let release;
  const user = open({ ...titleChange, [PUBLISH_PATH]: { status: 201, body: { version: 2 } } });
  const through = global.fetch;
  global.fetch = (url, init) => {
    if (init?.method !== "POST" || !String(url).endsWith("/projects/7/schema/")) return through(url, init);
    return new Promise((resolve) => {
      release = () => resolve(through(url, init));
    });
  };
  await publishATitle(user);
  // the button keeps the keyboard focus while it is busy
  expect(screen.getByText("Publishing…", { selector: "button" })).toHaveFocus();
  await replaceText(user, box("Form title"), "Typed meanwhile");
  release();
  expect(await screen.findByText("Version 2 is published.")).toBeInTheDocument();
  expect(screen.getByText(/after you pressed Publish is not in it/)).toBeInTheDocument();
  expect(box("Form title").value).toBe("Typed meanwhile");
  expect(screen.getByText("Publish version 2", { selector: "button" })).toBeDisabled();
});

test("a publish refused because annotations arrived offers to reload, without false counts", async () => {
  const user = open({
    [SCHEMA_PATH]: { body: schemaAnswer({ has_annotations: false }) },
    [DIFF_PATH]: {
      body: diffAnswer([change("title_changed", "title")], { has_annotations: false, usage: {}, answers: { decision: 0 } }),
    },
    [PUBLISH_PATH]: {
      status: 409,
      body: {
        message: "Some of these changes cannot be made now that there are annotations.",
        changes: [change("question_changed", "questions.decision.type", { allowed: false, reason: "Not now." })],
      },
    },
  });
  await publishATitle(user);
  expect(await screen.findByText(/Annotations have been saved since this page was loaded/)).toBeInTheDocument();
  expect(screen.queryByText(/No annotations/)).not.toBeInTheDocument();
});

test("after Discard the focus is on the page's heading", async () => {
  const user = open();
  await loaded();
  await user.click(icon("Remove option 2"));
  await user.click(button("Discard my changes"));
  await user.click(button("Discard", screen.getByRole("dialog")));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});

// card P8-2: suggested answers (backend evolution.py: what is fixed once there are annotations)
describe("suggested answers", () => {
  const suggested = () => {
    const schema = stored();
    schema.fields.push({ name: "guess", title: "Guess", type: "metadata", source: "guess" });
    Object.assign(schema.questions[0], { suggestion_field: "guess" });
    return schema;
  };
  const answer = (over) => schemaAnswer({ active: { ...schemaAnswer().active, schema: suggested() }, ...over });
  const locked = (name, scope) => expect(list(name, scope)).toHaveAccessibleDescription("Locked");

  test("after annotations the suggestion and the answers it is read with are fixed, and the page says so", async () => {
    open({ [SCHEMA_PATH]: { body: answer() } });
    await screen.findByText("Question 1", { selector: "h3" });
    locked(/^Suggested answer from/, question(1));
    expect(question(1)).toHaveTextContent(/answers are compared with the suggestion that was shown/);
    expect(button("Add option", question(1))).toBeDisabled();
    expect(question(1).querySelector('button[aria-label="Remove option 1"]')).toBeDisabled();
    // the words of an answer can still change, and a question without a suggestion takes new answers
    expect(box("Label", option(1, 1))).not.toHaveAttribute("readonly");
    expect(button("Add option", question(2))).toBeEnabled();
    expect(question(2)).toHaveTextContent(/A suggestion cannot be added/);
    expect(question(2).querySelector("label[id*='suggestion']")).toBeNull();
  });

  test("a new question of an annotated project is told that publishing fixes its suggestion", async () => {
    open({ [SCHEMA_PATH]: { body: answer() } });
    await screen.findByText("Question 1", { selector: "h3" });
    const user = userEvent.setup();
    await user.click(button("Add question"));
    await choose(user, question(3), /^Suggested answer from/, "Guess");
    expect(question(3)).toHaveTextContent(/This project already has annotations: once published, these lists are locked/);
    expect(question(3)).not.toHaveTextContent(/Once someone has annotated/);
  });

  test("before the first annotation they can be changed, and the builder sends them as they were", async () => {
    open({
      [SCHEMA_PATH]: { body: answer({ has_annotations: false }) },
      [DIFF_PATH]: { body: diffAnswer([change("title_changed", "title")], { has_annotations: false }) },
    });
    await screen.findByText("Question 1", { selector: "h3" });
    expect(button("Add option", question(1))).toBeEnabled();
    expect(question(1)).toHaveTextContent(/Once someone has annotated/);
    await userEvent.setup().click(button("Check changes"));
    await waitFor(() => expect(server.http.calls.some((c) => c.method === "POST")).toBe(true));
    const sent = server.http.calls.find((c) => c.method === "POST").body.schema;
    expect(sent.questions[0].suggestion_field).toBe("guess");
  });
});
