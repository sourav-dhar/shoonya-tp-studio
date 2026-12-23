/**
 * Export to Hugging Face, the preparation (card P5-4a): what is asked for, what the build reports before anything
 * could go out, the private copy and the exclusion list. Sending and publishing are in `HubPublish.test.jsx`.
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import HubExportButton from "./HubExportButton";
import {
  COMMUNITY,
  MEMBERS,
  PRIVATE_ONLY,
  STATEMENT,
  builtOf,
  exclusionOf,
  jobOf,
  listedOf,
  optionsOf,
  pageOf,
  reportOf,
} from "./__fixtures__/exports";

// typing into the window takes seconds on a loaded runner
jest.setTimeout(30000);

let http;
let saved;

beforeEach(() => {
  saved = [];
  localStorage.setItem("shoonya_access_token", "tok");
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
  jest.useRealTimers();
  jest.restoreAllMocks();
  localStorage.clear();
  http.restore();
});

const sent = (method) => http.calls.filter((call) => call.method === method);
const asked = (part) => http.calls.filter((call) => call.url.includes(part));

/** The routes of the server: `jobs` newest first, each with its detail. */
async function open({ role = 5, options = optionsOf(), jobs = [], routes = {} } = {}) {
  const details = Object.fromEntries(jobs.map((job) => [`GET /hub/exports/${job.id}/`, { body: job }]));
  http = mockHttp({
    "GET /hub/exports/options/*": typeof options === "function" ? options : { body: options },
    "GET /hub/exports/": { body: pageOf(jobs.map(listedOf)) },
    "GET /hub/exclusions/": { body: pageOf([]) },
    "GET /organizations/2/users/": { body: MEMBERS },
    ...details,
    ...routes,
  });
  const user = userEvent.setup();
  renderWithProviders(<HubExportButton projectId="9" projectTitle="Keep or drop" organizationId={2} />, {
    role,
    user: { organization: { id: 2, title: "Main" } },
  });
  await user.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
  // the window is modal: everything `screen` finds is inside it
  await screen.findByRole("dialog", { name: /Export to Hugging Face/ });
  return { user };
}

const nameBox = () => screen.getByRole("textbox", { name: /^Repository name/ });
const consent = () => screen.getByRole("checkbox", { name: STATEMENT });
const build = () => screen.getByRole("button", { name: "Build the export" });
const tab = (name) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });

it.each([1, 2, 3, 4])("role %i is offered no export", async (role) => {
  http = mockHttp({});
  renderWithProviders(<HubExportButton projectId="9" />, { role });
  expect(screen.queryByRole("button", { name: "Export to Hugging Face" })).not.toBeInTheDocument();
  expect(http.calls).toHaveLength(0);
});

it("asks nothing before the button is pressed", () => {
  http = mockHttp({});
  renderWithProviders(<HubExportButton projectId="9" />, { role: 5 });
  expect(http.calls).toHaveLength(0);
});

it("says from the start that building sends nothing, and offers no publishing before there is a version", async () => {
  await open();
  await screen.findByRole("textbox", { name: /^Repository name/ });
  expect(screen.getByText(/Building sends nothing to Hugging Face/)).toBeInTheDocument();
  expect(screen.queryByText(/publishing is not available/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /publish|send|upload/i })).not.toBeInTheDocument();
});

it("shows the statement to confirm and sends exactly what was chosen, once", async () => {
  const { user } = await open({
    routes: { "POST /hub/exports/": { status: 201, body: jobOf() }, "GET /hub/exports/5/": { body: builtOf() } },
  });
  await screen.findByRole("textbox", { name: /^Repository name/ });
  await user.type(nameBox(), "keep-or-drop");
  expect(consent()).not.toBeChecked();
  expect(build()).toHaveAttribute("aria-disabled", "true");
  await user.click(build());
  expect(sent("POST")).toHaveLength(0);

  await user.click(screen.getByRole("checkbox", { name: /Leave out .*Collector's note/ }));
  await user.click(screen.getByRole("checkbox", { name: /numbered codes/i }));
  await user.type(screen.getByRole("textbox", { name: /^Names to credit/ }), "Asha Debbarma{Enter}Mina Reang");
  await user.click(consent());
  await user.click(build());

  await waitFor(() => expect(sent("POST")).toHaveLength(1));
  expect(sent("POST")[0].url).toMatch(/\/hub\/exports\/$/);
  expect(sent("POST")[0].body).toEqual({
    project_id: 9,
    repo_name: "keep-or-drop",
    namespace: "tripura-data",
    consent: { confirmed: true, statement_version: 1 },
    options: {
      annotator_codes: true,
      remove_contacts: true,
      leave_out_guidance: false,
      community_texts: false,
      leave_out_fields: ["note"],
      credit_names: ["Asha Debbarma", "Mina Reang"],
      license: "cc-by-4.0",
    },
  });
  // the job that was made is shown, under Exports
  expect(tab("Exports")).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("heading", { name: "tripura-data/keep-or-drop" })).toBeInTheDocument();
});

it("says what is wrong with a repository name and sends nothing", async () => {
  const { user } = await open();
  await screen.findByRole("textbox", { name: /^Repository name/ });
  await user.type(nameBox(), "bad name");
  await user.click(consent());
  await user.click(build());
  expect(nameBox()).toHaveAccessibleDescription(/letters, digits/);
  expect(nameBox()).toHaveFocus();
  expect(sent("POST")).toHaveLength(0);
});

it("offers the repository the project was last exported into", async () => {
  await open({ options: optionsOf({ repositories: ["tripura-data/old-name"], namespaces: ["tripura-data", "lab"] }) });
  await waitFor(() => expect(nameBox()).toHaveValue("old-name"));
  expect(screen.getByRole("button", { name: /^Namespace/ })).toHaveTextContent("tripura-data");
});

it("watches a build until it is ready to review", async () => {
  jest.useFakeTimers();
  const states = [jobOf({ state: "building" }), builtOf()];
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  http = mockHttp({
    "GET /hub/exports/options/*": { body: optionsOf() },
    "GET /hub/exports/": { body: pageOf([listedOf(jobOf())]) },
    "GET /hub/exports/5/": () => ({ body: states.length > 1 ? states.shift() : states[0] }),
  });
  renderWithProviders(<HubExportButton projectId="9" />, { role: 5 });
  await user.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
  expect(await screen.findByRole("progressbar")).toBeInTheDocument();
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  await act(async () => {
    jest.advanceTimersByTime(3000);
  });
  expect(await screen.findByRole("heading", { name: "Words from your form that go out" })).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  const before = asked("/hub/exports/5/").length;
  await act(async () => {
    jest.advanceTimersByTime(60000);
  });
  expect(asked("/hub/exports/5/")).toHaveLength(before);
});

it("shows what goes out and what was left out, the form's words as plain text", async () => {
  const report = reportOf({
    warnings: ["2 rows were left out: their source is private or gated, or cannot be shown to be public."],
    left_out_fields: ["note"],
  });
  await open({ jobs: [builtOf({ report })] });
  const words = await screen.findByRole("region", { name: "Words from your form that go out" });
  expect(within(words).getByText(/<script>window.__pwned=1<\/script>/)).toBeInTheDocument();
  expect(within(words).getByText("Keep it? [a link](https://example.invalid/)")).toBeInTheDocument();
  expect(within(words).queryByRole("link")).not.toBeInTheDocument();
  // eslint-disable-next-line testing-library/no-node-access
  expect(document.querySelector("script")).toBeNull();
  expect(within(words).getByText("Question “keep”: option “keep”, label")).toBeInTheDocument();

  const left = screen.getByRole("list", { name: "What was left out" });
  expect(within(left).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "3 finished tasks with no final answer",
    "1 task of a withdrawn record",
    "2 tasks that someone on the exclusion list worked on",
    "Fields: note",
    "2 e-mail addresses and 1 phone number, taken out of the texts",
  ]);
  expect(screen.getByText("40 rows")).toBeInTheDocument();
  expect(screen.getByText(/cannot be shown to be public/)).toBeInTheDocument();
  expect(screen.getByText("a person's name, a postal address")).toBeInTheDocument();
});

it("states the licence and why, and that every export is private first", async () => {
  const licensing = { ...COMMUNITY, license: "cc-by-nc-4.0" };
  await open({ jobs: [builtOf({ report: reportOf({ licensing }) })] });
  const section = within(await screen.findByRole("region", { name: "Licence and visibility" }));
  expect(section.getByText("cc-by-nc-4.0")).toBeInTheDocument();
  expect(section.getByText(COMMUNITY.reasons[0])).toBeInTheDocument();
  expect(section.getByText(licensing.covers)).toBeInTheDocument();
  expect(section.getByText(/Private at first\. Publishing can make it gated at most\./)).toBeInTheDocument();
});

it("an export with no licence to choose is private only", async () => {
  const licensing = { ...PRIVATE_ONLY, license: null };
  await open({ jobs: [builtOf({ report: reportOf({ licensing }) })] });
  const section = within(await screen.findByRole("region", { name: "Licence and visibility" }));
  expect(section.getByText("None stated: private only")).toBeInTheDocument();
  expect(section.getByText("Private only.")).toBeInTheDocument();
});

it("shows who confirmed the statement", async () => {
  await open({ jobs: [builtOf()] });
  const section = within(await screen.findByRole("region", { name: "Consent" }));
  expect(section.getByText(STATEMENT)).toBeInTheDocument();
  expect(section.getByText(/Asha Debbarma/)).toBeInTheDocument();
});

it("warns that an out of date export may not go out", async () => {
  const why = "Someone was added to the exclusion list after this export was built: build it again.";
  const job = builtOf({ stale: [why], report: reportOf({ warnings: [why] }) });
  await open({ jobs: [job] });
  expect(await screen.findByText("This export may no longer go out")).toBeInTheDocument();
  expect(screen.getAllByText(why)).toHaveLength(1);
});

it("says why a build failed", async () => {
  const job = jobOf({ state: "failed", error_message: "No finished task with a final answer to export." });
  await open({ jobs: [job] });
  expect(await screen.findByRole("alert")).toHaveTextContent("No finished task with a final answer to export.");
  expect(screen.queryByRole("region", { name: "Words from your form that go out" })).not.toBeInTheDocument();
});

it("says that the built files have expired", async () => {
  await open({ jobs: [builtOf({ files_until: "2020-01-08T00:00:00Z" })] });
  expect(await screen.findByText(/The built files expired on/)).toBeInTheDocument();
  expect(screen.getAllByText("Files expired").length).toBeGreaterThan(0);
  // the private copy is kept in the database: it is still there
  expect(screen.getByRole("button", { name: "Download the private copy" })).toBeInTheDocument();
});

it("lists the earlier exports and shows the one that is chosen", async () => {
  const older = jobOf({ id: 4, state: "failed", repo_id: "tripura-data/first-try", error_message: "It failed." });
  const { user } = await open({ jobs: [builtOf(), older] });
  await screen.findByRole("region", { name: "Consent" });
  await user.click(screen.getByRole("button", { name: /first-try/ }));
  expect(await screen.findByText("It failed.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Words from your form that go out" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /first-try/ })).toHaveAttribute("aria-current", "true");
});

it("saves the private copy under the job's name", async () => {
  const { user } = await open({ jobs: [builtOf()] });
  const button = await screen.findByRole("button", { name: "Download the private copy" });
  const before = global.fetch;
  const downloads = [];
  global.fetch = (url, init) => {
    if (!String(url).includes("private_copy")) return before(url, init);
    downloads.push({ url: String(url), ...init });
    return Promise.resolve(new Response("gz", { status: 200, headers: { "Content-Type": "application/gzip" } }));
  };
  await user.click(button);
  await screen.findByText("Saved export-5-private.jsonl.gz.");
  expect(downloads[0].headers.Authorization).toBe("JWT tok");
  expect(downloads[0].url).toMatch(/\/hub\/exports\/5\/private_copy\/$/);
  expect(saved[0].name).toBe("export-5-private.jsonl.gz");
});

it("says so when there is no private copy to download", async () => {
  const { user } = await open({
    jobs: [builtOf()],
    routes: { "GET /hub/exports/5/private_copy/": { status: 404, body: { message: "Not found." } } },
  });
  await user.click(await screen.findByRole("button", { name: "Download the private copy" }));
  expect(await screen.findByText("Not found.")).toBeInTheDocument();
  expect(saved).toHaveLength(0);
});

it("an Admin reads the exports but neither builds one nor takes the private copy", async () => {
  const { user } = await open({ role: 6, jobs: [builtOf()] });
  await screen.findByRole("region", { name: "Consent" });
  expect(screen.queryByRole("button", { name: "Download the private copy" })).not.toBeInTheDocument();
  await user.click(tab("New export"));
  expect(screen.getByText(/Only the organisation's owner can build an export/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Build the export" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: /^Repository name/ })).not.toBeInTheDocument();
});

it("says that export is not switched on when the server has no namespace", async () => {
  await open({ options: optionsOf({ namespaces: [] }) });
  expect(await screen.findByText("Export to Hugging Face is not switched on")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Build the export" })).not.toBeInTheDocument();
  expect(tab("Left-out people")).toBeInTheDocument();
});

it.each([
  [503, "The export could not be started. Try again later."],
  [409, "Another export of your organisation is not finished yet."],
  [400, "A name to credit belongs to a person on the exclusion list."],
  [429, "Request was throttled. Expected available in 30 seconds."],
])("shows the server's refusal %i and keeps what was entered", async (status, message) => {
  const { user } = await open({
    routes: { "POST /hub/exports/": { status, body: status === 429 ? { detail: message } : { message } } },
  });
  await screen.findByRole("textbox", { name: /^Repository name/ });
  await user.type(nameBox(), "keep-or-drop");
  await user.click(consent());
  await user.click(build());
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(nameBox()).toHaveValue("keep-or-drop");
  expect(consent()).toBeChecked();
});

it("reads the statement again when it changed", async () => {
  let version = 1;
  const { user } = await open({
    options: () => ({ body: optionsOf({ consent: { statement_version: version, statement: STATEMENT } }) }),
    routes: {
      "POST /hub/exports/": () => {
        version = 2;
        return { status: 400, body: { message: "The statement to confirm has changed: read it again." } };
      },
    },
  });
  await screen.findByRole("textbox", { name: /^Repository name/ });
  await user.type(nameBox(), "keep-or-drop");
  await user.click(consent());
  await user.click(build());
  await screen.findByText("The statement to confirm has changed: read it again.");
  await waitFor(() => expect(asked("/options/")).toHaveLength(2));
  expect(consent()).not.toBeChecked();
});

it("asks for the licences again when the community wrote the texts", async () => {
  const own = { own_texts: 12, licensing: PRIVATE_ONLY };
  const { user } = await open({
    options: ({ url }) => ({
      body: optionsOf(url.includes("community_texts=true") ? { own_texts: 12, licensing: COMMUNITY } : own),
    }),
  });
  expect(await screen.findByText("Private only: no licence will be stated.")).toBeInTheDocument();
  expect(screen.getByText(PRIVATE_ONLY.reasons[0])).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /12 texts that are not from Hugging Face/ }));
  expect(await screen.findByRole("radio", { name: "cc-by-nc-4.0" })).toBeChecked();
  expect(screen.getByText(COMMUNITY.reasons[0])).toBeInTheDocument();
});

it("does not ask for a build of a project with nothing finished", async () => {
  await open({ options: optionsOf({ finished_tasks: 0, sources: [] }) });
  expect(await screen.findByText(/No finished task with a final answer yet/)).toBeInTheDocument();
  expect(build()).toHaveAttribute("aria-disabled", "true");
});

it("says what the server said when the options cannot be read, and can ask again", async () => {
  let fail = true;
  const { user } = await open({
    options: () =>
      fail ? { status: 400, body: { message: "Only a project with custom questions can be exported." } } : { body: optionsOf() },
  });
  expect(await screen.findByText("Only a project with custom questions can be exported.")).toBeInTheDocument();
  fail = false;
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("textbox", { name: /^Repository name/ })).toBeInTheDocument();
});

describe("the exclusion list", () => {
  const listed = pageOf([exclusionOf(), exclusionOf({ id: 8, organization_id: 7, user: { id: 90, name: "Other Org" } })]);

  it("shows who is left out, only of this organisation, and warns what a new version can reveal", async () => {
    const { user } = await open({ routes: { "GET /hub/exclusions/": { body: listed } } });
    await user.click(tab("Left-out people"));
    const list = await screen.findByRole("list", { name: "People left out of every export" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Ratan Tripura")).toBeInTheDocument();
    expect(within(list).getByText(/Asked not to be included/)).toBeInTheDocument();
    expect(screen.getByText(/can reveal who it was/)).toBeInTheDocument();
  });

  it("adds a member with a reason", async () => {
    const { user } = await open({
      routes: { "POST /hub/exclusions/": { status: 201, body: exclusionOf({ id: 4, user: { id: 22, name: "Mina Reang" } }) } },
    });
    await user.click(tab("Left-out people"));
    const person = await screen.findByRole("combobox", { name: "Person" });
    await user.type(person, "Mina");
    await user.click(await screen.findByRole("option", { name: /Mina Reang/ }));
    await user.type(screen.getByRole("textbox", { name: /^Reason/ }), "Said no on the phone");
    await user.click(screen.getByRole("button", { name: "Add to the list" }));
    await waitFor(() => expect(sent("POST")).toHaveLength(1));
    expect(sent("POST")[0].body).toEqual({ user_id: 22, reason: "Said no on the phone" });
    expect(await screen.findByText("Mina Reang was added to the list.")).toBeInTheDocument();
    expect(asked("/hub/exclusions/?")).toHaveLength(2);
  });

  it("asks before someone is taken off the list", async () => {
    const { user } = await open({
      routes: {
        "GET /hub/exclusions/": { body: pageOf([exclusionOf()]) },
        "DELETE /hub/exclusions/3/": { status: 204, body: null },
      },
    });
    await user.click(tab("Left-out people"));
    await user.click(await screen.findByRole("button", { name: "Remove Ratan Tripura" }));
    const ask = within(screen.getByRole("dialog", { name: /Take Ratan Tripura off the list/ }));
    expect(ask.getByText(/can reveal who it was/)).toBeInTheDocument();
    await user.click(ask.getByRole("button", { name: "Keep on the list" }));
    expect(sent("DELETE")).toHaveLength(0);

    await user.click(await screen.findByRole("button", { name: "Remove Ratan Tripura" }));
    await user.click(screen.getByRole("button", { name: "Take off the list" }));
    await waitFor(() => expect(sent("DELETE")).toHaveLength(1));
    expect(sent("DELETE")[0].url).toMatch(/\/hub\/exclusions\/3\/$/);
  });

  it("reads the open export again after the list changed, so that it shows as out of date", async () => {
    let stale = [];
    const { user } = await open({
      jobs: [builtOf()],
      routes: {
        "GET /hub/exports/5/": () => ({ body: builtOf({ stale }) }),
        "POST /hub/exclusions/": () => {
          stale = ["Someone was added to the exclusion list after this export was built: build it again."];
          return { status: 201, body: exclusionOf() };
        },
      },
    });
    await screen.findByRole("region", { name: "Consent" });
    await user.click(tab("Left-out people"));
    await user.type(await screen.findByRole("combobox", { name: "Person" }), "Ratan");
    await user.click(await screen.findByRole("option", { name: /Ratan Tripura/ }));
    await user.click(screen.getByRole("button", { name: "Add to the list" }));
    await screen.findByText("Ratan Tripura was added to the list.");
    await user.click(tab("Exports"));
    expect(await screen.findByText("This export may no longer go out")).toBeInTheDocument();
  });
});

it("stays on the tab that was pressed while the exports were still being read", async () => {
  http = mockHttp({
    "GET /hub/exports/options/*": { body: optionsOf() },
    "GET /hub/exports/": { body: pageOf([listedOf(builtOf())]) },
    "GET /hub/exports/5/": { body: builtOf() },
  });
  const answered = global.fetch;
  let arrive;
  global.fetch = (url, init) =>
    String(url).includes("/exports/?")
      ? new Promise((resolve) => (arrive = () => resolve(answered(url, init))))
      : answered(url, init);
  const user = userEvent.setup();
  renderWithProviders(<HubExportButton projectId="9" />, { role: 5 });
  await user.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
  await user.click(await screen.findByRole("tab", { name: "New export" }));
  await act(async () => arrive());
  await waitFor(() => expect(tab("Exports")).toHaveTextContent("Exports (1)"));
  expect(tab("New export")).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByRole("textbox", { name: /^Repository name/ })).toBeInTheDocument();
});

// what an independent review of the branch found
describe("what the screen says stays true", () => {
  const addRatan = async (user) => {
    await user.click(tab("Left-out people"));
    await user.type(await screen.findByRole("combobox", { name: "Person" }), "Ratan");
    await user.click(await screen.findByRole("option", { name: /Ratan Tripura/ }));
    await user.click(screen.getByRole("button", { name: "Add to the list" }));
    await screen.findByText("Ratan Tripura was added to the list.");
  };

  it("a changed exclusion list reads the figures again and takes the tick away", async () => {
    let people = 0;
    const { user } = await open({
      options: () => ({ body: optionsOf({ excluded_people: people }) }),
      routes: {
        "POST /hub/exclusions/": () => {
          people = 1;
          return { status: 201, body: exclusionOf() };
        },
      },
    });
    await screen.findByRole("textbox", { name: /^Repository name/ });
    await user.click(consent());
    await addRatan(user);
    await user.click(tab("New export"));
    expect(await screen.findByText(/1 person is on the exclusion list/)).toBeInTheDocument();
    expect(consent()).not.toBeChecked();
    expect(build()).toHaveAttribute("aria-disabled", "true");
  });

  it("builds nothing while the licences shown do not belong to what is ticked", async () => {
    let fail = true;
    const { user } = await open({
      options: ({ url }) => {
        const community = url.includes("community_texts=true");
        if (community && fail) return { status: 500, body: {} };
        return { body: optionsOf({ own_texts: 12, licensing: community ? COMMUNITY : PRIVATE_ONLY }) };
      },
    });
    await screen.findByRole("textbox", { name: /^Repository name/ });
    await user.type(nameBox(), "keep-or-drop");
    await user.click(screen.getByRole("checkbox", { name: /12 texts that are not from Hugging Face/ }));
    await screen.findByText("The server answered with an error (500).");
    await user.click(consent());
    expect(build()).toHaveAttribute("aria-disabled", "true");
    await user.click(build());
    expect(sent("POST")).toHaveLength(0);

    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("radio", { name: "cc-by-nc-4.0" })).toBeChecked();
    expect(build()).toHaveAttribute("aria-disabled", "false");
  });

  it("does not say an export was not started when no answer came", async () => {
    const { user } = await open({ routes: { "POST /hub/exports/": { status: 504, body: {} } } });
    await screen.findByRole("textbox", { name: /^Repository name/ });
    await user.type(nameBox(), "keep-or-drop");
    await user.click(consent());
    await user.click(build());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("It is not known whether the export was started");
    expect(alert).not.toHaveTextContent("The export was not started");
  });

  it("keeps what was learnt of an export on its line when another is opened", async () => {
    const older = jobOf({ id: 4, state: "failed", repo_id: "tripura-data/first-try", error_message: "It failed." });
    const { user } = await open({
      jobs: [jobOf({ state: "queued" }), older],
      routes: { "GET /hub/exports/5/": { body: builtOf() } },
    });
    await screen.findByRole("region", { name: "Consent" });
    await user.click(screen.getByRole("button", { name: /first-try/ }));
    await screen.findByText("It failed.");
    const line = screen.getByRole("button", { name: /keep-or-drop/ });
    expect(line).toHaveTextContent("Ready to review");
    expect(line).not.toHaveTextContent("Waiting");
  });

  it("asks again about an unfinished export that is not the open one", async () => {
    jest.useFakeTimers();
    let state = "building";
    const older = jobOf({ id: 4, state: "failed", repo_id: "tripura-data/first-try", error_message: "It failed." });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    http = mockHttp({
      "GET /hub/exports/options/*": { body: optionsOf() },
      "GET /hub/exports/": () => ({ body: pageOf([listedOf(jobOf({ state })), listedOf(older)]) }),
      "GET /hub/exports/5/": () => ({ body: jobOf({ state }) }),
      "GET /hub/exports/4/": { body: older },
    });
    renderWithProviders(<HubExportButton projectId="9" />, { role: 5 });
    await user.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
    await user.click(await screen.findByRole("button", { name: /first-try/ }));
    state = "built";
    await act(async () => {
      jest.advanceTimersByTime(11000);
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /keep-or-drop/ })).toHaveTextContent("Ready to review")
    );
  });

  it("says that the members could not be read, and can ask again", async () => {
    let fail = true;
    const { user } = await open({
      routes: { "GET /organizations/2/users/": () => (fail ? { status: 500, body: {} } : { body: MEMBERS }) },
    });
    await user.click(tab("Left-out people"));
    expect(await screen.findByText(/The members could not be read/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Read the members again" }));
    await user.type(screen.getByRole("combobox", { name: "Person" }), "Mina");
    expect(await screen.findByRole("option", { name: /Mina Reang/ })).toBeInTheDocument();
    expect(screen.queryByText(/The members could not be read/)).not.toBeInTheDocument();
  });

  it("does not show one export's error under another", async () => {
    const older = jobOf({ id: 4, state: "failed", repo_id: "tripura-data/first-try", error_message: "It failed." });
    const { user } = await open({
      jobs: [builtOf(), older],
      routes: { "GET /hub/exports/5/": { status: 404, body: { message: "Not found." } } },
    });
    await screen.findByText("Not found.");
    const answered = global.fetch;
    global.fetch = (url, init) =>
      String(url).endsWith("/exports/4/") ? new Promise(() => {}) : answered(url, init);
    await user.click(screen.getByRole("button", { name: /first-try/ }));
    expect(screen.queryByText("Not found.")).not.toBeInTheDocument();
  });

  it("does not claim that nothing was left out when the form's guidance was", async () => {
    const report = reportOf({
      left_out: { without_final_answer: 0, withdrawn: 0, without_record: 0, excluded: 0, restricted_source: 0 },
      contacts: { email: 0, phone: 0 },
    });
    const job = builtOf({ report, options: { leave_out_guidance: true } });
    await open({ jobs: [job] });
    const list = await screen.findByRole("list", { name: "What was left out" });
    expect(within(list).getByText("The form's instructions, descriptions and placeholders")).toBeInTheDocument();
  });

  it("takes a person off the list once, however often the button is pressed", async () => {
    const { user } = await open({
      routes: {
        "GET /hub/exclusions/": { body: pageOf([exclusionOf()]) },
        "DELETE /hub/exclusions/3/": { status: 204, body: null },
      },
    });
    const errors = jest.spyOn(console, "error");
    const thrown = [];
    const caught = (event) => thrown.push(event.error);
    window.addEventListener("error", caught);
    await user.click(tab("Left-out people"));
    await user.click(await screen.findByRole("button", { name: "Remove Ratan Tripura" }));
    const take = screen.getByRole("button", { name: "Take off the list" });
    fireEvent.click(take);
    // the window is still fading out: a second press lands on it
    fireEvent.click(take);
    expect(screen.queryByText(/A deleted account/)).not.toBeInTheDocument();
    await waitFor(() => expect(sent("DELETE")).toHaveLength(1));
    window.removeEventListener("error", caught);
    expect(thrown).toEqual([]);
    errors.mockRestore();
  });
});
