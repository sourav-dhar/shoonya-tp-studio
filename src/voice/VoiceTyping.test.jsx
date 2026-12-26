import React, { useRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import VoiceTyping from "./VoiceTyping";
import { FakeSpeechRecognition } from "./testing/fakes";

const ONE_BOX = '<View><TextArea name="output_text" toName="t" transcription="true"/></View>';
const TWO_BOXES = '<View><TextArea name="q_a" toName="t"/><TextArea name="q_b" toName="t"/></View>';

// The box is React-controlled, as Label Studio's is: what `saved` shows is what the app holds, not only what the
// element displays.
function Screen({ config = ONE_BOX, initial = "", names = ["output_text"], ...props }) {
  const rootRef = useRef(null);
  const [values, setValues] = useState(() => Object.fromEntries(names.map((name) => [name, initial])));
  return (
    <>
      <VoiceTyping rootRef={rootRef} labelConfig={config} projectType="TranslationEditing" language="Bengali" {...props} />
      <div ref={rootRef}>
        {names.map((name) => (
          <div key={name} data-testid={`question-${name}`}>
            <textarea
              name={name}
              aria-label={name}
              value={values[name]}
              onChange={(event) => setValues((v) => ({ ...v, [name]: event.target.value }))}
            />
          </div>
        ))}
      </div>
      {names.map((name) => (
        <span key={name} data-testid={`saved-${name}`}>
          {values[name]}
        </span>
      ))}
    </>
  );
}

const saved = (name = "output_text") => screen.getByTestId(`saved-${name}`).textContent;
const mic = () => screen.getByRole("button", { name: /voice typing in|stop listening|voice typing \(not/i });
const recognizer = () => FakeSpeechRecognition.last;
const setOnline = (value) => Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });

const press = () => fireEvent.click(mic());
const hear = (items, index = 0) => act(() => recognizer().emitResults(items, index));
const fail = (code) => act(() => recognizer().emitError(code));
const end = () => act(() => recognizer().emitEnd());
// Press the mic, say the words, press it again, and let the recognizer close.
function dictate(text) {
  press();
  hear([[text, true]]);
  press();
  end();
}

beforeEach(() => {
  FakeSpeechRecognition.reset();
  window.webkitSpeechRecognition = FakeSpeechRecognition;
  setOnline(true);
});
afterEach(() => {
  delete window.webkitSpeechRecognition;
  jest.useRealTimers();
});

describe("where voice typing is offered", () => {
  it("a Bengali translation: a microphone button and the line about Google", () => {
    render(<Screen />);
    expect(screen.getByRole("button", { name: "Voice typing in Bengali" })).toBeTruthy();
    expect(screen.getByText("Chrome sends your voice to Google to turn it into text.")).toBeTruthy();
  });

  it.each([
    ["MonolingualTranslation", true],
    ["ContextualTranslationEditing", true],
    ["ConversationTranslation", true],
    ["CustomAnnotation", true],
    ["OCRTranscriptionEditing", false],
    ["AudioTranscription", false],
    ["SummarizationEditing", false],
  ])("%s: %s", (projectType, shown) => {
    render(<Screen projectType={projectType} />);
    expect(Boolean(screen.queryByRole("region", { name: "Voice typing" }))).toBe(shown);
  });

  it("nothing for a form without a text box, or for a read-only screen", () => {
    const { rerender } = render(<Screen config='<View><Choices name="c" toName="t"/></View>' />);
    expect(screen.queryByRole("region", { name: "Voice typing" })).toBeNull();
    rerender(<Screen disabled />);
    expect(screen.queryByRole("region", { name: "Voice typing" })).toBeNull();
  });

  it.each(["Khas Bangla", "Kokborok", "Sylheti"])("%s: the button says it is not available yet", (language) => {
    render(<Screen language={language} />);
    expect(screen.getByText(`Voice typing is not available yet for ${language}.`)).toBeTruthy();
    expect(mic().getAttribute("aria-disabled")).toBe("true");
    press();
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
    expect(screen.queryByText(/sends your voice to Google/)).toBeNull();
  });

  it("a project without a target language says what is missing", () => {
    render(<Screen language={undefined} />);
    expect(screen.getByText(/this project has no target language/i)).toBeTruthy();
    press();
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
  });

  it("a browser without speech recognition is told to use Chrome", () => {
    delete window.webkitSpeechRecognition;
    render(<Screen />);
    expect(screen.getByText("Voice typing does not work in this browser. Use Google Chrome.")).toBeTruthy();
    expect(mic().getAttribute("aria-disabled")).toBe("true");
  });

  it.each([
    ["Hindi", "hi-IN"],
    ["en", "en-IN"],
    ["Bengali", "bn-IN"],
  ])("%s listens in %s", (language, lang) => {
    render(<Screen language={language} />);
    press();
    expect(recognizer().lang).toBe(lang);
    expect(recognizer().continuous).toBe(true);
    expect(recognizer().interimResults).toBe(true);
  });
});

describe("a dictation", () => {
  it("shows that it listens, with the words as they come, and leaves the box alone", () => {
    render(<Screen initial="আগে" />);
    press();
    expect(screen.getByRole("button", { name: "Stop listening" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("status").textContent).toMatch(/listening/i);
    hear([["আমি", false]]);
    expect(screen.getByTestId("voice-interim").textContent).toBe("আমি");
    expect(screen.getByTestId("voice-interim").getAttribute("aria-hidden")).toBe("true");
    expect(saved()).toBe("আগে");
  });

  it("stop gives a draft that is not yet in the answer", () => {
    render(<Screen initial="আগে" />);
    dictate("আমি বাড়ি যাই");
    expect(screen.getByRole("group", { name: "Dictated text, not in your answer yet" })).toBeTruthy();
    expect(screen.getByTestId("voice-draft").textContent).toBe("আমি বাড়ি যাই");
    expect(screen.getByTestId("voice-draft").getAttribute("lang")).toBe("bn-IN");
    expect(saved()).toBe("আগে");
    expect(mic().getAttribute("aria-pressed")).toBe("false");
  });

  it("words still being worked out when it ends are kept in the draft", () => {
    render(<Screen />);
    press();
    hear([["এক", true], ["দুই", false]]);
    press();
    end();
    expect(screen.getByTestId("voice-draft").textContent).toBe("এক দুই");
  });

  it("Insert writes into the box, so the app holds it", () => {
    render(<Screen initial="আগে" />);
    dictate("পরে");
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved()).toBe("আগে পরে");
    expect(screen.queryByTestId("voice-draft")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/inserted/i);
  });

  it("typing in the box of the draft does not count the draft's own editor as the box", () => {
    render(<Screen initial="আগে" />);
    dictate("ভুল");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByRole("textbox", { name: "Dictated text" });
    fireEvent.pointerDown(editor);
    fireEvent.click(editor);
    fireEvent.change(editor, { target: { value: "পরে" } });
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved()).toBe("আগে পরে");
  });

  it("Insert goes where the cursor was, replacing the selected words", () => {
    render(<Screen initial="one two three" />);
    const box = screen.getByLabelText("output_text");
    act(() => box.focus());
    fireEvent.pointerDown(box);
    box.setSelectionRange(4, 7);
    dictate("2");
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved()).toBe("one 2 three");
  });

  // Label Studio puts the focus in a saved line by itself, with the cursor at the very start.
  it("a focus the person did not place does not move the text to the start of the box", () => {
    render(<Screen initial="আগে" />);
    const box = screen.getByLabelText("output_text");
    act(() => box.focus());
    box.setSelectionRange(0, 0);
    dictate("পরে");
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved()).toBe("আগে পরে");
  });

  it("Edit changes the draft before it is inserted", () => {
    render(<Screen />);
    dictate("ভুল");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Dictated text" }), { target: { value: "ঠিক" } });
    expect(saved()).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved()).toBe("ঠিক");
  });

  it("Discard drops the draft and leaves the box as it was", () => {
    render(<Screen initial="আগে" />);
    dictate("পরে");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("voice-draft")).toBeNull();
    expect(saved()).toBe("আগে");
  });

  it("speaking again before inserting adds to the draft", () => {
    render(<Screen />);
    dictate("এক");
    dictate("দুই");
    expect(screen.getByTestId("voice-draft").textContent).toBe("এক দুই");
  });

  it("markup in recognized text stays text", () => {
    render(<Screen />);
    dictate('<img src=x onerror="window.__pwned=1">');
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByTestId("voice-draft").textContent).toContain("<img");
  });

  it("a correction made in the draft is kept when more is dictated", () => {
    render(<Screen />);
    dictate("ভুল");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Dictated text" }), { target: { value: "ঠিক" } });
    dictate("দুই");
    expect(screen.getByTestId("voice-draft").textContent).toBe("ঠিক দুই");
  });

  it("stops listening when the box leaves the screen", async () => {
    render(<Screen />);
    press();
    await act(async () => {
      screen.getByTestId("question-output_text").style.display = "none";
    });
    expect(recognizer().stopCalls).toBe(1);
  });

  it("Escape stops listening and keeps the words", () => {
    render(<Screen />);
    press();
    hear([["এক", true]]);
    fireEvent.keyDown(mic(), { key: "Escape" });
    expect(recognizer().stopCalls).toBe(1);
    end();
    expect(screen.getByTestId("voice-draft").textContent).toBe("এক");
  });

  it("leaving the tab stops listening", () => {
    render(<Screen />);
    press();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(recognizer().stopCalls).toBe(1);
    delete document.visibilityState;
  });

  it("stops by itself after five minutes", () => {
    jest.useFakeTimers();
    render(<Screen />);
    press();
    hear([["এক", true]]);
    act(() => {
      jest.advanceTimersByTime(5 * 60 * 1000);
    });
    expect(recognizer().stopCalls).toBe(1);
    end();
    expect(screen.getByRole("status").textContent).toMatch(/5-minute limit/);
  });

  it("leaving the screen aborts the recognizer", () => {
    const { unmount } = render(<Screen />);
    press();
    unmount();
    expect(recognizer().abortCalls).toBe(1);
  });

  it("keys pressed in the voice bar do not reach Label Studio's shortcuts on the document", () => {
    render(<Screen />);
    const heard = jest.fn();
    document.addEventListener("keydown", heard);
    fireEvent.keyDown(mic(), { key: "Enter" });
    fireEvent.keyDown(mic(), { key: "Enter", altKey: true });
    document.removeEventListener("keydown", heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it("the microphone sits under the text box it writes into", () => {
    render(<Screen />);
    expect(screen.getByTestId("question-output_text").contains(screen.getByRole("region", { name: "Voice typing" }))).toBe(true);
  });

  it("with several boxes it sits under the first, and moves to the one the person clicks", () => {
    render(<Screen config={TWO_BOXES} names={["q_a", "q_b"]} projectType="CustomAnnotation" />);
    const bar = () => screen.getByRole("region", { name: "Voice typing" });
    expect(screen.getByTestId("question-q_a").contains(bar())).toBe(true);
    dictate("এক");
    fireEvent.click(screen.getByLabelText("q_b"));
    expect(screen.getByTestId("question-q_b").contains(bar())).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(saved("q_b")).toBe("এক");
    expect(saved("q_a")).toBe("");
  });
});

describe("errors", () => {
  it.each([
    ["not-allowed", /Microphone blocked/],
    ["audio-capture", /No microphone found/],
    ["network", /could not reach its speech service/],
    ["language-not-supported", /cannot turn Bengali speech into text/],
  ])("%s", (code, message) => {
    render(<Screen initial="আগে" />);
    press();
    fail(code);
    end();
    expect(screen.getByRole("status").textContent).toMatch(message);
    expect(mic().getAttribute("aria-pressed")).toBe("false");
    expect(saved()).toBe("আগে");
  });

  it("no speech twice stops and says so", () => {
    render(<Screen />);
    press();
    fail("no-speech");
    expect(recognizer().stopCalls).toBe(0);
    fail("no-speech");
    expect(recognizer().stopCalls).toBe(1);
    end();
    expect(screen.getByRole("status").textContent).toMatch(/No speech heard/);
  });

  it("two silences with speech between them do not stop it", () => {
    render(<Screen />);
    press();
    fail("no-speech");
    hear([["এক", true]]);
    fail("no-speech");
    hear([["এক", true], ["দুই", false]], 1);
    fail("no-speech");
    expect(recognizer().stopCalls).toBe(0);
  });

  it("stopping with nothing heard says so", () => {
    render(<Screen />);
    press();
    press();
    end();
    expect(screen.getByRole("status").textContent).toMatch(/No speech heard/);
    expect(screen.queryByTestId("voice-draft")).toBeNull();
  });

  it("offline: nothing is started", () => {
    setOnline(false);
    render(<Screen />);
    press();
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toMatch(/You are offline/);
  });
});
