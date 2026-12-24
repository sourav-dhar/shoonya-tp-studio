import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RetiredLanguageOptions from "./RetiredLanguageOptions";

// The same wiring as the OCR screens: the new selection is whatever options are selected.
const Picker = ({ stored, onSelect }) => {
  const [selected, setSelected] = useState(stored);
  return (
    <select
      multiple
      value={selected}
      onChange={(e) => {
        const next = Array.from(e.target.selectedOptions, (o) => o.value);
        setSelected(next);
        onSelect(next);
      }}
    >
      <option value="Hindi">Hindi</option>
      <option value="Sylheti">Sylheti</option>
      <RetiredLanguageOptions selected={selected} />
    </select>
  );
};

const optionValues = () => screen.getAllByRole("option").map((o) => o.value);

describe("RetiredLanguageOptions", () => {
  it.each(["Mymensingh", "Dhakaiya"])("keeps a stored %s when a language is added", async (name) => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    render(<Picker stored={[name]} onSelect={onSelect} />);

    await user.selectOptions(screen.getByRole("listbox"), "Hindi");

    expect(onSelect).toHaveBeenLastCalledWith(["Hindi", name]);
  });

  it("offers a retired language to nobody who does not already have it", () => {
    render(<Picker stored={["Hindi"]} onSelect={jest.fn()} />);
    expect(optionValues()).toEqual(["Hindi", "Sylheti"]);
  });

  it("lists a stored one once, and lets it be removed", async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    render(<Picker stored={["Dhakaiya", "Dhakaiya", "Hindi"]} onSelect={onSelect} />);
    expect(optionValues()).toEqual(["Hindi", "Sylheti", "Dhakaiya"]);

    await user.deselectOptions(screen.getByRole("listbox"), "Dhakaiya");

    expect(onSelect).toHaveBeenLastCalledWith(["Hindi"]);
    expect(optionValues()).toEqual(["Hindi", "Sylheti"]);
  });
});
