import React from "react";
import { screen, within } from "@testing-library/react";
import { Link } from "react-router-dom";
import {
  DATASET,
  chooseOption,
  env,
  gets,
  inTurn,
  open,
  posts,
  press,
  settle,
  tick,
  toPreview,
  fakeClock,
} from "./__fixtures__/wizard";
import { HOSTILE_COLUMNS, HOSTILE_ROWS, PROGRESS, SHA, checked, imported, inspectOf, mappable } from "./__fixtures__/jobs";

// Card P4-3b: columns, sample, licence, the import with its progress, and what comes after it.

fakeClock();

const heading = (name) => screen.queryByRole("heading", { level: 2, name });
const keep = (name) => screen.getByRole("checkbox", { name: `Keep ${name}` });
const keyBox = (name) => screen.getByRole("textbox", { name: `Key for ${name}` });
const mainText = () => screen.getByRole("button", { name: /Main text column/ });
const language = () => screen.getByRole("button", { name: /Language of the records/ });
const acknowledge = () => screen.getByRole("checkbox", { name: /I have checked the licence/ });
const start = () => screen.getByRole("button", { name: "Start the import" });
const imports = () => posts().filter((call) => call.body.kind === "import");
const count = (label) => screen.getByText(label, { selector: "dt" }).nextElementSibling; // eslint-disable-line testing-library/no-node-access

async function toStart(user) {
  await toPreview(user);
  await chooseOption(user, language(), "Kokborok");
  await user.click(acknowledge());
}

async function startImport(user) {
  await toStart(user);
  await press(start());
}

it("offers the columns after the preview: scalar ones kept, keys slugged, the main text chosen", async () => {
  const { user } = open();
  await toPreview(user);
  expect(heading("4. Columns")).toBeInTheDocument();
  expect(heading("5. Sample and filters")).toBeInTheDocument();
  expect(heading("6. Confirm and start")).toBeInTheDocument();
  expect(heading("7. Import")).toBeNull();
  expect(keep("url")).toBeChecked();
  expect(keep("tags")).not.toBeChecked();
  expect(keep("Top Label")).toBeChecked();
  expect(keyBox("Top Label")).toHaveValue("top_label");
  expect(keyBox("__proto__")).toHaveValue("proto");
  // the main text is always kept, under the key the server wants
  expect(keep("text")).toBeChecked();
  expect(keep("text")).toBeDisabled();
  expect(keyBox("text")).toHaveValue("text");
  expect(keyBox("text")).toHaveAttribute("readonly");
  expect(mainText()).toHaveTextContent("text");
  expect(screen.queryByText(/not built yet/)).toBeNull();
});

it("Start stays disabled until the licence is acknowledged", async () => {
  const { user } = open();
  await toPreview(user);
  await chooseOption(user, language(), "Kokborok");
  expect(start()).toBeDisabled();
  await user.click(acknowledge());
  expect(start()).toBeEnabled();
  await user.click(acknowledge());
  expect(start()).toBeDisabled();
  expect(imports()).toHaveLength(0);
});

it("shows the licence where it is acknowledged, as the repository states it", async () => {
  const { user } = open();
  await toPreview(user);
  const confirm = screen.getByRole("region", { name: "6. Confirm and start" });
  expect(within(confirm).getByText("odc-by")).toBeInTheDocument();
  expect(within(confirm).getByText(/stored with every row/)).toBeInTheDocument();
});

it("warns that an unknown licence is for private use only", async () => {
  const inspect = inspectOf({ license: null });
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect })) } });
  await toPreview(user);
  const confirm = screen.getByRole("region", { name: "6. Confirm and start" });
  expect(within(confirm).getByText(/No licence is stated/)).toHaveTextContent("only for private use");
});

it("will not start without a language, and takes the focus to it", async () => {
  const { user } = open();
  await toPreview(user);
  await user.click(acknowledge());
  await press(start());
  expect(language()).toHaveFocus();
  expect(screen.getByText("Choose the language of the records.")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("The import has not started. 1 thing above needs a change.");
  expect(imports()).toHaveLength(0);
});

it("sends exactly what was chosen: columns, text, id, language, sample, seed, filters and duplicates", async () => {
  const { user } = open();
  await toPreview(user);
  await chooseOption(user, language(), "Kokborok");
  await user.click(keep("url"));
  await user.clear(keyBox("Top Label"));
  await user.type(keyBox("Top Label"), "label");
  await chooseOption(user, screen.getByRole("button", { name: /External id column/ }), "url");
  await user.clear(screen.getByRole("textbox", { name: /^Rows at most/ }));
  await user.type(screen.getByRole("textbox", { name: /^Rows at most/ }), "500");
  await chooseOption(user, screen.getByRole("button", { name: /How rows are chosen/ }), "Random rows");
  const seed = screen.getByRole("textbox", { name: /^Seed/ });
  expect(seed.value).toMatch(/^\d+$/);
  await user.clear(seed);
  await user.type(seed, "7");
  await press(screen.getByRole("button", { name: "Add a filter" }));
  const column = () => screen.getByRole("button", { name: /Filter 1 column/ });
  expect(column()).toHaveFocus();
  await chooseOption(user, column(), "language_score");
  await user.type(screen.getByRole("textbox", { name: /Filter 1 value/ }), "0.9");
  await user.click(screen.getByRole("checkbox", { name: /nearly the same/ }));
  await user.click(acknowledge());
  await press(start());
  expect(imports().map((call) => call.body)).toEqual([
    {
      dataset_instance_id: 7,
      kind: "import",
      repo_id: "HuggingFaceFW/fineweb-2",
      revision: SHA,
      config: "trp_Latn",
      split: "train",
      mapping: {
        columns: Object.fromEntries([
          ["text", "text"],
          ["language_score", "language_score"],
          ["Top Label", "label"],
          ["__proto__", "proto"],
        ]),
        text_column: "text",
        external_id_column: "url",
        language: "Kokborok",
      },
      options: {
        row_cap: 500,
        mode: "random",
        seed: 7,
        filters: [{ column: "language_score", op: "min", value: 0.9 }],
        dedupe: { exact: true, near: true },
        license_acknowledged: true,
      },
    },
  ]);
});

it("can take a filter away again, and the focus goes to the button that adds one", async () => {
  const { user } = open();
  await toPreview(user);
  await press(screen.getByRole("button", { name: "Add a filter" }));
  await press(screen.getByRole("button", { name: "Remove filter 1" }));
  expect(screen.queryByRole("button", { name: /Filter 1 column/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Add a filter" })).toHaveFocus();
});

it("lets another column be the main text", async () => {
  const { user } = open();
  await toPreview(user);
  await chooseOption(user, mainText(), "url");
  expect(keyBox("url")).toHaveValue("text");
  expect(keyBox("text")).toHaveValue("text_2");
  expect(keep("text")).toBeEnabled();
});

it("renders hostile column names as text in every list, and keeps __proto__ a column", async () => {
  const preview = mappable({ preview: { columns: HOSTILE_COLUMNS, rows: HOSTILE_ROWS } });
  const { user, baseElement } = open({ routes: { "GET /hub/imports/12/": inTurn(preview) } });
  await toPreview(user);
  await user.click(mainText());
  /* eslint-disable testing-library/no-node-access -- the point is which elements exist */
  expect(baseElement.querySelectorAll("img, a, script, iframe, [onerror]")).toHaveLength(0);
  expect(screen.getByRole("option", { name: "<img src=x onerror=window.__pwned=1>" })).toBeInTheDocument();
  expect(window.__pwned).toBeUndefined();
});

it("progress shows counts and Cancel sends the cancel request", async () => {
  const running = imported({ state: "running", progress: { accepted: 120, fetched: 200, filtered: 80 } });
  const { user } = open({
    routes: {
      "GET /hub/imports/13/": inTurn(running, imported({ state: "cancel_requested", progress: { accepted: 150 } }), imported({ state: "cancelled", progress: { accepted: 150, fetched: 210 } })),
      "POST /hub/imports/13/cancel/": { body: imported({ state: "cancel_requested", progress: { accepted: 120 } }) },
    },
  });
  await startImport(user);
  expect(heading("7. Import")).toBeInTheDocument();
  expect(screen.getByText("Waiting for the import to start.")).toBeInTheDocument();
  expect(start()).toHaveAttribute("aria-disabled", "true");
  await tick(2000);
  await settle();
  expect(screen.getByText("Importing.")).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("120");
  expect(count("Rows fetched")).toHaveTextContent("200");
  expect(count("Left out by the filters")).toHaveTextContent("80");
  await press(screen.getByRole("button", { name: "Cancel the import" }));
  expect(posts().map((call) => call.url)).toContainEqual(expect.stringMatching(/\/hub\/imports\/13\/cancel\/$/));
  expect(screen.getByText(/Cancelling the import/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "7. Import" })).toHaveFocus();
  // the import still counts as running until the server says it stopped
  expect(start()).toHaveAttribute("aria-disabled", "true");
  await tick(3000);
  await tick(4500);
  await settle();
  expect(screen.getByText("The import was cancelled. Rows already saved stay in the dataset.")).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("150");
  expect(screen.getByRole("link", { name: "Open the dataset's items" })).toHaveAttribute("href", "/datasets/7");
});

it("shows the result counts and leads on to the items and to a project", async () => {
  const done = imported({ state: "done", options: { row_cap: 1000, dedupe: { near: true } }, progress: PROGRESS });
  const { user } = open({ routes: { "GET /hub/imports/13/": inTurn(done) } });
  await startImport(user);
  await tick(2000);
  await settle();
  expect(screen.getByText("The import is finished.")).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("500");
  expect(count("Rows fetched")).toHaveTextContent("900");
  expect(count("Left out by the filters")).toHaveTextContent("120");
  expect(count("Already imported before")).toHaveTextContent("40");
  expect(count("Duplicates: the same text")).toHaveTextContent("3");
  expect(count("Duplicates: nearly the same text")).toHaveTextContent("2");
  expect(count("Could not be saved")).toHaveTextContent("1");
  expect(count("Long values cut")).toHaveTextContent("4");
  expect(count("Unreadable characters replaced")).toHaveTextContent("6");
  expect(screen.getByText(/900 of the 1,000 rows asked for were found/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open the dataset's items" })).toHaveAttribute("href", "/datasets/7");
  expect(screen.getByRole("link", { name: "Create a project from this dataset" })).toHaveAttribute(
    "href",
    "/create-annotation-project/3?dataset=7"
  );
  expect(screen.queryByRole("button", { name: "Cancel the import" })).toBeNull();
  // another import may be started
  expect(start()).toHaveAttribute("aria-disabled", "false");
});

it("shows zeros when nothing was saved, and offers no project", async () => {
  const done = imported({ state: "done", progress: { fetched: 30, accepted: 0, already_imported: 30 } });
  const { user } = open({ routes: { "GET /hub/imports/13/": inTurn(done) } });
  await startImport(user);
  await tick(2000);
  await settle();
  expect(count("Rows saved")).toHaveTextContent("0");
  expect(count("Already imported before")).toHaveTextContent("30");
  expect(screen.queryByText("Duplicates: nearly the same text", { selector: "dt" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Create a project from this dataset" })).toBeNull();
});

it("shows why an import failed, as text, and what it had saved", async () => {
  const error_message = "<b>Hugging Face asked for fewer requests.</b>";
  const failed = imported({ state: "failed", error_message, progress: { accepted: 5, fetched: 5 } });
  const { user } = open({ routes: { "GET /hub/imports/13/": inTurn(failed) } });
  await startImport(user);
  await tick(2000);
  await settle();
  expect(screen.getByRole("alert")).toHaveTextContent(error_message);
  expect(screen.getByText("Rows saved before it failed stay in the dataset.")).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("5");
});

it("says when the daily limit is reached and when to try again", async () => {
  const body = {
    message: "The daily limit of imported rows of your organisation is reached (0 rows left).",
    rows_left: 0,
    retry_at: "2026-12-23T10:00:00Z",
  };
  const answer = ({ body: sent }) =>
    sent.kind === "import" ? { status: 429, body } : { status: 201, body: sent.kind === "inspect" ? checked() : mappable() };
  const { user } = open({ routes: { "POST /hub/imports/": answer } });
  await startImport(user);
  expect(screen.getByRole("alert")).toHaveTextContent(/daily limit .* \(0 rows left\)\. It can start again after .*2026/);
  expect(start()).toHaveAttribute("aria-disabled", "false");
});

it.each([
  [503, { message: "The job could not be started. Try again later." }, "Import from Hugging Face is not switched on"],
  [400, { message: "options.row_cap must be a whole number from 1 to 5000." }, "from 1 to 5000"],
])("shows the refusal of status %s when the import is started", async (status, body, text) => {
  const answer = ({ body: sent }) =>
    sent.kind === "import" ? { status, body } : { status: 201, body: sent.kind === "inspect" ? checked() : mappable() };
  const { user } = open({ routes: { "POST /hub/imports/": answer } });
  await startImport(user);
  expect(screen.getByRole("alert")).toHaveTextContent(text);
});

it("when another import runs (409), says so and shows the one of this dataset", async () => {
  const answer = ({ body: sent }) =>
    sent.kind === "import"
      ? { status: 409, body: { message: "Another import of your organisation is still running." } }
      : { status: 201, body: sent.kind === "inspect" ? checked() : mappable() };
  let asked = 0;
  const list = () => ({ body: { count: 1, results: (asked += 1) > 1 ? [imported({ state: "running" })] : [] } });
  const { user } = open({
    routes: {
      "POST /hub/imports/": answer,
      "GET /hub/imports/": list,
      "GET /hub/imports/13/": inTurn(imported({ state: "running", progress: { accepted: 9 } })),
    },
  });
  await startImport(user);
  await tick(2000);
  await settle();
  expect(screen.getByRole("button", { name: "Cancel the import" })).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("9");
});

it("when another dataset's import runs (409), shows the refusal", async () => {
  const answer = ({ body: sent }) =>
    sent.kind === "import"
      ? { status: 409, body: { message: "Another import of your organisation is still running." } }
      : { status: 201, body: sent.kind === "inspect" ? checked() : mappable() };
  const { user } = open({ routes: { "POST /hub/imports/": answer } });
  await startImport(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Another import of your organisation is still running.");
});

it("shows an import that is still running when the page is opened again, with Cancel", async () => {
  const jobs = [
    imported({ id: 20, kind: "preview", state: "running" }),
    imported({ state: "running", progress: { accepted: 42 } }),
  ];
  open({ jobs, routes: { "GET /hub/imports/13/": inTurn(imported({ state: "running", progress: { accepted: 43 } })) } });
  await settle();
  expect(heading("Import in progress")).toBeInTheDocument();
  expect(count("Rows saved")).toHaveTextContent("42");
  expect(screen.getByRole("button", { name: "Cancel the import" })).toBeInTheDocument();
  await tick(2000);
  await settle();
  expect(count("Rows saved")).toHaveTextContent("43");
  expect(env.http.calls.find((call) => call.url.includes("dataset_instance_id=7"))).toBeDefined();
});

it("shows nothing of finished imports when the page is opened", async () => {
  open({ jobs: [imported({ state: "done", progress: PROGRESS })] });
  await settle();
  expect(screen.queryByText("Rows saved")).toBeNull();
  expect(gets("/hub/imports/13/")).toHaveLength(0);
});

it("asks for no jobs of a dataset of another type", async () => {
  open({ dataset: { ...DATASET, dataset_type: "SentenceText" } });
  await settle();
  expect(env.http.calls.filter((call) => call.url.includes("/hub/"))).toHaveLength(0);
});

it("keeps the running import on the page when the repository is changed, and drops the mapping", async () => {
  const { user } = open({ routes: { "GET /hub/imports/13/": inTurn(imported({ state: "running" })) } });
  await startImport(user);
  await user.type(screen.getByRole("textbox", { name: /^Repository/ }), "x");
  expect(heading("4. Columns")).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel the import" })).toBeInTheDocument();
});

it("drops a finished result when the repository is changed", async () => {
  const { user } = open({ routes: { "GET /hub/imports/13/": inTurn(imported({ state: "done", progress: PROGRESS })) } });
  await startImport(user);
  await tick(2000);
  await settle();
  await user.type(screen.getByRole("textbox", { name: /^Repository/ }), "x");
  expect(screen.queryByText("Rows saved")).toBeNull();
});

it("says so when the languages cannot be read, and reads them again on request", async () => {
  let tries = 0;
  const languages = () => ((tries += 1) === 1 ? { status: 500, body: {} } : { body: [["Kokborok", "Kokborok"]] });
  const { user } = open({ routes: { "GET /projects/language_choices/": languages } });
  await toPreview(user);
  expect(screen.getByText("The list of languages could not be read.")).toBeInTheDocument();
  await press(screen.getByRole("button", { name: "Read it again" }));
  await chooseOption(user, language(), "Kokborok");
  expect(language()).toHaveTextContent("Kokborok");
});

// Review of pull request 61: what is followed after a refused Start may be a colleague's import.

const theirs = (over = {}) =>
  imported({
    state: "running",
    repo_id: "other/colleague-data",
    config: "cfg_x",
    split: "validation",
    progress: { accepted: 9 },
    ...over,
  });

/** A page whose Start is answered by `onImport`, with `theirs` in the list once it was pressed. */
function openWithAnother(onImport) {
  let pressed = false;
  const answer = ({ body }) => {
    if (body.kind !== "import") return { status: 201, body: body.kind === "inspect" ? checked() : mappable() };
    pressed = true;
    return onImport();
  };
  return open({
    routes: {
      "POST /hub/imports/": answer,
      "GET /hub/imports/": () => ({ body: { count: 1, results: pressed ? [theirs()] : [] } }),
      "GET /hub/imports/13/": inTurn(theirs()),
    },
  });
}

const importRegion = () => screen.getByRole("region", { name: "7. Import" });
const offline = () => {
  throw new Error("offline");
};

it.each([
  [
    "a 409",
    () => ({ status: 409, body: { message: "Another import of your organisation is still running." } }),
    "Another import of your organisation is still running.",
  ],
  ["a lost answer", offline, "The server could not be reached."],
  ["a 502", () => ({ status: 502, body: {} }), "The server could not be reached."],
  ["a 504", () => ({ status: 504, body: {} }), "The server could not be reached."],
])("after %s, keeps the message beside the import it follows and says what that one reads", async (_, onImport, message) => {
  const { user } = openWithAnother(onImport);
  await startImport(user);
  await tick(2000);
  await settle();
  expect(within(importRegion()).getByRole("alert")).toHaveTextContent(message);
  expect(within(importRegion()).getByRole("alert")).toHaveTextContent("check what it reads before you cancel it");
  expect(within(importRegion()).getByText("Reading from", { selector: "dt" })).toBeInTheDocument();
  expect(within(importRegion()).getByText("other/colleague-data")).toBeInTheDocument();
  expect(within(importRegion()).getByText("cfg_x")).toBeInTheDocument();
  expect(within(importRegion()).getByText("validation")).toBeInTheDocument();
  expect(within(importRegion()).getByRole("button", { name: "Cancel the import" })).toBeInTheDocument();
});

it("says what a running import reads when it is taken up on opening, without a warning", async () => {
  open({ jobs: [theirs()], routes: { "GET /hub/imports/13/": inTurn(theirs()) } });
  await settle();
  const region = screen.getByRole("region", { name: "Import in progress" });
  expect(within(region).getByText("other/colleague-data")).toBeInTheDocument();
  expect(within(region).getByText("cfg_x")).toBeInTheDocument();
  expect(within(region).getByText("validation")).toBeInTheDocument();
  expect(within(region).getByText("Started", { selector: "dt" })).toBeInTheDocument();
  expect(within(region).queryByRole("alert")).toBeNull();
});

it("takes up a running import when the dataset itself may not be read (Admin, 403)", async () => {
  open({
    jobs: [theirs()],
    routes: {
      "GET /data/instances/7": { status: 403, body: { message: "You do not have enough permissions." } },
      "GET /hub/imports/13/": inTurn(theirs()),
    },
  });
  await settle();
  expect(screen.getByRole("button", { name: "Cancel the import" })).toBeInTheDocument();
});

it("starts afresh for another dataset", async () => {
  const list = ({ url }) => {
    const results = url.includes("dataset_instance_id=7") ? [theirs()] : [];
    return { body: { count: results.length, results } };
  };
  const { user } = open({
    beside: <Link to="/datasets/8/import-from-hub">the other dataset</Link>,
    routes: {
      "GET /data/instances/8": { body: { ...DATASET, instance_id: 8, instance_name: "Another" } },
      "GET /hub/imports/": list,
      "GET /hub/imports/13/": inTurn(theirs()),
    },
  });
  await settle();
  await user.type(screen.getByRole("textbox", { name: /^Repository/ }), "a/b");
  await press(screen.getByRole("link", { name: "the other dataset" }));
  expect(screen.getByText("Another")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: /^Repository/ })).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Cancel the import" })).toBeNull();
});
