// Shared by the wizard's Jest files: mocked routes, and the steps that lead to a preview. Call `fakeClock()` once at
// the top of a test file.
import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HubImportWizard from "../HubImportWizard";
import renderWithProviders from "../../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../../test-utils/http";
import { LANGUAGES, checked, imported, jobOf, mappable } from "./jobs";

export const DATASET = { instance_id: 7, instance_name: "Kokborok web text", dataset_type: "DocumentRecord" };

export const env = { http: null };

export function fakeClock() {
  jest.setTimeout(30000);
  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.setItem("shoonya_access_token", "tok");
  });
  afterEach(() => {
    env.http.restore();
    localStorage.clear();
    jest.useRealTimers();
  });
}

/** The answers of GET /hub/imports/<id>/ in turn; the last one stays. An item may be {status, body}. */
export const inTurn = (...answers) => {
  let next = 0;
  return () => {
    const answer = answers[Math.min(next++, answers.length - 1)];
    return answer.status ? answer : { body: answer };
  };
};

const created = { inspect: () => jobOf(), preview: () => jobOf({ id: 12, kind: "preview" }), import: () => imported() };

export function open({ routes = {}, dataset = DATASET, jobs = [], beside = null } = {}) {
  env.http = mockHttp({
    "GET /data/instances/7": { body: dataset },
    "GET /projects/language_choices/": { body: LANGUAGES },
    "GET /workspaces/": { body: [{ id: 3, workspace_name: "Field work", is_archived: false }] },
    "GET /hub/imports/": { body: { count: jobs.length, results: jobs } },
    "POST /hub/imports/": ({ body }) => ({ status: 201, body: created[body.kind]() }),
    "GET /hub/imports/11/": inTurn(checked()),
    "GET /hub/imports/12/": inTurn(mappable()),
    ...routes,
  });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  return {
    user,
    ...renderWithProviders(
      <>
        {beside}
        <HubImportWizard />
      </>,
      {
        role: 5,
        route: "/datasets/7/import-from-hub",
        path: "/datasets/:datasetId/import-from-hub",
      }
    ),
  };
}

export const tick = (ms = 2000) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

export const settle = async () => {
  for (let turn = 0; turn < 3; turn += 1) await tick(10);
};

/** A click whose request is answered: inside `act`, and the clock moves a little for the mocked answer. */
export const press = async (element) => {
  // eslint-disable-next-line testing-library/no-unnecessary-act -- the request's answer must land in act
  await act(async () => {
    element.focus();
    fireEvent.click(element);
  });
  await settle();
};

export const posts = () => env.http.calls.filter((call) => call.method === "POST");
export const gets = (path) => env.http.calls.filter((call) => call.method === "GET" && call.url.endsWith(path));

export async function chooseOption(user, select, option) {
  await user.click(select);
  await user.click(screen.getByRole("option", { name: option }));
}

/** Check the repository, choose trp_Latn and ask for the preview. */
export async function toPreview(user) {
  await user.type(screen.getByRole("textbox", { name: /^Repository/ }), "HuggingFaceFW/fineweb-2");
  await press(screen.getByRole("button", { name: "Check" }));
  await tick();
  await chooseOption(user, screen.getByRole("combobox", { name: "Config" }), "trp_Latn");
  await press(screen.getByRole("button", { name: "Preview the first rows" }));
  await tick();
  await settle();
}
