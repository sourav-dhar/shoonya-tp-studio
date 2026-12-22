/* eslint-disable testing-library/no-unnecessary-act -- the debounce is moved on with fake timers */
import React from "react";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LabelStudio from "@heartexlabs/label-studio";
import SchemaPreview from "./SchemaPreview";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import { PREVIEW_PATH, choice, form, textField } from "../../../../test-utils/schemaBuilder";

// Card P2-2a: the preview mounts the real Label Studio with the form the SERVER generated, and nothing else.

jest.mock("@heartexlabs/label-studio", () => {
  const made = [];
  class Mock {
    constructor(node, options) {
      this.node = node;
      this.options = options;
      this.destroyed = 0;
      made.push(this);
      // `late`: as 1.4.0, `destroy` does nothing until the screen is built, a few turns after `new`
      if (Mock.late) {
        this.destroy = () => {};
        Promise.resolve().then(() => {
          this.destroy = () => {
            this.destroyed += 1;
          };
        });
      }
    }

    destroy() {
      this.destroyed += 1;
    }
  }
  Mock.made = made;
  // as the real module: it puts its key registry on the window when it is first imported
  Mock.hotkeys = { released: 0, unbindAll: () => (Mock.hotkeys.released += 1) };
  global.HtxHotkeys = Mock.hotkeys;
  return { __esModule: true, default: Mock };
});

const LABEL_CONFIG = '<View><Header value="from the server"/></View>';
const TASK = { record_id: 3, language: "Bengali", f_text: "<View>a record</View>" };
const SERVER = { label_config: LABEL_CONFIG, task_data: TASK, problems: [] };
const DRAFT = form([choice("keep", ["yes", "no"], { title: "<View>Keep?</View>" })]);
const titled = (title) => ({ ...DRAFT, title });

let http;
beforeEach(() => {
  jest.useFakeTimers();
  LabelStudio.made.length = 0;
  LabelStudio.late = false;
  localStorage.setItem("shoonya_access_token", "tok");
});
afterEach(() => {
  http?.restore();
  http = null;
  jest.useRealTimers();
});

const serve = (answer) => {
  http = mockHttp({ [PREVIEW_PATH]: answer });
};
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const wait = (ms = 900) => act(async () => jest.advanceTimersByTime(ms));
/** Let the debounce pass, the answer arrive and the lazy screen mount. */
async function settle() {
  await wait();
  await wait(0);
  await wait(0);
}

// the preview under the app's providers, with its properties held here so that a test can change them
function open(props = {}) {
  const onCheck = jest.fn();
  let set;
  const Harness = () => {
    const [current, setCurrent] = React.useState({ schema: DRAFT, datasetId: "7", onCheck, ...props });
    set = setCurrent;
    return <SchemaPreview {...current} />;
  };
  const view = renderWithProviders(<Harness />, { role: 5 });
  const change = (changes) => act(() => set((current) => ({ ...current, ...changes })));
  return { ...view, onCheck, change };
}

const show = async (someone) => {
  await someone.click(screen.getByRole("checkbox", { name: "Show preview" }));
  await settle();
};

it("mounts LS only with the server's config and task data", async () => {
  serve({ body: SERVER });
  const view = open();
  await show(user());

  expect(http.calls.map((call) => call.body)).toEqual([{ schema: DRAFT, dataset_instance_id: 7 }]);
  expect(LabelStudio.made).toHaveLength(1);
  const [studio] = LabelStudio.made;
  expect(studio.options.config).toBe(LABEL_CONFIG);
  expect(studio.options.task).toEqual({ id: 1, data: TASK, annotations: [], predictions: [] });
  expect(screen.getByRole("region", { name: "Preview (example, not saved)" })).toContainElement(studio.node);
  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: true, schema: DRAFT });
});

it("has no submit, update or skip", async () => {
  serve({ body: SERVER });
  open();
  await show(user());

  const { options } = LabelStudio.made[0];
  expect(options.interfaces).toEqual(["panel"]);
  expect(Object.keys(options).filter((key) => /^on(Submit|Update|Skip|Delete)/.test(key))).toEqual([]);
});

it("shows problems instead of a preview for an invalid draft", async () => {
  serve({
    status: 400,
    body: {
      message: "The questions are not valid.",
      problems: [{ path: "questions[0].options[1].code", code: "duplicate", message: "This code is used twice." }],
      more: 2,
    },
  });
  const view = open();
  await show(user());

  expect(screen.getByText("Question 1 (<View>Keep?</View>), option 2, code: This code is used twice.")).toBeInTheDocument();
  expect(screen.getByText("And 2 more.")).toBeInTheDocument();
  expect(LabelStudio.made).toEqual([]);
  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: false, schema: DRAFT });
});

it("destroys the old preview when the form changes, when it stops being valid and when it goes away", async () => {
  let answer = SERVER;
  serve(() => (answer.problems.length ? { status: 400, body: answer } : { body: answer }));
  const view = open();
  await show(user());
  const [first] = LabelStudio.made;

  answer = { ...SERVER, label_config: "<View/>" };
  view.change({ schema: titled("Changed") });
  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: false, schema: titled("Changed") });
  await settle();
  expect(first.destroyed).toBeGreaterThan(0);
  expect(LabelStudio.made).toHaveLength(2);
  const [, second] = LabelStudio.made;
  expect(second.options.config).toBe("<View/>");
  expect(second.node).not.toBe(first.node);
  expect(first.node).not.toBeInTheDocument();

  answer = { message: "The questions are not valid.", problems: [{ path: "title", message: "Empty." }] };
  view.change({ schema: titled("") });
  await settle();
  expect(second.destroyed).toBeGreaterThan(0);
  expect(LabelStudio.made).toHaveLength(2);

  answer = SERVER;
  view.change({ schema: DRAFT });
  await settle();
  const third = LabelStudio.made[2];
  view.unmount();
  expect(third.destroyed).toBeGreaterThan(0);
});

it("asks once, after the typing has stopped", async () => {
  serve({ body: SERVER });
  const view = open();
  await user().click(screen.getByRole("checkbox", { name: "Show preview" }));
  for (const title of ["a", "ab", "abc"]) {
    await wait(300);
    view.change({ schema: titled(title) });
  }
  expect(http.calls).toEqual([]);
  await settle();
  expect(http.calls.map((call) => call.body.schema.title)).toEqual(["abc"]);
});

it("does not ask about a form without a field and a question", async () => {
  serve({ body: SERVER });
  open({ schema: form([], [textField("text")]) });
  await show(user());

  expect(screen.getByText("Add a field and a question to see the preview.")).toBeInTheDocument();
  expect(http.calls).toEqual([]);
});

it("mounts nothing and asks nothing while hidden, and destroys on hiding", async () => {
  serve({ body: SERVER });
  open();
  await settle();
  expect(http.calls).toEqual([]);

  const someone = user();
  await show(someone);
  await show(someone);
  expect(LabelStudio.made[0].destroyed).toBeGreaterThan(0);
  expect(http.calls).toHaveLength(1);
});

it("checks a hidden preview when the caller needs to know whether the form is valid", async () => {
  serve({ body: SERVER });
  const view = open({ alwaysCheck: true });
  await settle();

  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: true, schema: DRAFT });
  expect(LabelStudio.made).toEqual([]);
});

it("puts sample text in place of the record, and example text where there is no dataset", async () => {
  serve({ body: SERVER });
  const fields = [textField("title"), textField("body", { source: "text", primary: true })];
  const schema = form([choice("keep", ["yes", "no"])], fields);
  const view = open({ schema });
  const someone = user();
  await show(someone);
  await someone.type(screen.getByRole("textbox", { name: "Sample text (optional)" }), "<b>mine</b>");
  await settle();
  expect(http.calls.at(-1).body).toEqual({ schema, sample_fields: { text: "<b>mine</b>" } });

  await someone.clear(screen.getByRole("textbox", { name: "Sample text (optional)" }));
  view.change({ datasetId: null });
  await settle();
  expect(http.calls.at(-1).body).toEqual({
    schema,
    sample_fields: { title: "Example text of the column title.", text: "Example text of the column text." },
  });
});

it("does not show a late answer about an older draft", async () => {
  const waiting = [];
  serve({ body: SERVER });
  const real = global.fetch;
  global.fetch = (...args) => new Promise((resolve) => waiting.push(() => real(...args).then(resolve)));
  const view = open();
  await show(user());
  view.change({ schema: titled("Newer") });
  await settle();
  expect(waiting).toHaveLength(2);

  await act(async () => waiting[0]());
  await wait(0);
  expect(LabelStudio.made).toEqual([]);
  await act(async () => waiting[1]());
  await settle();
  expect(LabelStudio.made).toHaveLength(1);
  global.fetch = real;
});

it("says when it is asking too often, and asks again after the time the server names", async () => {
  let throttled = true;
  serve(() =>
    throttled
      ? { status: 429, body: { detail: "Request was throttled. Expected available in 5 seconds." } }
      : { body: SERVER }
  );
  open();
  await show(user());
  expect(screen.getByText(/asked for too often/)).toBeInTheDocument();
  expect(LabelStudio.made).toEqual([]);

  throttled = false;
  await wait(5000);
  await settle();
  expect(http.calls).toHaveLength(2);
  expect(LabelStudio.made).toHaveLength(1);
});

it.each([
  [{ status: 500, body: {} }, "The preview could not be made."],
  [{ status: 400, body: { message: "Choose a dataset of the DocumentRecord type." } }, "Choose a dataset of the DocumentRecord type."],
  [{ body: { problems: [] } }, "The preview could not be made."],
])("says why there is no preview, and can be asked again", async (refusal, message) => {
  let answer = refusal;
  serve(() => answer);
  const view = open();
  const someone = user();
  await show(someone);
  expect(screen.getByText(message)).toBeInTheDocument();
  expect(LabelStudio.made).toEqual([]);
  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: false, schema: DRAFT });

  answer = { body: SERVER };
  await someone.click(screen.getByRole("button", { name: "Try again" }));
  await settle();
  expect(LabelStudio.made).toHaveLength(1);
});

it("takes down a screen that was still being built", async () => {
  LabelStudio.late = true;
  serve({ body: SERVER });
  const view = open();
  const someone = user();
  await someone.click(screen.getByRole("checkbox", { name: "Show preview" }));
  await wait();
  await wait(0);
  // unmounted in the same turn as the screen is made, before its `destroy` is the real one
  await act(async () => {
    while (!LabelStudio.made.length) await Promise.resolve(); // eslint-disable-line no-await-in-loop
    view.unmount();
  });
  await wait(0);
  expect(LabelStudio.made[0].destroyed).toBe(1);
});

it.each([
  [{ status: 429, body: { detail: "Request was throttled. Expected available in 60 seconds." } }],
  [{ status: 500, body: {} }],
])("shows the preview again when a refused change is undone (%#)", async (refusal) => {
  let answer = { body: SERVER };
  serve(() => answer);
  const view = open();
  await show(user());

  answer = refusal;
  view.change({ schema: titled("Changed") });
  await settle();
  answer = { body: SERVER };
  view.change({ schema: DRAFT });
  await settle();

  expect(screen.queryByText("Updating the preview.")).not.toBeInTheDocument();
  expect(view.onCheck).toHaveBeenLastCalledWith({ valid: true, schema: DRAFT });
});

it("releases its own keys also after another screen has put a registry of its own on the window", async () => {
  serve({ body: SERVER });
  const first = open();
  await show(user());
  first.unmount();

  // an annotation screen loads the vendored build, which assigns window.HtxHotkeys again
  const other = { unbindAll: jest.fn() };
  window.HtxHotkeys = other;
  const released = LabelStudio.hotkeys.released;
  const second = open();
  await show(user());
  second.unmount();

  expect(LabelStudio.hotkeys.released).toBeGreaterThan(released);
  expect(other.unbindAll).not.toHaveBeenCalled();
});
