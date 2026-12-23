/**
 * Export to Hugging Face, sending and publishing (card P5-4b): what goes to the private repository, what the owner
 * confirms before a version is made gated or public, and what the window says when the outcome is not known.
 * Contract: backend `hub/export_views.py`, `hub/export_push.py`, `hub/export_publish.py` (card P5-3b).
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import HubExportButton from "./HubExportButton";
import {
  PUBLISH_STATEMENT,
  builtOf,
  listedOf,
  optionsOf,
  pageOf,
  publicationOf,
  pushedOf,
} from "./__fixtures__/exports";

// typing into the window takes seconds on a loaded runner
jest.setTimeout(30000);

const REPO = "tripura-data/keep-or-drop";
const HISTORY =
  "The history of this repository holds what this version does not: 1 row(s) that are not in this one as they are. " +
  "Hugging Face keeps every earlier version, and publishing would publish them too. Build again into a new " +
  "repository name and publish that one.";

let http;

beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "tok");
  window.open = jest.fn();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  localStorage.clear();
  http.restore();
});

const posts = () => http.calls.filter((call) => call.method === "POST");

/** The window on the open export `job`. `detail()` may give a later state of it. */
async function open(job, { role = 5, detail, routes = {}, others = [], user } = {}) {
  const read = detail || (() => job);
  const answered = () => ({ body: read() });
  http = mockHttp({
    "GET /hub/exports/options/*": { body: optionsOf() },
    "GET /hub/exports/": { body: pageOf([job, ...others].map(listedOf)) },
    "GET /hub/exclusions/": { body: pageOf([]) },
    [`GET /hub/exports/${job.id}/`]: answered,
    [`GET /hub/exports/${job.id}/?acknowledge_scrub=1`]: () => ({ body: { ...read(), scrub_acknowledged: true } }),
    ...routes,
  });
  const actor = user || userEvent.setup();
  renderWithProviders(<HubExportButton projectId="9" organizationId={2} />, {
    role,
    user: { organization: { id: 2, title: "Main" } },
  });
  await actor.click(screen.getByRole("button", { name: "Export to Hugging Face" }));
  await screen.findByRole("region", { name: "Consent" });
  return actor;
}

const who = () => within(screen.getByRole("region", { name: "Who can see the repository" }));
const sendButton = () => screen.getByRole("button", { name: "Send to a private repository" });
const publishOpener = () => screen.getByRole("button", { name: "Publish…" });
const dialog = () => within(screen.getByRole("dialog", { name: `Publish ${REPO}` }));
const report = () => dialog().getByRole("checkbox", { name: "I have looked at what was removed as personal data" });
const statement = () => dialog().getByRole("checkbox", { name: PUBLISH_STATEMENT.text });
const typed = () => dialog().getByRole("textbox", { name: /^Type .* to confirm/ });
const confirm = () => dialog().getByRole("button", { name: /^Publish as (gated|public)$/ });

async function fill(user, name = REPO) {
  await user.click(report());
  await user.click(statement());
  await user.type(typed(), name);
}

describe("sending a version", () => {
  it.each([5, 6])("role %i sends a built export into its private repository", async (role) => {
    let job = builtOf();
    const user = await open(job, {
      role,
      detail: () => job,
      routes: {
        "POST /hub/exports/5/push/": () => {
          job = builtOf({ state: "pushing", version: 1 });
          return { status: 202, body: job };
        },
      },
    });
    expect(screen.getByText(/cannot delete a repository or take a version out of its history/)).toBeInTheDocument();
    await user.click(sendButton());
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].url).toMatch(/\/hub\/exports\/5\/push\/$/);
    expect(posts()[0].body).toEqual({});
    expect(await screen.findByText(/Sending to Hugging Face\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to a private repository" })).not.toBeInTheDocument();
  });

  it.each([
    ["stale", { stale: ["Someone was added to the exclusion list after this export was built: build it again."] }],
    ["expired", { files_until: "2020-01-01T00:00:00Z" }],
  ])("is not offered for a %s export", async (_name, over) => {
    await open(builtOf(over));
    expect(screen.queryByRole("button", { name: "Send to a private repository" })).not.toBeInTheDocument();
  });

  it("says why the server refused", async () => {
    const message = "A newer export of this repository has reached Hugging Face, or may have: push that one, or build again.";
    const user = await open(builtOf(), {
      routes: { "POST /hub/exports/5/push/": { status: 400, body: { message } } },
    });
    await user.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Nothing was sent");
    expect(alert).toHaveTextContent(message);
  });

  it("does not claim that nothing was sent when the outcome is not known", async () => {
    const user = await open(builtOf(), {
      routes: {
        "POST /hub/exports/5/push/": { status: 503, body: { message: "The push could not be started. Try again later." } },
      },
    });
    await user.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("It is not known whether the push was started");
    expect(alert).not.toHaveTextContent("Nothing was sent");
  });

  it("does not claim that an unconfirmed push did not happen, and leads to the repository", async () => {
    const message = "No answer came about this push. Look at the repository before trying again.";
    const user = await open(builtOf({ version: 1, error_message: message }));
    expect(screen.getByText("The last push was not confirmed")).toBeInTheDocument();
    expect(screen.queryByText(/did not happen/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nothing has been sent to Hugging Face/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Look at the repository on Hugging Face" }));
    expect(window.open).toHaveBeenCalledWith(`https://huggingface.co/datasets/${REPO}`, "_blank", "noopener,noreferrer");
    const history = within(screen.getByRole("region", { name: "History of this repository" }));
    expect(history.getByText(/push was not confirmed: No answer came/)).toBeInTheDocument();
  });

  it("can ask again where the export stands after an unknown outcome", async () => {
    let job = builtOf();
    const user = await open(job, {
      detail: () => job,
      routes: { "POST /hub/exports/5/push/": { status: 503, body: { message: "Try again later." } } },
    });
    await user.click(sendButton());
    await screen.findByText("It is not known whether the push was started");
    job = pushedOf();
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("region", { name: "Who can see the repository" })).toBeInTheDocument();
  });

  it("does not read an accepted push with an unreadable answer as a refusal", async () => {
    const user = await open(builtOf(), { routes: { "POST /hub/exports/5/push/": { status: 202, body: null } } });
    await user.click(sendButton());
    expect(await screen.findByText("It is not known whether the push was started")).toBeInTheDocument();
    expect(screen.queryByText("Nothing was sent")).not.toBeInTheDocument();
  });

  it("does not call an opened repository private where it sends", async () => {
    await open(builtOf({ repository_visibility: "gated" }));
    expect(screen.queryByText(/into the private repository/)).not.toBeInTheDocument();
  });

  it("warns that nothing more goes into a repository that is open to others", async () => {
    await open(builtOf({ repository_visibility: "public" }));
    expect(screen.getByText(/nothing more can be sent into it/)).toBeInTheDocument();
  });
});

describe("a version that was sent", () => {
  it("says where it is and opens the repository through openSafeUrl", async () => {
    const user = await open(pushedOf());
    expect(who().getByText("Private")).toBeInTheDocument();
    expect(who().getByText("shoonya-export-1")).toBeInTheDocument();
    expect(who().getByText("0123456789ab")).toBeInTheDocument();
    await user.click(who().getByRole("button", { name: "Open on Hugging Face" }));
    expect(window.open).toHaveBeenCalledWith(
      `https://huggingface.co/datasets/${REPO}`,
      "_blank",
      "noopener,noreferrer"
    );
  });

  it.each([
    ["gated", "Gated"],
    ["public", "Public"],
  ])("says that the repository is %s", async (visibility, word) => {
    await open(pushedOf({ repository_visibility: visibility }));
    expect(who().getByText(word)).toBeInTheDocument();
  });

  it("warns that a repository of unknown standing may be public", async () => {
    const failed = publicationOf({
      state: "failed",
      may_be_public: true,
      error_message: "Hugging Face did not change the visibility of the repository.",
    });
    await open(pushedOf({ repository_visibility: "unknown", publications: [failed] }));
    expect(screen.getByText("This repository may be public")).toBeInTheDocument();
    expect(screen.getAllByText(/Hugging Face did not change the visibility/).length).toBeGreaterThan(0);
  });

  it("shows that a publication failed", async () => {
    const failed = publicationOf({ state: "failed", error_message: "Gated access could not be set and read back: nothing was published." });
    await open(pushedOf({ publications: [failed] }));
    expect(who().getByText("The last publication is recorded as failed")).toBeInTheDocument();
  });

  it("watches a waiting publication, which cannot be cancelled, until it is done", async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    let job = pushedOf({ publications: [publicationOf()] });
    await open(job, { user, detail: () => job });
    expect(who().getByText(/It cannot be cancelled/)).toBeInTheDocument();
    // no promise about who can see it while that is being changed
    expect(who().queryByText(/Only members of its namespace/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish…" })).not.toBeInTheDocument();
    job = pushedOf({
      repository_visibility: "gated",
      publications: [publicationOf({ state: "done", finished_at: "2026-12-23T09:12:00Z" })],
    });
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(await who().findByText("Gated")).toBeInTheDocument();
    expect(who().queryByText(/It cannot be cancelled/)).not.toBeInTheDocument();
  });

  it("lists the versions of the repository with who published them and when", async () => {
    const newer = pushedOf({
      id: 6,
      version: 2,
      tag: "shoonya-export-2",
      publications: [publicationOf({ state: "done", finished_at: "2026-12-23T09:12:00Z" })],
      repository_visibility: "gated",
    });
    const older = pushedOf({ id: 4, repository_visibility: "gated" });
    const elsewhere = pushedOf({ id: 3, repo_id: "tripura-data/other", tag: "shoonya-export-9", version: 9 });
    await open(newer, { others: [older, elsewhere] });
    const history = within(screen.getByRole("region", { name: "History of this repository" }));
    expect(history.getByText(/shoonya-export-2/)).toBeInTheDocument();
    expect(history.getByText(/shoonya-export-1/)).toBeInTheDocument();
    expect(history.queryByText(/shoonya-export-9/)).not.toBeInTheDocument();
    expect(history.getByText(/Made gated under cc-by-4\.0.*Asha Debbarma/)).toBeInTheDocument();
  });

  it("says in the history that a failed publication may have left it open, and that older exports are not listed", async () => {
    const failed = publicationOf({ state: "failed", may_be_public: true, error_message: "The publication timed out." });
    const job = pushedOf({ repository_visibility: "unknown", publications: [failed] });
    await open(job, { routes: { "GET /hub/exports/": { body: pageOf([listedOf(job)], { count: 14 }) } } });
    const history = within(screen.getByRole("region", { name: "History of this repository" }));
    expect(history.getByText(/The publication timed out\. It may be open\./)).toBeInTheDocument();
    expect(history.getByText(/Older exports are not listed here/)).toBeInTheDocument();
  });

  it("is not offered for publishing to an Admin", async () => {
    await open(pushedOf(), { role: 6 });
    expect(screen.queryByRole("button", { name: "Publish…" })).not.toBeInTheDocument();
    expect(who().getByText(/Only the organisation's owner can publish/)).toBeInTheDocument();
  });

  it("shows what stands in the way, in the server's words, and leads to a new name", async () => {
    const user = await open(
      pushedOf({ publish: { statement: PUBLISH_STATEMENT, license: "cc-by-4.0", visibility_choices: ["gated"], blockers: [HISTORY] } }),
      { routes: { "GET /hub/exports/options/*": { body: optionsOf({ repositories: [REPO] }) } } }
    );
    expect(who().getByText("This version cannot be published")).toBeInTheDocument();
    expect(who().getByText(HISTORY)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish…" })).not.toBeInTheDocument();
    await user.click(who().getByRole("button", { name: "Build under a new name" }));
    expect(screen.getByRole("tab", { name: "New export" })).toHaveAttribute("aria-selected", "true");
    const name = screen.getByRole("textbox", { name: /^Repository name/ });
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveValue("");
    expect(name).toHaveAccessibleDescription(new RegExp(`other than ${REPO}`));
  });

  it("explains the rule about the history", async () => {
    await open(pushedOf());
    expect(who().getByText(/keeps every earlier version/)).toHaveTextContent("new repository name");
  });
});

describe("publishing", () => {
  const asked = () => {
    let job = pushedOf();
    return {
      job,
      detail: () => job,
      routes: {
        "POST /hub/exports/5/publish/": () => {
          job = pushedOf({ scrub_acknowledged: true, publications: [publicationOf()] });
          return { status: 202, body: job };
        },
      },
    };
  };

  it("says before the confirmation that there is no unpublish and no cancel", async () => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    const warning = dialog().getByRole("alert");
    expect(warning).toHaveTextContent("There is no unpublish here");
    expect(warning).toHaveTextContent("cannot be cancelled");
    expect(warning).toHaveTextContent(/exclusion or a withdrawal .* may not stop it/);
    expect(dialog().getByRole("radio", { name: /^Gated/ })).toBeChecked();
    expect(dialog().getByText("cc-by-4.0")).toBeInTheDocument();
    expect(dialog().getByText(/2 e-mail addresses and 1 phone number/)).toBeInTheDocument();
    expect(dialog().getByText("a person's name, a postal address")).toBeInTheDocument();
  });

  it("stays off until the report, the statement and the exact name are confirmed", async () => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    expect(confirm()).toHaveAttribute("aria-disabled", "true");
    await user.click(report());
    await user.click(statement());
    await user.type(typed(), "tripura-data/Keep-or-drop");
    expect(confirm()).toHaveAttribute("aria-disabled", "true");
    await user.click(confirm());
    expect(posts()).toHaveLength(0);
    expect(http.calls.filter((call) => call.url.includes("acknowledge_scrub"))).toHaveLength(0);
    await user.clear(typed());
    await user.type(typed(), REPO);
    expect(confirm()).not.toHaveAttribute("aria-disabled", "true");
    await user.click(statement());
    expect(confirm()).toHaveAttribute("aria-disabled", "true");
    await user.click(statement());
    await user.click(report());
    expect(confirm()).toHaveAttribute("aria-disabled", "true");
  });

  it("records that the report was seen, then sends the statement and licence back exactly", async () => {
    const { job, detail, routes } = asked();
    const user = await open(job, { detail, routes });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(posts()).toHaveLength(1));
    const urls = http.calls.map((call) => `${call.method} ${call.url}`);
    const seen = urls.findIndex((url) => url.includes("acknowledge_scrub=1"));
    expect(seen).toBeGreaterThan(-1);
    expect(urls.findIndex((url) => url.startsWith("POST"))).toBeGreaterThan(seen);
    expect(posts()[0].url).toMatch(/\/hub\/exports\/5\/publish\/$/);
    expect(posts()[0].body).toEqual({
      confirm_repo_id: REPO,
      visibility: "gated",
      license: "cc-by-4.0",
      attestation: PUBLISH_STATEMENT,
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: `Publish ${REPO}` })).not.toBeInTheDocument());
    expect(who().getByText(/It cannot be cancelled/)).toBeInTheDocument();
  });

  it("publishes as public when that is chosen", async () => {
    const { job, detail, routes } = asked();
    const user = await open(job, { detail, routes });
    await user.click(publishOpener());
    await user.click(dialog().getByRole("radio", { name: /^Public/ }));
    await fill(user);
    await user.click(dialog().getByRole("button", { name: "Publish as public" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body.visibility).toBe("public");
  });

  it("does not publish when the report could not be recorded as seen", async () => {
    const user = await open(pushedOf(), {
      routes: { "GET /hub/exports/5/?acknowledge_scrub=1": { status: 500, body: null } },
    });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await dialog().findByText(/Nothing was asked for/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it.each(["radio", "checkbox", "textbox"])("is not sent by Enter on a %s", async (kind) => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    await fill(user);
    const control = {
      radio: () => dialog().getByRole("radio", { name: /^Gated/ }),
      checkbox: report,
      textbox: typed,
    }[kind]();
    control.focus();
    await user.keyboard("{Enter}");
    expect(posts()).toHaveLength(0);
    expect(http.calls.filter((call) => call.url.includes("acknowledge_scrub"))).toHaveLength(0);
  });

  it("asks for the statement again when another reach is chosen", async () => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    await fill(user);
    await user.click(dialog().getByRole("radio", { name: /^Public/ }));
    expect(statement()).not.toBeChecked();
    expect(dialog().getByRole("button", { name: "Publish as public" })).toHaveAttribute("aria-disabled", "true");
  });

  it("asks nothing and clears every confirmation when the repository turns out to have changed", async () => {
    let job = pushedOf();
    const user = await open(job, {
      routes: {
        "GET /hub/exports/5/": () => ({ body: job }),
        "GET /hub/exports/5/?acknowledge_scrub=1": () => ({ body: { ...job, scrub_acknowledged: true } }),
      },
    });
    await user.click(publishOpener());
    await fill(user);
    // published from elsewhere since the window was opened
    job = pushedOf({ repository_visibility: "gated" });
    await user.click(confirm());
    expect(await dialog().findByText("What you were shown has changed")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    expect(statement()).not.toBeChecked();
    expect(report()).not.toBeChecked();
    expect(typed()).toHaveValue("");
    expect(dialog().getByRole("button", { name: "Publish as public" })).toHaveAttribute("aria-disabled", "true");
  });

  it("names the version and says why the button is off", async () => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    expect(dialog().getByRole("alert")).toHaveTextContent("shoonya-export-1");
    expect(dialog().getByRole("alert")).toHaveTextContent(/earlier versions/);
    expect(dialog().getByText(/tick both boxes and type the name/)).toBeInTheDocument();
    await fill(user);
    expect(dialog().queryByText(/tick both boxes and type the name/)).not.toBeInTheDocument();
  });

  it.each([
    [400, "Someone was added to the exclusion list after this export was built: build it again."],
    [409, "Another publication of this repository is waiting for an answer."],
  ])("shows the server's refusal %i and keeps the window open", async (status, message) => {
    const user = await open(pushedOf(), {
      routes: { "POST /hub/exports/5/publish/": { status, body: { message } } },
    });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await dialog().findByText(message)).toBeInTheDocument();
    // another publication may be opening the repository: a 409 does not say nothing was published
    expect(dialog().getByText(status === 409 ? "This request was not accepted" : "Nothing was published")).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("says in plain words that the report has to be looked at", async () => {
    const user = await open(pushedOf(), {
      routes: {
        "POST /hub/exports/5/publish/": {
          status: 400,
          body: { message: "Look at the scrub report of this export first (GET the export with acknowledge_scrub=1)." },
        },
      },
    });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await dialog().findByText(/Tick the box about personal data and try again/)).toBeInTheDocument();
    expect(dialog().queryByText(/acknowledge_scrub/)).not.toBeInTheDocument();
  });

  it("after a 503 does not say that nothing will be published, and shows where the repository stands", async () => {
    let job = pushedOf();
    const message = "The publication could not be started. Try again later.";
    const user = await open(job, {
      detail: () => job,
      routes: {
        "POST /hub/exports/5/publish/": () => {
          job = pushedOf({ publications: [publicationOf({ state: "failed", error_message: message })] });
          return { status: 503, body: { message } };
        },
      },
    });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await who().findByText("It is not known whether this will be published")).toBeInTheDocument();
    expect(who().getByText(/does not prove that nothing will be published/)).toBeInTheDocument();
    expect(screen.queryByText("Nothing was published")).not.toBeInTheDocument();
    expect(await who().findByText("The last publication is recorded as failed")).toBeInTheDocument();
    expect(who().getByText("Private")).toBeInTheDocument();
  });

  it("does not read an accepted publication with an unreadable answer as a refusal", async () => {
    const user = await open(pushedOf(), { routes: { "POST /hub/exports/5/publish/": { status: 202, body: null } } });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await who().findByText("It is not known whether this will be published")).toBeInTheDocument();
    expect(screen.queryByText("Nothing was published")).not.toBeInTheDocument();
  });

  it("offers only the wider step for a gated repository, and none for a public one", async () => {
    const user = await open(pushedOf({ repository_visibility: "gated" }));
    await user.click(publishOpener());
    expect(dialog().queryByRole("radio", { name: /^Gated/ })).not.toBeInTheDocument();
    expect(dialog().getByRole("radio", { name: /^Public/ })).toBeChecked();
  });

  it("says that a gated version which may only be gated goes no further", async () => {
    await open(
      pushedOf({
        repository_visibility: "gated",
        publish: { statement: PUBLISH_STATEMENT, license: "cc-by-nc-4.0", visibility_choices: ["gated"], blockers: [] },
      })
    );
    expect(who().getByText(/It is gated, and this version cannot be made public/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish…" })).not.toBeInTheDocument();
  });

  it("drops the warning of an unknown outcome once the repository is what was asked for", async () => {
    let job = pushedOf();
    const user = await open(job, {
      detail: () => job,
      routes: { "POST /hub/exports/5/publish/": { status: 503, body: { message: "Try again later." } } },
    });
    await user.click(publishOpener());
    await fill(user);
    await user.click(confirm());
    expect(await who().findByText("It is not known whether this will be published")).toBeInTheDocument();
    job = pushedOf({
      repository_visibility: "gated",
      publications: [publicationOf({ state: "done", finished_at: "2026-12-23T09:12:00Z" })],
    });
    await user.click(who().getByRole("button", { name: "Check again" }));
    expect(await who().findByText("Gated")).toBeInTheDocument();
    expect(who().queryByText("It is not known whether this will be published")).not.toBeInTheDocument();
  });

  it("offers nothing more for a public repository", async () => {
    await open(pushedOf({ repository_visibility: "public" }));
    expect(screen.queryByRole("button", { name: "Publish…" })).not.toBeInTheDocument();
  });

  it("forgets what was confirmed when the window is closed", async () => {
    const user = await open(pushedOf());
    await user.click(publishOpener());
    await fill(user);
    await user.click(dialog().getByRole("button", { name: "Keep it private" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: `Publish ${REPO}` })).not.toBeInTheDocument());
    await user.click(publishOpener());
    expect(statement()).not.toBeChecked();
    expect(typed()).toHaveValue("");
  });
});
