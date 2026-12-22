/* eslint-disable testing-library/no-node-access -- finding by text, then stepping to the control, is what keeps these
   tests fast: a query by role over the whole MUI form takes hundreds of milliseconds in jsdom */
/**
 * Shared steps of the form builder's Jest tests. Rows, boxes and buttons are found by their text and label.
 * A test that opens the builder restores `server.http` afterwards (`afterEach(restore)`).
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SchemaBuilder from "../ui/pages/container/AnnotationSchema/SchemaBuilder";
import renderWithProviders from "./renderWithProviders";
import { mockHttp } from "./http";

export const PRESETS_PATH = "GET /projects/schema/presets/";
export const PREVIEW_PATH = "POST /projects/schema/preview/";
export const VALID = { label_config: "<View></View>", task_data: {}, problems: [] };

export const server = { http: null };
export const restore = () => {
  server.http?.restore();
  server.http = null;
};

export const textField = (name, extra = {}) => ({ name, title: name, type: "text", ...extra });
export const choice = (name, codes, extra = {}) => ({
  name,
  title: `Title of ${name}`,
  type: "single_choice",
  options: codes.map((code) => ({ code, label: `Label ${code}` })),
  ...extra,
});

export function form(questions, fields = [textField("text")]) {
  return { format: 1, title: "A form", fields, questions };
}

/** The builder with `schema` loaded from a ready-made form. */
export async function openWith(schema, { routes = {} } = {}) {
  localStorage.setItem("shoonya_access_token", "tok");
  server.http = mockHttp({
    [PRESETS_PATH]: { body: [{ id: "p", title: schema.title, description: "", schema }] },
    [PREVIEW_PATH]: { body: VALID },
    ...routes,
  });
  const user = userEvent.setup();
  renderWithProviders(<SchemaBuilder />, { route: "/annotation-schema/new", role: 5 });
  await screen.findByText("Use this form", { selector: "button" });
  await choose(user, document.body, /^Ready-made form/, schema.title);
  await user.click(button("Use this form"));
  return user;
}

export const row = (name, level, scope = document.body) =>
  within(scope).getByText(name, { selector: level }).closest('[role="group"]');
export const question = (n) => row(`Question ${n}`, "h3");
export const field = (n) => row(`Field ${n}`, "h3");
export const option = (q, n, noun = "Option") => row(`${noun} ${n}`, "h4", question(q));
/** A text box by its label. */
export const box = (name, scope = document.body) =>
  within(scope).getByText(name, { selector: "label" }).control;
/** A list (MUI select) by its label. */
export const list = (name, scope = document.body) =>
  within(scope).getByText(name, { selector: "label" }).parentElement.querySelector('[role="button"]');
export const button = (name, scope = document.body) => within(scope).getByText(name, { selector: "button" });
export const queryButton = (name, scope = document.body) =>
  within(scope).queryByText(name, { selector: "button" });
/** A button that shows an icon only. */
export const icon = (name) => document.querySelector(`button[aria-label="${name}"]`);
/** A checkbox or radio button by its label. */
export const tick = (name, scope = document.body) =>
  within(scope).getByText(name, { selector: "span" }).closest("label").querySelector("input");
export const queryTick = (name, scope = document.body) =>
  within(scope).queryByText(name, { selector: "span" })?.closest("label")?.querySelector("input") ?? null;
/** A group of controls by its legend. */
export const fieldset = (name, scope = document.body) =>
  within(scope).getByText(name, { selector: "legend" }).closest("fieldset");
export const queryFieldset = (name, scope = document.body) =>
  within(scope).queryByText(name, { selector: "legend" })?.closest("fieldset") ?? null;

export async function choose(user, scope, label, optionName) {
  await user.click(list(label, scope));
  await user.click(screen.getByRole("option", { name: optionName }));
}

/** The names in an open list, closing it again. */
export async function choices(user, scope, label) {
  await user.click(list(label, scope));
  const names = screen.getAllByRole("option").map((item) => item.textContent);
  await user.keyboard("{Escape}");
  return names;
}

/** Puts `text` in place of what a box holds, as one input event. */
export async function replaceText(user, element, text) {
  await user.clear(element);
  if (text) await user.paste(text);
}

const posts = () => server.http.calls.filter((c) => c.method === "POST");

/** Runs the server check and gives back the schema that was sent. */
export async function check(user) {
  const before = posts().length;
  await user.click(button("Check the form"));
  await waitFor(() => expect(posts()).toHaveLength(before + 1));
  await screen.findByText("Check the form", { selector: "button" });
  return posts().pop().body.schema;
}

/** A preview answer with problems, as the server sends it. */
export const refused = (...problems) => ({
  status: 400,
  body: {
    message: "The questions are not valid.",
    problems: problems.map(([path, message, code = "x"]) => ({ path, code, message })),
    more: 0,
  },
});
