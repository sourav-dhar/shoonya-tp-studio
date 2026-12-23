import React from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HubImportWizard from "./HubImportWizard";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { SHA, checked, inspectOf, jobOf, previewed } from "./__fixtures__/jobs";

// Card P4-3a: source, subset and preview. The server (backend hub/views.py) is the authority.

const DATASET = { instance_id: 7, instance_name: "Kokborok web text", dataset_type: "DocumentRecord" };

jest.setTimeout(30000);
let http;
beforeEach(() => {
  jest.useFakeTimers();
  localStorage.setItem("shoonya_access_token", "tok");
});
afterEach(() => {
  http.restore();
  localStorage.clear();
  jest.useRealTimers();
});

/** The answers of GET /hub/imports/<id>/ in turn; the last one stays. An item may be {status, body}. */
const inTurn = (...answers) => {
  let next = 0;
  return () => {
    const answer = answers[Math.min(next++, answers.length - 1)];
    return answer.status ? answer : { body: answer };
  };
};

function open({ routes = {}, dataset = DATASET } = {}) {
  http = mockHttp({
    "GET /data/instances/7": { body: dataset },
    // since P4-3b: the page looks for a running import, and the preview is followed by the mapping
    "GET /hub/imports/": { body: { count: 0, results: [] } },
    "GET /projects/language_choices/": { body: [["Kokborok", "Kokborok"]] },
    "POST /hub/imports/": ({ body }) => ({
      status: 201,
      body: body.kind === "inspect" ? jobOf() : jobOf({ id: 12, kind: "preview" }),
    }),
    "GET /hub/imports/11/": inTurn(checked()),
    "GET /hub/imports/12/": inTurn(previewed()),
    ...routes,
  });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  return {
    user,
    ...renderWithProviders(<HubImportWizard />, {
      role: 5,
      route: "/datasets/7/import-from-hub",
      path: "/datasets/:datasetId/import-from-hub",
    }),
  };
}

const tick = (ms = 2000) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
/**
 * A click whose request is answered. It is made inside `act` (userEvent leaves it, and React would then wait for a real
 * task), and the clock moves a little because the mocked answer is read on a timer.
 */
const press = async (element) => {
  // eslint-disable-next-line testing-library/no-unnecessary-act -- see above: the request's answer must land in act
  await act(async () => {
    element.focus();
    fireEvent.click(element);
  });
  for (let turn = 0; turn < 3; turn += 1) await tick(10);
};
const posts = () => http.calls.filter((call) => call.method === "POST");
const gets = (path) => http.calls.filter((call) => call.method === "GET" && call.url.endsWith(path));
const repoBox = () => screen.getByRole("textbox", { name: /^Repository/ });
const checkButton = () => screen.getByRole("button", { name: "Check" });
const previewButton = () => screen.getByRole("button", { name: "Preview the first rows" });

async function check(user, repo = "HuggingFaceFW/fineweb-2") {
  await user.type(repoBox(), repo);
  await press(checkButton());
  await tick();
}

async function chooseConfig(user, name) {
  await user.click(screen.getByRole("combobox", { name: "Config" }));
  await user.click(screen.getByRole("option", { name }));
}

it("has one heading, names the dataset and offers only the first step", async () => {
  open();
  expect(screen.getByRole("heading", { level: 1, name: "Import from Hugging Face" })).toBeInTheDocument();
  expect(await screen.findByText("Kokborok web text")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "1. Repository" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "3. Preview" })).toBeNull();
});

it("refuses a repository that is not owner/name without a request", async () => {
  const { user } = open();
  await user.type(repoBox(), "https://huggingface.co/datasets/a/b");
  await user.click(checkButton());
  expect(repoBox()).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText(/Write it as owner\/name/)).toBeInTheDocument();
  expect(posts()).toHaveLength(0);
});

it("refuses a revision that is not one without a request", async () => {
  const { user } = open();
  await user.type(screen.getByRole("textbox", { name: /^Revision/ }), "a..b");
  await check(user);
  expect(screen.getByRole("textbox", { name: /^Revision/ })).toHaveAttribute("aria-invalid", "true");
  expect(posts()).toHaveLength(0);
});

it("sends only the keys the server knows, without an empty revision, and trims the spaces", async () => {
  const { user } = open();
  await check(user, "  HuggingFaceFW/fineweb-2 ");
  expect(posts().map((call) => call.body)).toEqual([
    { dataset_instance_id: 7, kind: "inspect", repo_id: "HuggingFaceFW/fineweb-2" },
  ]);
});

it("waits for the check to finish, then shows what was found and the subset", async () => {
  const { user } = open({
    routes: { "GET /hub/imports/11/": inTurn(jobOf({ state: "queued" }), jobOf({ state: "running" }), checked()) },
  });
  await user.type(repoBox(), "HuggingFaceFW/fineweb-2");
  await press(checkButton());
  expect(screen.getByText("Waiting for the check to start.")).toBeInTheDocument();
  expect(repoBox()).toHaveAttribute("readonly");
  await tick(2000);
  await tick(3000);
  expect(screen.getByText("Checking the repository.")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
  await tick(4500);
  expect(screen.getByRole("heading", { level: 2, name: "2. Subset" })).toBeInTheDocument();
  expect(screen.getByText("The repository is checked. Choose a subset below.")).toBeInTheDocument();
  expect(screen.getByText("odc-by")).toBeInTheDocument();
  expect(screen.getByText(SHA)).toBeInTheDocument();
  expect(screen.getByText("Public")).toBeInTheDocument();
  expect(screen.getByText("2 configs, 3 splits")).toBeInTheDocument();
  expect(repoBox()).not.toHaveAttribute("readonly");
});

it("asks every 2 seconds at first and backs off to 10", async () => {
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(jobOf({ state: "running" })) } });
  await user.type(repoBox(), "a/b");
  await press(checkButton());
  const asked = [];
  let before = 0;
  for (let second = 0.5; second <= 70; second += 0.5) {
    await tick(500);
    if (gets("/hub/imports/11/").length > before) asked.push(second);
    before = gets("/hub/imports/11/").length;
  }
  const gaps = asked.slice(1).map((at, index) => at - asked[index]);
  expect(asked[0]).toBe(2);
  expect(gaps.slice(0, 3)).toEqual([3, 4.5, 7]);
  expect(gaps.slice(3).every((gap) => gap === 10)).toBe(true);
  expect(screen.getByText(/taking longer than usual/)).toBeInTheDocument();
});

it("stops asking when the page is left", async () => {
  const { user, unmount } = open({ routes: { "GET /hub/imports/11/": inTurn(jobOf({ state: "running" })) } });
  await check(user);
  unmount();
  await tick(60000);
  expect(gets("/hub/imports/11/")).toHaveLength(1);
});

it("keeps asking when one question fails, and says so", async () => {
  const { user } = open({
    routes: { "GET /hub/imports/11/": inTurn({ status: 502, body: {} }, checked()) },
  });
  await check(user);
  expect(screen.getByText(/The state of the job could not be read. Trying again./)).toBeInTheDocument();
  await tick(3000);
  expect(screen.getByRole("heading", { name: "2. Subset" })).toBeInTheDocument();
});

it("stops when the job is gone", async () => {
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn({ status: 404, body: { detail: "Not found." } }) } });
  await check(user);
  expect(screen.getByRole("alert")).toHaveTextContent("This job can no longer be read. Check again.");
  await tick(60000);
  expect(gets("/hub/imports/11/")).toHaveLength(1);
});

it("shows why a check failed, as text", async () => {
  const error_message = "<b>Hugging Face has no such dataset or revision.</b>";
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(jobOf({ state: "failed", error_message })) } });
  await check(user);
  expect(screen.getByRole("alert")).toHaveTextContent(error_message);
  expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
});

it("says that import is not switched on when the job cannot be handed over (503)", async () => {
  const { user } = open({
    routes: { "POST /hub/imports/": { status: 503, body: { message: "The job could not be started. Try again later." } } },
  });
  await check(user);
  expect(screen.getByRole("alert")).toHaveTextContent("Import from Hugging Face is not switched on");
  expect(screen.getByRole("alert")).toHaveTextContent("Nothing was started");
});

it.each([
  [403, { message: "Only an organisation owner or Admin can import from Hugging Face." }, "Only an organisation owner or Admin"],
  [400, { message: "Choose a dataset of the DocumentRecord type." }, "Choose a dataset of the DocumentRecord type."],
  [429, { detail: "Request was throttled. Expected available in 9 seconds." }, "Request was throttled."],
  [404, { detail: "Not found." }, "Not found."],
])("shows the server's refusal of status %s", async (status, body, text) => {
  const { user } = open({ routes: { "POST /hub/imports/": { status, body } } });
  await check(user);
  expect(screen.getByRole("alert")).toHaveTextContent(text);
});

it("cancels the check: the request is sent, the state is shown and the focus returns to Check", async () => {
  const { user } = open({
    routes: {
      "GET /hub/imports/11/": inTurn(jobOf({ state: "running" }), jobOf({ state: "cancel_requested" }), jobOf({ state: "cancelled" })),
      "POST /hub/imports/11/cancel/": { body: jobOf({ state: "cancel_requested" }) },
    },
  });
  await check(user);
  await press(screen.getByRole("button", { name: "Cancel the check" }));
  expect(posts().map((call) => call.url)).toContainEqual(expect.stringMatching(/\/hub\/imports\/11\/cancel\/$/));
  expect(screen.getByText("Cancelling the check.")).toBeInTheDocument();
  expect(checkButton()).toHaveFocus();
  // not stuck: a new check may be started while hub-io has not answered
  expect(repoBox()).not.toHaveAttribute("readonly");
  await tick(3000);
  await tick(4500);
  expect(screen.getByText("The check was cancelled. Nothing was kept.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Cancel the check" })).toBeNull();
});

it("says when the job could not be cancelled and keeps waiting", async () => {
  const { user } = open({
    routes: {
      "GET /hub/imports/11/": inTurn(jobOf({ state: "running" }), jobOf({ state: "running" }), checked()),
      "POST /hub/imports/11/cancel/": { status: 503, body: { message: "The job could not be cancelled. Try again later." } },
    },
  });
  await check(user);
  await press(screen.getByRole("button", { name: "Cancel the check" }));
  expect(screen.getByRole("alert")).toHaveTextContent("The job could not be cancelled. Try again later.");
  await tick(3000);
  await tick(4500);
  expect(screen.getByRole("heading", { name: "2. Subset" })).toBeInTheDocument();
});

it("previews the chosen config and split of the checked commit, only after the check", async () => {
  const { user } = open();
  await check(user);
  expect(previewButton()).toBeDisabled();
  await chooseConfig(user, "trp_Latn");
  expect(screen.getByText("226 rows.")).toBeInTheDocument();
  await user.click(previewButton());
  await tick();
  expect(posts()[1].body).toEqual({
    dataset_instance_id: 7,
    kind: "preview",
    repo_id: "HuggingFaceFW/fineweb-2",
    revision: SHA,
    config: "trp_Latn",
    split: "train",
  });
  expect(screen.getByRole("heading", { level: 2, name: "3. Preview" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "First rows of trp_Latn, train" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "4. Columns" })).toBeInTheDocument();
});

it("says how much of a partly converted split can be read", async () => {
  const { user } = open();
  await check(user);
  await chooseConfig(user, "ben_Beng");
  expect(screen.getByText("Only the first 1,200,000 rows can be read, of about 15,244,820.")).toBeInTheDocument();
});

it("drops the subset and the preview when the repository is changed", async () => {
  const { user } = open();
  await check(user);
  await chooseConfig(user, "trp_Latn");
  await user.click(previewButton());
  await tick();
  await user.type(repoBox(), "x");
  expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "3. Preview" })).toBeNull();
});

it("drops the preview when another subset is chosen", async () => {
  const { user } = open();
  await check(user);
  await chooseConfig(user, "trp_Latn");
  await user.click(previewButton());
  await tick();
  await chooseConfig(user, "ben_Beng");
  expect(screen.queryByRole("heading", { name: "3. Preview" })).toBeNull();
});

it("can cancel a preview", async () => {
  const { user } = open({
    routes: {
      "GET /hub/imports/12/": inTurn(jobOf({ id: 12, kind: "preview", state: "running" })),
      "POST /hub/imports/12/cancel/": { body: jobOf({ id: 12, kind: "preview", state: "cancelled" }) },
    },
  });
  await check(user);
  await chooseConfig(user, "trp_Latn");
  await user.click(previewButton());
  await tick();
  await press(screen.getByRole("button", { name: "Cancel the preview" }));
  expect(screen.getByText("The preview was cancelled. Nothing was kept.")).toBeInTheDocument();
  expect(previewButton()).toHaveFocus();
});

it("shows an unknown licence in words that say what it is good for", async () => {
  const inspect = inspectOf({ license: null });
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect })) } });
  await check(user);
  expect(screen.getByText(/No licence is stated/)).toHaveTextContent("only for private use");
});

it("shows the licence, the config names and the access flags of the repository as text", async () => {
  const inspect = inspectOf({
    license: "<img src=x onerror=alert(1)>",
    gated: true,
    splits: [{ config: "__proto__", split: "train", num_rows: 3 }],
  });
  const { user, container } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect })) } });
  await check(user);
  /* eslint-disable testing-library/no-container, testing-library/no-node-access */
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("<img src=x onerror=alert(1)>").closest("bdi")).not.toBeNull();
  /* eslint-enable testing-library/no-container, testing-library/no-node-access */
  expect(screen.getByText("Gated")).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Config" })).toHaveValue("__proto__");
  expect(previewButton()).toBeEnabled();
});

it("says when the dataset viewer cannot read the repository, and offers no subset", async () => {
  const inspect = inspectOf({ viewer: false, splits: [] });
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect })) } });
  await check(user);
  expect(screen.getByText(/dataset viewer cannot read this repository/)).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("The repository is checked, but it cannot be imported.");
  expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
});

it("does not suggest leaving the revision out when none was given", async () => {
  const inspect = inspectOf({ viewer: false, splits: [], gated: true });
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect })) } });
  await check(user);
  expect(screen.getByText(/dataset viewer cannot read this repository/)).toBeInTheDocument();
  expect(screen.queryByText(/try without/)).toBeNull();
});

it("suggests leaving the revision out when the check named one", async () => {
  const inspect = inspectOf({ viewer: false, splits: [] });
  const job = checked({ inspect, revision: "v1.0" });
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(job) } });
  await user.type(screen.getByRole("textbox", { name: /^Revision/ }), "v1.0");
  await check(user);
  expect(screen.getByText(/try the check without the revision/)).toBeInTheDocument();
});

it("renders only some of a very long list of configs, and finds the others by typing", async () => {
  const splits = Array.from({ length: 300 }, (_, i) => ({ config: `lang_${i}`, split: "train", num_rows: i }));
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(checked({ inspect: inspectOf({ splits }) })) } });
  await check(user);
  await user.click(screen.getByRole("combobox", { name: "Config" }));
  expect(screen.getAllByRole("option")).toHaveLength(100);
  await user.type(screen.getByRole("combobox", { name: "Config" }), "lang_299");
  await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "lang_299" }));
  expect(screen.getByText("299 rows.")).toBeInTheDocument();
});

it("offers no form for a dataset of another type", async () => {
  open({ dataset: { ...DATASET, dataset_type: "SentenceText" } });
  expect(await screen.findByText(/only for datasets of the DocumentRecord type/)).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: /^Repository/ })).toBeNull();
});

/**
 * Holds the next request that `wanted` picks until `release()`; an aborted one rejects, as `fetch` does.
 * `release` answers it from the mocked routes.
 */
function hold(wanted) {
  const answer = global.fetch;
  let release = null;
  let held = false;
  global.fetch = (input, init = {}) => {
    if (held || !wanted(String(input), init.method || "GET")) return answer(input, init);
    held = true;
    return new Promise((resolve, reject) => {
      release = () => resolve(answer(input, init));
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    });
  };
  return async () => {
    await act(async () => release());
    for (let turn = 0; turn < 6; turn += 1) await tick(10);
  };
}
const askFor = (id) => (url, method) => method === "GET" && url.endsWith(`/hub/imports/${id}/`);
const creation = (url, method) => method === "POST" && url.endsWith("/hub/imports/");

describe("answers that come too late are not used", () => {
  it("a check's answer, after the repository was changed", async () => {
    const { user } = open({
      routes: { "POST /hub/imports/11/cancel/": { body: jobOf({ state: "cancel_requested" }) } },
    });
    const release = hold(askFor(11));
    await check(user);
    await press(screen.getByRole("button", { name: "Cancel the check" }));
    await user.type(repoBox(), "x");
    await release();
    await tick(60000);
    expect(screen.queryByRole("heading", { name: "2. Subset" })).toBeNull();
    expect(screen.queryByText("odc-by")).toBeNull();
  });

  it("a preview that was still being asked for when the repository was changed", async () => {
    const { user } = open();
    await check(user);
    await chooseConfig(user, "trp_Latn");
    const release = hold(creation);
    await press(previewButton());
    await user.type(repoBox(), "x");
    await release();
    await tick(60000);
    expect(screen.queryByRole("heading", { name: "3. Preview" })).toBeNull();
    expect(gets("/hub/imports/12/")).toHaveLength(0);
  });

  it("a preview's state, after the repository was changed", async () => {
    const { user } = open();
    await check(user);
    await chooseConfig(user, "trp_Latn");
    const release = hold(askFor(12));
    await press(previewButton());
    await tick();
    await user.type(repoBox(), "x");
    await release();
    expect(screen.queryByRole("heading", { name: "3. Preview" })).toBeNull();
  });

  it.each([
    ["cancel_requested", "Cancelling the check."],
    ["cancelled", "The check was cancelled. Nothing was kept."],
  ])("an older `running`, after the cancellation answered %s", async (state, line) => {
    const { user } = open({
      routes: {
        "GET /hub/imports/11/": inTurn(jobOf({ state: "running" })),
        "POST /hub/imports/11/cancel/": { body: jobOf({ state }) },
      },
    });
    const release = hold(askFor(11));
    await check(user);
    await press(screen.getByRole("button", { name: "Cancel the check" }));
    await release();
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel the check" })).toBeNull();
  });
});

it("makes one job when Enter is pressed twice", async () => {
  const { user } = open();
  await user.type(repoBox(), "a/b");
  await user.type(repoBox(), "{Enter}{Enter}");
  await tick();
  expect(posts()).toHaveLength(1);
});

describe("a request that never answers", () => {
  it("to make the job: given up after 30 seconds, and the form is usable again", async () => {
    const { user } = open();
    hold(creation);
    await check(user);
    expect(repoBox()).toHaveAttribute("readonly");
    await tick(31000);
    expect(screen.getByRole("alert")).toHaveTextContent("The server could not be reached.");
    expect(repoBox()).not.toHaveAttribute("readonly");
  });

  it("for the job's state: given up after 30 seconds, and asked again", async () => {
    const { user } = open();
    hold(askFor(11));
    await check(user);
    await tick(31000);
    expect(screen.getByText(/The state of the job could not be read/)).toBeInTheDocument();
    await tick(5000);
    expect(screen.getByRole("heading", { name: "2. Subset" })).toBeInTheDocument();
  });
});

it.each([
  ["repository", "not a repository", "", /^Repository/],
  ["revision", "a/b", "a..b", /^Revision/],
])("puts the focus on a %s that is refused, so that its message is read", async (_, repo, revision, name) => {
  const { user } = open();
  if (revision) await user.type(screen.getByRole("textbox", { name: /^Revision/ }), revision);
  await user.type(repoBox(), repo);
  await user.click(checkButton());
  expect(screen.getByRole("textbox", { name })).toHaveFocus();
});

it.each([
  ["finishes", checked()],
  ["fails", jobOf({ state: "failed", error_message: "No." })],
])("does not drop the focus when the job %s while Cancel has it", async (_, end) => {
  const { user } = open({ routes: { "GET /hub/imports/11/": inTurn(jobOf({ state: "running" }), end) } });
  await check(user);
  act(() => screen.getByRole("button", { name: "Cancel the check" }).focus());
  await tick(3000);
  for (let turn = 0; turn < 6; turn += 1) await tick(10);
  expect(screen.queryByRole("button", { name: "Cancel the check" })).toBeNull();
  expect(checkButton()).toHaveFocus();
});
