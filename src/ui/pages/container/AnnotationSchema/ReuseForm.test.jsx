/* eslint-disable testing-library/no-node-access -- the file input is hidden and a download is an anchor's click */
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SchemaBuilder from "./SchemaBuilder";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import {
  PRESETS_PATH,
  PREVIEW_PATH,
  VALID,
  box,
  button,
  choice,
  choose,
  icon,
  question,
  form,
  option,
  refused,
  replaceText,
  restore,
  server,
  textField,
} from "../../../../test-utils/schemaBuilder";

// Card P2-5: start from another project's form, and save or load a form as a JSON file. The server is the authority:
// GET /projects/<id>/schema/ answers 404 for a project the caller cannot see, and a file is checked by the preview route.

jest.setTimeout(30000);

const LIST_PATH = "GET /projects/projects_list/optimized/";
const OLD_LIST_PATH = "GET /projects/";
const SCHEMA_PATH = "GET /projects/12/schema/";

const PROJECTS = [
  { id: 12, title: "Dialects <b>one</b>", project_type: "CustomAnnotation" },
  { id: 9, title: "Older form", project_type: "CustomAnnotation", is_archived: true },
];

const theirs = () =>
  form(
    [
      choice("decision", ["keep", "drop"]),
      { name: "gone", title: "Gone question", type: "text", retired: true },
      {
        ...choice("why", ["spam", "other"], {
          type: "multi_choice",
          visible_when: { question: "decision", any_of: ["drop"] },
        }),
        options: [
          { code: "spam", label: "Spam" },
          { code: "past", label: "Past option", deprecated: true },
          { code: "other", label: "Other" },
        ],
      },
    ],
    [textField("text")]
  );

beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(restore);

function open(routes = {}, props = {}) {
  server.http = mockHttp({
    [PRESETS_PATH]: { body: [] },
    [PREVIEW_PATH]: { body: VALID },
    [LIST_PATH]: { body: PROJECTS },
    [SCHEMA_PATH]: { body: { active: { version: 3, schema: theirs() } } },
    ...routes,
  });
  const user = userEvent.setup();
  renderWithProviders(<SchemaBuilder {...props} />, { route: "/annotation-schema/new", role: 5 });
  return user;
}

/** Holds the answers of requests whose address contains `part` until they are released; keeps their bodies. */
function hold(part) {
  const held = { bodies: [], waiting: [] };
  const through = global.fetch;
  global.fetch = (url, init) => {
    if (!String(url).includes(part)) return through(url, init);
    held.bodies.push(init?.body);
    return new Promise((resolve) => held.waiting.push(() => resolve(through(url, init))));
  };
  held.release = async () => {
    await waitFor(() => expect(held.waiting.length).toBeGreaterThan(0));
    held.waiting.splice(0).forEach((answer) => answer());
  };
  return held;
}

const calls = (method) => server.http.calls.filter((c) => c.method === method);
const paths = () => server.http.calls.map((c) => new URL(c.url).pathname);
const projectBox = () => box("Project with custom questions");
const useProject = () => button("Start from this project's form");
const fileInput = () => document.querySelector('input[type="file"]');
const pick = (text, name = "mine.form.json") =>
  userEvent.upload(fileInput(), new File([text], name, { type: "application/json" }));

async function chooseProject(user, name) {
  await user.click(projectBox());
  await user.click(await screen.findByRole("option", { name }));
}

describe("another project's form", () => {
  test("the projects are asked for only when the list is opened", async () => {
    const user = open();
    await screen.findByText("Use this form", { selector: "button" });
    expect(paths()).toEqual(["/projects/schema/presets/"]);
    expect(useProject()).toBeDisabled();
    await user.click(projectBox());
    expect(await screen.findByRole("option", { name: "Dialects <b>one</b> (project 12)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Older form (project 9, archived)" })).toBeInTheDocument();
    const asked = server.http.calls.find((c) => c.url.includes("projects_list"));
    expect(new URL(asked.url).search).toBe("?project_type=CustomAnnotation");
  });

  test("loads the form without what was removed, and says so", async () => {
    const user = open();
    await chooseProject(user, /Dialects/);
    await user.click(useProject());
    expect(await screen.findByText(/Loaded the form of “Dialects <b>one<\/b>”\./)).toHaveTextContent(
      "1 removed question and 1 removed option were left out."
    );
    expect(box(/^Form title/)).toHaveValue("A form");
    expect(screen.queryAllByText(/^Question \d+$/, { selector: "h3" })).toHaveLength(2);
    expect(screen.queryByDisplayValue("Gone question")).toBeNull();
    expect(screen.queryByDisplayValue("Past option")).toBeNull();
    expect(box(/^Label/, option(2, 2))).toHaveValue("Other");
    await user.click(button("Check the form"));
    await screen.findByText("The server found no problems.");
    const sent = calls("POST").pop().body.schema;
    expect(JSON.stringify(sent)).not.toMatch(/retired|deprecated/);
    expect(sent.questions[1].visible_when).toEqual({ question: "decision", any_of: ["drop"] });
  });

  test("asks before it replaces a form the person changed", async () => {
    const user = open();
    await replaceText(user, box(/^Form title/), "Mine");
    await chooseProject(user, /Dialects/);
    await user.click(useProject());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Dialects <b>one</b>");
    await user.click(button("Keep my form", dialog));
    expect(box(/^Form title/)).toHaveValue("Mine");
    expect(screen.queryByText(/Loaded the form of/)).toBeNull();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(useProject());
    await user.click(button("Replace it", await screen.findByRole("dialog")));
    expect(box(/^Form title/)).toHaveValue("A form");
    expect(screen.getByText(/Loaded the form of/)).toBeInTheDocument();
  });

  test.each([
    ["a project the caller cannot see", { status: 404, body: { detail: "Not found." } }, "Not found."],
    [
      "a project without questions",
      { status: 404, body: { message: "This project has no custom questions." } },
      "This project has no custom questions.",
    ],
    ["an answer that is not a form", { body: { active: {} } }, "could not be read."],
  ])("changes nothing for %s", async (_what, answer, said) => {
    const user = open({ [SCHEMA_PATH]: answer });
    await chooseProject(user, /Dialects/);
    await user.click(useProject());
    const alert = await screen.findByText(/The form of that project could not be read\./);
    expect(alert).toHaveTextContent(said);
    expect(box(/^Form title/)).toHaveValue("");
  });

  test("an administrator, whom the short list refuses, gets the other list", async () => {
    const user = open({
      [LIST_PATH]: { status: 400, body: { message: "Please Login!" } },
      [OLD_LIST_PATH]: { body: [...PROJECTS, { id: 3, title: "Audio", project_type: "AudioTranscription" }] },
    });
    await user.click(projectBox());
    expect(await screen.findByRole("option", { name: /Older form/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Audio/ })).toBeNull();
  });

  test("says when the list cannot be read, and asks again the next time", async () => {
    let works = false;
    const user = open({
      [LIST_PATH]: () => (works ? { body: PROJECTS } : { status: 500, body: {} }),
    });
    await user.click(projectBox());
    expect(await screen.findByText("Your projects could not be read. Close this and open it to try again.")).toBeInTheDocument();
    works = true;
    await user.keyboard("{Escape}");
    await user.tab();
    await user.click(projectBox());
    expect(await screen.findByRole("option", { name: /Older form/ })).toBeInTheDocument();
  });
});

describe("loading a file", () => {
  const mine = () => form([choice("decision", ["keep", "drop"])]);

  test("is checked by the server first, then fills the form", async () => {
    const user = open();
    await pick(JSON.stringify(theirs()));
    expect(await screen.findByText(/Loaded the file “mine\.form\.json”\./)).toHaveTextContent(
      "1 removed question and 1 removed option were left out."
    );
    expect(box(/^Form title/)).toHaveValue("A form");
    // checked as written, then as it is taken
    const check = calls("POST").pop();
    expect(Object.keys(check.body)).toEqual(["schema"]);
    expect(JSON.stringify(check.body)).not.toMatch(/retired|deprecated/);
    // nothing was asked about projects
    expect(paths()).not.toContain("/projects/projects_list/optimized/");
    await replaceText(user, box(/^Form title/), "Mine");
    // the same file can be chosen again
    await pick(JSON.stringify(theirs()));
    await user.click(button("Replace it", await screen.findByRole("dialog")));
    expect(box(/^Form title/)).toHaveValue("A form");
  });

  test("that the server refuses changes nothing and lists the problems", async () => {
    const user = open({ [PREVIEW_PATH]: refused(["questions[0].title", "This is required."]) });
    await replaceText(user, box(/^Form title/), "Mine");
    // a title that would throw if it were turned into text
    await pick('{"questions":[{"title":{"toString":1}}]}');
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This file was not loaded. The questions are not valid.");
    expect(alert).toHaveTextContent("Question 1, title: This is required.");
    expect(box(/^Form title/)).toHaveValue("Mine");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test.each([
    ["a body the server will not parse", { status: 400, body: { message: "A key appears twice." } }, "A key appears twice."],
    ["an unreachable server", { status: 503, body: {} }, "The questions could not be checked."],
  ])("changes nothing for %s", async (_what, answer, said) => {
    open({ [PREVIEW_PATH]: answer });
    await pick(JSON.stringify(mine()));
    expect(await screen.findByRole("alert")).toHaveTextContent(`This file was not loaded. ${said}`);
    expect(box(/^Form title/)).toHaveValue("");
  });

  test.each([
    ["that is not JSON", "<View/>", "This file is not a JSON file."],
    ["over 64 KB", " ".repeat(65537), "This file is larger than 64 KB"],
  ])("%s is refused without asking the server", async (_what, text, said) => {
    open();
    await pick(text);
    expect(await screen.findByRole("alert")).toHaveTextContent(said);
    expect(calls("POST")).toHaveLength(0);
  });

  test("a very deeply nested file is refused and changes nothing", async () => {
    open({ [PREVIEW_PATH]: { status: 400, body: { message: "The request is nested too deeply." } } });
    await pick(`{"title":${"[".repeat(30000)}${"]".repeat(30000)}}`);
    expect(await screen.findByRole("alert")).toHaveTextContent("This file was not loaded.");
    expect(box(/^Form title/)).toHaveValue("");
    expect(screen.queryByText("Checking the file.")).toBeNull();
  });

  test("keys such as __proto__ reach the server as keys and change no object", async () => {
    open({ [PREVIEW_PATH]: refused(["__proto__", "This key is not part of the schema format."]) });
    await pick('{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}');
    await screen.findByRole("alert");
    expect({}.polluted).toBeUndefined();
    expect(Object.keys(calls("POST")[0].body.schema)).toEqual(["__proto__", "constructor"]);
  });

  test("markup in the file is shown as the text it is", async () => {
    const hostile = '<img src=x onerror="window.__pwned=1">';
    open();
    await pick(JSON.stringify({ ...mine(), title: hostile, instructions: hostile }));
    await screen.findByText(/Loaded the file/);
    expect(box(/^Form title/)).toHaveValue(hostile);
    expect(document.querySelector("img")).toBeNull();
  });

  test("the server is sent the file as it is written, so that its parser judges it", async () => {
    open({ [PREVIEW_PATH]: { status: 400, body: { message: "A key appears twice in the same object." } } });
    const sentAs = hold("/preview/");
    const text = '{"format":1,"title":"A","title":"B","fields":[],"questions":[{"type":"number","min":1e400}]}';
    await pick(`\uFEFF${text}`);
    await sentAs.release();
    expect(await screen.findByRole("alert")).toHaveTextContent("This file was not loaded. A key appears twice");
    expect(sentAs.bodies).toEqual([`{"schema":${text}}`]);
  });

  test("a file with removed parts is checked as written first, then without them", async () => {
    open();
    const sentAs = hold("/preview/");
    const text = JSON.stringify(theirs());
    await pick(text);
    await sentAs.release();
    await waitFor(() => expect(sentAs.bodies).toHaveLength(2));
    await sentAs.release();
    await screen.findByText(/Loaded the file/);
    expect(sentAs.bodies[0]).toBe(`{"schema":${text}}`);
    expect(sentAs.bodies[1]).not.toMatch(/retired|deprecated/);
  });

  test("a file with removed parts that the server cannot read is refused after the first check", async () => {
    open({ [PREVIEW_PATH]: { status: 400, body: { message: "A number is too large." } } });
    await pick(JSON.stringify(theirs()));
    expect(await screen.findByRole("alert")).toHaveTextContent("This file was not loaded. A number is too large.");
    expect(calls("POST")).toHaveLength(1);
  });

  test("problems of a file with removed parts say that the numbers skip them", async () => {
    open({ [PREVIEW_PATH]: refused(["questions[1].title", "This is required."]) });
    await pick(JSON.stringify(theirs()));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 removed question and 1 removed option were left out.");
  });

  test("a file that is not UTF-8 is refused", async () => {
    open();
    fireEvent.change(fileInput(), {
      target: { files: [new File([new Uint8Array([0x7b, 0x22, 0xe9, 0x22, 0x3a, 0x31, 0x7d])], "latin1.json")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("This file is not UTF-8 text.");
    expect(calls("POST")).toHaveLength(0);
  });

  test("an error list goes when another form is loaded", async () => {
    const user = open({
      [PRESETS_PATH]: { body: [{ id: "p", title: "Ready one", description: "", schema: mine() }] },
    });
    await screen.findByText("Use this form", { selector: "button" });
    await pick("not json");
    await screen.findByRole("alert");
    await choose(user, document.body, /^Ready-made form/, "Ready one");
    await user.click(button("Use this form"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("answers that arrive late", () => {
  const ready = () => ({
    [PRESETS_PATH]: {
      body: [{ id: "p", title: "Ready one", description: "", schema: form([choice("decision", ["keep", "drop"])]) }],
    },
  });
  const useReady = async (user) => {
    await choose(user, document.body, /^Ready-made form/, "Ready one");
    await user.click(button("Use this form"));
  };
  const fromFile = () => JSON.stringify({ ...form([choice("decision", ["yes", "no"])]), title: "From the file" });

  test.each([
    ["a project's form", "/12/schema/", async (user) => {
      await chooseProject(user, /Dialects/);
      await user.click(useProject());
    }],
    ["a file", "/preview/", () => pick(fromFile())],
  ])("%s asks before it replaces what was typed while it was on its way", async (_what, part, start) => {
    const user = open();
    const held = hold(part);
    await start(user);
    await replaceText(user, box(/^Form title/), "Typed meanwhile");
    await held.release();
    const dialog = await screen.findByRole("dialog");
    await user.click(button("Keep my form", dialog));
    expect(box(/^Form title/)).toHaveValue("Typed meanwhile");
  });

  test.each([
    ["a project's form", "/12/schema/", async (user) => {
      await chooseProject(user, /Dialects/);
      await user.click(useProject());
    }],
    ["a file", "/preview/", () => pick(fromFile())],
  ])("%s is dropped when a ready-made form was chosen meanwhile", async (_what, part, start) => {
    const user = open(ready());
    await screen.findByText("Use this form", { selector: "button" });
    const held = hold(part);
    await start(user);
    await useReady(user);
    await held.release();
    await waitFor(() => expect(screen.queryByText(/Checking the file|Reading the project/)).toBeNull());
    expect(box(/^Form title/)).toHaveValue("A form");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/^Loaded/)).toBeNull();
  });

  test("is still offered when the ready-made form was asked for and then declined", async () => {
    const user = open(ready());
    await screen.findByText("Use this form", { selector: "button" });
    await replaceText(user, box(/^Form title/), "Mine");
    const held = hold("/preview/");
    await pick(fromFile());
    await useReady(user);
    await user.click(button("Keep my form", await screen.findByRole("dialog")));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await held.release();
    await user.click(button("Replace it", await screen.findByRole("dialog")));
    expect(box(/^Form title/)).toHaveValue("From the file");
  });

  test("waits for an open question instead of taking its place", async () => {
    const user = open();
    await replaceText(user, box(/^Form title/), "Mine");
    await user.click(button("Add question"));
    await replaceText(user, box(/^Question$/, question(1)), "Typed question");
    const held = hold("/preview/");
    await pick(fromFile());
    await user.click(icon("Remove question 1"));
    const dialog = await screen.findByRole("dialog");
    await held.release();
    await waitFor(() => expect(screen.queryByText("Checking the file.")).toBeNull());
    expect(dialog).toHaveTextContent("Remove question 1?");
    await user.click(button("Keep it", dialog));
    expect(await screen.findByText("Replace your form?")).toBeInTheDocument();
  });

  test("the buttons keep the keyboard focus while an answer is on its way", async () => {
    const user = open();
    await chooseProject(user, /Dialects/);
    const held = hold("/12/schema/");
    await user.click(useProject());
    expect(useProject()).not.toBeDisabled();
    expect(useProject()).toHaveAttribute("aria-disabled", "true");
    expect(button("Load a form file")).not.toBeDisabled();
    await user.click(useProject());
    expect(held.waiting).toHaveLength(1);
    await held.release();
    await screen.findByText(/Loaded the form of/);
    expect(useProject()).not.toHaveAttribute("aria-disabled");
  });
});

describe("the list of projects", () => {
  test("is not replaced by the shorter list after a failure", async () => {
    const user = open({ [LIST_PATH]: { status: 500, body: {} } });
    await user.click(projectBox());
    await screen.findByText(/could not be read/);
    expect(paths().filter((path) => path === "/projects/")).toEqual([]);
  });

  test("says what the administrator's list leaves out", async () => {
    const user = open({
      [LIST_PATH]: { status: 400, body: { message: "Please Login!" } },
      [OLD_LIST_PATH]: { body: PROJECTS },
    });
    await user.click(projectBox());
    await screen.findByRole("option", { name: /Older form/ });
    expect(screen.getByText("Your role is shown only published projects that are not archived.")).toBeInTheDocument();
  });

  test("says that nothing matches what was typed, not that there is nothing", async () => {
    const user = open();
    await user.click(projectBox());
    await screen.findByRole("option", { name: /Older form/ });
    await user.type(projectBox(), "zzz");
    expect(screen.getByText("No project matches.")).toBeInTheDocument();
  });
});

describe("saving a file", () => {
  let saved;
  let clicked;
  beforeEach(() => {
    saved = [];
    URL.createObjectURL = jest.fn((blob) => {
      saved.push(blob);
      return "blob:x";
    });
    URL.revokeObjectURL = jest.fn();
    clicked = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
      saved.name = this.download;
    });
  });
  afterEach(() => {
    clicked.mockRestore();
    delete URL.createObjectURL;
    delete URL.revokeObjectURL;
  });

  const textOf = (blob) =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
    });
  const save = () => button("Save the form as a file");

  test("checks the form with the server, then saves exactly what was checked", async () => {
    const user = open();
    await chooseProject(user, /Dialects/);
    await user.click(useProject());
    await screen.findByText(/Loaded the form of/);
    fireEvent.click(save());
    expect(await screen.findByText("Saved as A-form.form.json.")).toBeInTheDocument();
    expect(saved.name).toBe("A-form.form.json");
    const written = JSON.parse(await textOf(saved[0]));
    expect(written).toEqual(calls("POST").pop().body.schema);
    expect(written.format).toBe(1);
    expect(JSON.stringify(written)).not.toMatch(/retired|deprecated|"id"|nameTyped/);
    expect(saved[0].type).toBe("application/json");
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x"), { timeout: 3000 });
    // a changed form is not the saved one any more
    await replaceText(user, box(/^Form title/), "Changed");
    expect(screen.getByText("Saved as A-form.form.json. Changes made since you pressed Save are not in it.")).toBeInTheDocument();
  });

  test("saves nothing while the server has problems with the form", async () => {
    open({ [PREVIEW_PATH]: refused(["title", "This text must not be empty."]) });
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("Form title: This text must not be empty.");
    expect(screen.getByText("The form was not saved: a file is made only from a form without problems.")).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test.each([429, 503])("does not blame the form when the server did not check it (%s)", async (status) => {
    open({ [PREVIEW_PATH]: { status, body: {} } });
    fireEvent.click(save());
    expect(await screen.findByText("The form was not saved, because the server did not check it.")).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test("a saved file loads again as the same form", async () => {
    const user = open();
    await chooseProject(user, /Dialects/);
    await user.click(useProject());
    await screen.findByText(/Loaded the form of/);
    fireEvent.click(save());
    await screen.findByText(/^Saved as/);
    const text = await textOf(saved[0]);
    await replaceText(user, box(/^Form title/), "Changed");
    await pick(text);
    await user.click(button("Replace it", await screen.findByRole("dialog")));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button("Check the form"));
    await screen.findByText("The server found no problems.");
    expect(calls("POST").pop().body.schema).toEqual(JSON.parse(text));
  });
});
