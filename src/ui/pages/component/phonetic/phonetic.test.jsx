import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { keydown, settle, type } from "../../../../test-utils/typing";
import { useState } from "react";
import PhoneticBar from "./PhoneticBar";
import PhoneticInput from "./PhoneticInput";
import PhoneticScope from "./PhoneticScope";
import { HELP } from "./help";
import { resetPhoneticForTests } from "../../../../utils/phonetic/store";
import { loadEngine } from "../../../../utils/phonetic/engines";

beforeEach(() => {
  localStorage.clear();
  resetPhoneticForTests();
});

const Box = ({ language, onChange = () => {}, onChangeText = () => {} }) => {
  const [value, setValue] = useState("");
  return (
    <>
      <PhoneticBar language={language} />
      <PhoneticInput
        lang={language}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          onChange(event.target.value);
        }}
        onChangeText={onChangeText}
        renderComponent={(props) => <textarea aria-label="Translation" {...props} />}
      />
      <output>{value}</output>
    </>
  );
};

const box = () => screen.getByRole("textbox", { name: "Translation" });
const toggle = () => screen.getByRole("checkbox", { name: "Phonetic typing" });

// Not userEvent.type: it keeps its own copy of the value and would write the Roman keys back over the conversion,
// which no browser does.
const typeIn = async (text) => {
  await act(async () => {
    box().focus();
    await type(box(), text);
  });
};

const ctrlM = async () => {
  await act(async () => {
    box().focus();
    keydown(box(), { key: "m", code: "KeyM", ctrlKey: true });
    await settle();
  });
};

describe("a React field", () => {
  it("is on for a Bengali project, and what is shown is what the screen's state holds", async () => {
    const onChange = jest.fn();
    const onChangeText = jest.fn();
    render(<Box language="Sylheti" onChange={onChange} onChangeText={onChangeText} />);
    expect(toggle()).toBeChecked();
    await typeIn("ami bhalO");
    await waitFor(() => expect(box()).toHaveValue("আমি ভালো"));
    expect(screen.getByRole("status")).toHaveTextContent("আমি ভালো");
    expect(onChange).toHaveBeenLastCalledWith("আমি ভালো");
    expect(onChangeText).toHaveBeenLastCalledWith("আমি ভালো");
  });

  it("has no toolbar and never converts for a Roman-script language", async () => {
    render(<Box language="Kokborok" />);
    expect(screen.queryByRole("group", { name: "Phonetic typing" })).not.toBeInTheDocument();
    await typeIn("ami ");
    await ctrlM();
    await typeIn("ami");
    expect(box()).toHaveValue("ami ami");
  });

  it("starts off where the script is not certain, and can be turned on", async () => {
    render(<Box language="Reang" />);
    expect(toggle()).not.toBeChecked();
    await typeIn("ami ");
    expect(box()).toHaveValue("ami ");
    fireEvent.click(toggle());
    await typeIn("ami");
    await waitFor(() => expect(box()).toHaveValue("ami আমি"));
  });

  it("types Devanagari for a Hindi project, and another script can be chosen", async () => {
    render(<Box language="Hindi" />);
    await typeIn("raam ");
    await waitFor(() => expect(box()).toHaveValue("राम "));
    fireEvent.change(screen.getByRole("combobox", { name: "Script" }), { target: { value: "bengali" } });
    await typeIn("ram");
    await waitFor(() => expect(box()).toHaveValue("राम রাম"));
  });

  it("remembers the choice per language", async () => {
    const { unmount } = render(<Box language="Bengali" />);
    fireEvent.click(toggle());
    unmount();
    resetPhoneticForTests();
    render(<PhoneticBar language="Bengali" />);
    expect(toggle()).not.toBeChecked();
    expect(localStorage.getItem("shoonya.phonetic")).toContain("bengali");
  });

  it("switches with Ctrl+M, for literal English", async () => {
    render(<Box language="Bengali" />);
    await ctrlM();
    expect(toggle()).not.toBeChecked();
    await typeIn("email ");
    await ctrlM();
    await typeIn("ami");
    await waitFor(() => expect(box()).toHaveValue("email আমি"));
  });

  it("gives the Roman spelling back from the toolbar", async () => {
    render(<Box language="Bengali" />);
    await typeIn("ami");
    await waitFor(() => expect(box()).toHaveValue("আমি"));
    await userEvent.click(screen.getByRole("button", { name: "Undo spelling" }));
    expect(box()).toHaveValue("ami");
    expect(screen.getByRole("status")).toHaveTextContent("ami");
  });

  it("shows a spelling help panel for the script in use", async () => {
    render(<PhoneticBar language="Hindi" />);
    await userEvent.click(screen.getByRole("button", { name: "Spelling help" }));
    const panel = screen.getByRole("dialog", { name: "How to spell" });
    expect(panel).toHaveTextContent("नमस्ते");
    expect(panel).toHaveTextContent("Ctrl+Z");
  });

  it("leaves the drawn field its own blur and key handlers when it is given none", () => {
    const onBlur = jest.fn();
    const onKeyDown = jest.fn();
    render(
      <PhoneticInput
        lang="Bengali"
        value=""
        onChange={() => {}}
        renderComponent={(props) => (
          <textarea aria-label="Translation" onBlur={onBlur} onKeyDown={onKeyDown} {...props} />
        )}
      />,
    );
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.blur(box());
    expect(onKeyDown).toHaveBeenCalled();
    expect(onBlur).toHaveBeenCalled();
  });

  it("scopes without a toolbar work too (the Label Studio screens put the toolbar elsewhere)", async () => {
    render(
      <PhoneticScope language="Bengali">
        <textarea aria-label="Translation" />
      </PhoneticScope>,
    );
    await typeIn("ami");
    await waitFor(() => expect(box()).toHaveValue("আমি"));
  });
});

describe("the help panel's examples", () => {
  it.each(Object.keys(HELP))("are what the %s engine writes", async (script) => {
    const engine = await loadEngine(script);
    const written = [];
    for (const [roman] of HELP[script].examples) {
      written.push([roman, (await engine.candidates(roman))[0]]);
    }
    expect(written).toEqual(HELP[script].examples);
  });
});
