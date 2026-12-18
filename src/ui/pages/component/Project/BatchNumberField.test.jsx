import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import BatchNumberField, { BATCH_NUMBER_HELP } from "./BatchNumberField";

const Harness = ({ initial = "" }) => {
  const [value, setValue] = useState(initial);
  return <BatchNumberField value={value} onChange={setValue} />;
};

describe("BatchNumberField", () => {
  it("shows no message for an empty field or for the initial empty-array state", () => {
    const { rerender } = render(<BatchNumberField value="" onChange={() => {}} />);
    expect(screen.queryByText(BATCH_NUMBER_HELP)).toBeNull();
    rerender(<BatchNumberField value={[]} onChange={() => {}} />);
    expect(screen.queryByText(BATCH_NUMBER_HELP)).toBeNull();
  });

  it.each(["1", "1,2,3", "1, 2", "5-8", "1,2,5-8", "1,"])("accepts %j without a message", (text) => {
    render(<BatchNumberField value={text} onChange={() => {}} />);
    expect(screen.queryByText(BATCH_NUMBER_HELP)).toBeNull();
    expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-invalid", "true");
  });

  it.each(["abc", "1;2", "3-1", "-5", "1,,2", "window.alert(1)", "1-99999999"])("explains why %j is rejected", (text) => {
    render(<BatchNumberField value={text} onChange={() => {}} />);
    expect(screen.getByText(BATCH_NUMBER_HELP)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows the message while typing a bad value and clears it when fixed", async () => {
    render(<Harness />);
    const field = screen.getByRole("textbox");
    await userEvent.type(field, "1-");
    expect(screen.getByText(BATCH_NUMBER_HELP)).toBeInTheDocument();
    await userEvent.type(field, "3");
    expect(screen.queryByText(BATCH_NUMBER_HELP)).toBeNull();
    expect(field).toHaveValue("1-3");
  });

  it("passes the typed text up unchanged", async () => {
    const onChange = jest.fn();
    render(<BatchNumberField value="" onChange={onChange} />);
    await userEvent.type(screen.getByRole("textbox"), "7");
    expect(onChange).toHaveBeenCalledWith("7");
  });
});
