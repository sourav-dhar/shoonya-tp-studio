import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import DataTable from "../../container/OCRTable.jsx/DataTable";
import PhoneticScope from "./PhoneticScope";
import { resetPhoneticForTests, setPhonetic, typesPhonetically } from "../../../../utils/phonetic/store";
import { keydown, settle, type } from "../../../../test-utils/typing";

beforeEach(() => {
  localStorage.clear();
  resetPhoneticForTests();
});

const press = async (field, init) => {
  await act(async () => {
    keydown(field, init);
    await settle();
  });
};

const typeIn = async (field, text) => {
  await act(async () => {
    field.focus();
    await type(field, text);
  });
};

const CTRL_M = { key: "m", code: "KeyM", ctrlKey: true };

const COLUMNS = [{ accessor: "a", Header: "A" }];

// The table with rows that keep what is typed, as the screen above it does.
const Table = ({ rows }) => {
  const [data, setData] = useState(rows);
  return (
    <DataTable
      columns={COLUMNS}
      data={data}
      onCellEdit={(row, column, value) =>
        setData((old) => old.map((cells, i) => (i === row ? { ...cells, [column]: value } : cells)))
      }
      onCellSelect={() => {}}
      mergedCells={{}}
      ProjectDetails={{ tgt_language: "Bengali" }}
    />
  );
};

// Switching must not swap the box for another one: the focus and the caret stay, and Ctrl+M can switch back.
it("the OCR table keeps the same box when phonetic typing is switched off and on", async () => {
  render(<Table rows={[{ a: "" }]} />);
  // eslint-disable-next-line testing-library/no-node-access
  const cell = document.querySelector("td .cell-content, tbody td:not(:first-child)");
  await act(async () => {
    cell.click();
    await settle();
  });
  // eslint-disable-next-line testing-library/no-node-access
  const box = document.querySelector(".top-editor-textarea");
  await typeIn(box, "ami ");
  expect(box).toHaveValue("আমি ");
  await press(box, CTRL_M);
  expect(box).toBeInTheDocument();
  expect(box).toHaveFocus();
  await typeIn(box, "ok ");
  expect(box).toHaveValue("আমি ok ");
  await press(box, CTRL_M);
  await typeIn(box, "jai");
  expect(box).toHaveValue("আমি ok জাই");
});

// Label Studio draws search boxes of its own (the OCR screens' label filter): their words are English.
it("in Label Studio only the answer boxes convert, not its own search boxes", async () => {
  render(
    <PhoneticScope language="Bengali" fields="labelStudio">
      <input aria-label="filter" type="text" placeholder="Filter Labels" />
      <input aria-label="one-line answer" type="text" name="output_text" />
      <div data-testid="textarea-region">
        <input aria-label="committed line" type="text" />
      </div>
      <textarea aria-label="answer" />
    </PhoneticScope>,
  );
  for (const [name, written] of [
    ["filter", "ami"],
    ["one-line answer", "আমি"],
    ["committed line", "আমি"],
    ["answer", "আমি"],
  ]) {
    const box = screen.getByRole("textbox", { name });
    // eslint-disable-next-line no-await-in-loop
    await typeIn(box, "ami");
    expect([name, box.value]).toEqual([name, written]);
  }
});

// The OCR screens' Shift+D, V and F insert formula marks; in a box that types phonetically they are letters.
it("says whether a box is typing phonetically now", () => {
  render(
    <>
      <PhoneticScope language="Bengali">
        <textarea aria-label="answer" />
      </PhoneticScope>
      <textarea aria-label="notes" />
    </>,
  );
  const answer = screen.getByRole("textbox", { name: "answer" });
  expect(typesPhonetically(answer, "Bengali")).toBe(true);
  expect(typesPhonetically(screen.getByRole("textbox", { name: "notes" }), "Bengali")).toBe(false);
  expect(typesPhonetically(answer, "Kokborok")).toBe(false);
  expect(typesPhonetically(null, "Bengali")).toBe(false);
  act(() => setPhonetic("Bengali", { on: false }));
  expect(typesPhonetically(answer, "Bengali")).toBe(false);
});
