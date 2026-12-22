import React, { useReducer } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material";
import OptionTable from "./OptionTable";
import { emptySchema, schemaReducer, toSchema } from "./schemaModel";
import themeDefault from "../../../theme/theme";

let latest;
function Harness() {
  const [state, dispatch] = useReducer(schemaReducer, undefined, () => {
    let s = schemaReducer(emptySchema(), { type: "addQuestion" });
    const [q] = s.questions;
    s = schemaReducer(s, { type: "updateOption", questionId: q.id, id: q.options[0].id, changes: { hotkey: "k" } });
    return s;
  });
  latest = state;
  return (
    <ThemeProvider theme={themeDefault}>
      <OptionTable state={state} question={state.questions[0]} dispatch={dispatch} focus={() => {}} />
    </ThemeProvider>
  );
}

const row = (n) => screen.getByRole("group", { name: `Option ${n}` });
const open = async (user, n, label) => user.click(within(row(n)).getByRole("button", { name: label }));

test("the key picker never offers u or a key another option has", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await open(user, 2, /^Key/);
  const offered = screen.getAllByRole("option").map((o) => o.textContent);
  expect(offered).toContain("a");
  expect(offered).not.toContain("u");
  expect(offered).not.toContain("k");
});

test("the row that has a key still offers it", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await open(user, 1, /^Key/);
  expect(screen.getByRole("option", { name: "k" })).toBeInTheDocument();
});

test("colours are named, not only shown", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await open(user, 1, /^Colour/);
  const names = screen.getAllByRole("option").map((o) => o.textContent);
  expect(names).toEqual(["Not set", "Green", "Red", "Amber", "Blue", "Purple", "Teal", "Grey"]);
  await user.click(screen.getByRole("option", { name: "Teal" }));
  expect(toSchema(latest).questions[0].options[0].colour).toBe("teal");
});

test("Move up and Move down reorder options", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.type(within(row(2)).getByRole("textbox", { name: /^Label/ }), "Second");
  expect(screen.getByRole("button", { name: "Move option 1 up" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Move option 2 up" }));
  expect(within(row(1)).getByRole("textbox", { name: /^Label/ })).toHaveValue("Second");
  await user.click(screen.getByRole("button", { name: "Remove option 2" }));
  expect(screen.getAllByRole("group")).toHaveLength(1);
});
