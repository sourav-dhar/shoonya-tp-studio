import React, { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { insertAt, insertDictation, setNativeValue } from "./insert";

// Spec 3.3 and 2.5. Label Studio's fields are React-controlled (React 17 inside the package, React 18 here;
// both listen for `input` at the root), so a plain `el.value = x` would be undone by React.
function Controlled({ initial = "", onState }) {
  const [value, setValue] = useState(initial);
  onState(value);
  return <textarea data-testid="field" value={value} onChange={(event) => setValue(event.target.value)} />;
}

function setup(initial) {
  const states = [];
  render(<Controlled initial={initial} onState={(value) => states.push(value)} />);
  const field = screen.getByTestId("field");
  return { field, last: () => states[states.length - 1] };
}

describe("insertAt", () => {
  it("a React-controlled textarea takes the new value", () => {
    const { field, last } = setup("");
    act(() => {
      insertAt(field, "নমস্কার", { start: 0, end: 0 });
    });
    expect(last()).toBe("নমস্কার");
    expect(field.value).toBe("নমস্কার");
  });

  it("replaces a selection, keeps text after the caret, puts the caret after the insert", () => {
    const { field, last } = setup("hello world, again");
    let result;
    act(() => {
      result = insertAt(field, "বিশ্ব", { start: 6, end: 11 });
    });
    expect(last()).toBe("hello বিশ্ব, again");
    expect(field.value).toBe("hello বিশ্ব, again");
    expect(field.selectionStart).toBe(6 + "বিশ্ব".length);
    expect(field.selectionEnd).toBe(6 + "বিশ্ব".length);
    expect(result).toEqual({
      before: "hello world, again",
      after: "hello বিশ্ব, again",
      caret: 6 + "বিশ্ব".length,
      start: 6,
      end: 11,
    });
  });

  it("inserts at the element's own caret and selection when no range is given", () => {
    const { field, last } = setup("ab|cd");
    field.setSelectionRange(2, 3);
    act(() => {
      insertAt(field, "X");
    });
    expect(last()).toBe("abXcd");
    act(() => {
      field.setSelectionRange(0, 5);
      insertAt(field, "all");
    });
    expect(last()).toBe("all");
  });

  it("clamps a range that is outside the text", () => {
    const { field, last } = setup("abc");
    act(() => {
      insertAt(field, "Z", { start: 99, end: 120 });
    });
    expect(last()).toBe("abcZ");
  });

  it("focuses the field, so a committed line is saved on its next blur", () => {
    const { field } = setup("abc");
    expect(field).not.toHaveFocus();
    act(() => {
      insertAt(field, "d", { start: 3, end: 3 });
    });
    expect(field).toHaveFocus();
  });

  it("can leave the focus alone", () => {
    const { field } = setup("abc");
    act(() => {
      insertAt(field, "d", { start: 3, end: 3, focus: false });
    });
    expect(field).not.toHaveFocus();
  });

  it("dispatches one bubbling input event that carries the text", () => {
    const { field } = setup("");
    const seen = [];
    document.addEventListener("input", (event) => seen.push(event));
    act(() => {
      insertAt(field, "অ", { start: 0, end: 0 });
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].bubbles).toBe(true);
    expect(seen[0].data).toBe("অ");
  });
});

describe("setNativeValue", () => {
  it("works on a text input as well as a textarea", () => {
    const onChange = jest.fn();
    render(<input data-testid="line" defaultValue="" onChange={onChange} />);
    const line = screen.getByTestId("line");
    act(() => {
      setNativeValue(line, "x");
    });
    expect(line.value).toBe("x");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("insertDictation", () => {
  const box = (value) => {
    const element = document.createElement("textarea");
    element.value = value;
    document.body.appendChild(element);
    return element;
  };
  afterEach(() => document.body.replaceChildren());

  it("appends at the end with a space when the person has no cursor in the box", () => {
    const element = box("আমি");
    element.setSelectionRange(0, 0);
    insertDictation(element, "বাড়ি যাই", { useSelection: false });
    expect(element.value).toBe("আমি বাড়ি যাই");
    expect(element.selectionStart).toBe(element.value.length);
  });

  it("adds no space to an empty box or after a space or a new line", () => {
    const empty = box("");
    insertDictation(empty, "এক", { useSelection: false });
    expect(empty.value).toBe("এক");
    const line = box("এক\n");
    insertDictation(line, "দুই", { useSelection: false });
    expect(line.value).toBe("এক\nদুই");
  });

  it("goes where the cursor is, with a space on each side that needs one", () => {
    const element = box("one three");
    element.setSelectionRange(3, 3);
    insertDictation(element, "two", { useSelection: true });
    expect(element.value).toBe("one two three");
  });

  it("replaces the selected words, and adds no space before punctuation", () => {
    const element = box("আমি যাই।");
    element.setSelectionRange(4, 7);
    insertDictation(element, "আসি", { useSelection: true });
    expect(element.value).toBe("আমি আসি।");
  });
});
