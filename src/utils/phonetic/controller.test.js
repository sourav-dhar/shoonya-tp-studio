import { attachPhonetic } from "./controller";
import bengali from "./bengali";
import hindi from "./hindi";
import { SCRIPTS } from "./scripts";
import { backspace, compose, edit, keydown, settle, type, undo } from "../../test-utils/typing";

const RULES = { bengali, devanagari: hindi };

let root;
let field;
let controller;
let script;
let rules;
let onToggle;
let onError;
let values;

beforeEach(() => {
  root = document.createElement("div");
  root.setAttribute("data-phonetic-scope", "");
  field = document.createElement("textarea");
  root.appendChild(field);
  document.body.appendChild(root);
  script = "bengali";
  rules = RULES;
  onToggle = jest.fn();
  onError = jest.fn();
  values = [];
  // What a React field would be told: the value at each input event, above the scope.
  root.addEventListener("input", (event) => values.push(event.target.value));
  controller = attachPhonetic(root, {
    getScript: () => script,
    load: async (name) => rules[name],
    isWordChar: (name, ch) => SCRIPTS[name].isWordChar(ch),
    onToggle,
    onError,
  });
  field.focus();
});

afterEach(() => {
  controller.detach();
  document.body.innerHTML = "";
});

const caretAt = (position) => field.setSelectionRange(position, position);

describe("typing", () => {
  it("converts while typing, so the field always shows what will be saved", async () => {
    await type(field, "a");
    expect(field.value).toBe("আ");
    await type(field, "mi");
    expect(field.value).toBe("আমি");
    expect(field.selectionStart).toBe(3);
    expect(values[values.length - 1]).toBe("আমি");
  });

  it("starts a new word at a space and keeps punctuation", async () => {
    await type(field, "ami bhalO achi, tumi?");
    expect(field.value).toBe("আমি ভালো আছি, তুমি?");
  });

  it("turns a full stop into a dari, but not between digits", async () => {
    await type(field, "dam 3.5.");
    expect(field.value).toBe("দাম ৩.৫।");
  });

  it("types Devanagari when that script is chosen", async () => {
    script = "devanagari";
    await type(field, "mera naam raam hai.");
    expect(field.value).toBe("मेरा नाम राम है।");
  });

  it("does nothing when off", async () => {
    script = null;
    await type(field, "ami ");
    expect(field.value).toBe("ami ");
  });

  it("converts only what was typed at the caret, in the middle of a text", async () => {
    field.value = "আমি  যাই";
    caretAt(4);
    await type(field, "bari");
    expect(field.value).toBe("আমি বারি যাই");
    expect(field.selectionStart).toBe(8);
  });

  it("gives a vowel typed after a consonant its sign", async () => {
    field.value = "ক ";
    caretAt(1);
    await type(field, "i");
    expect(field.value).toBe("কি ");
  });

  it("never writes past the field's maxlength: a spelling longer than the keys is not applied", async () => {
    field.setAttribute("maxlength", "2");
    await type(field, "x");
    expect(field.value).toBe("x");
  });

  it("replaces a selection", async () => {
    field.value = "আমি যাই";
    field.setSelectionRange(0, 3);
    await type(field, "tumi");
    expect(field.value).toBe("তুমি যাই");
  });

  it.each([
    ["\\frac", "after a backslash (LaTeX)"],
    ["<noise>", "a tag"],
    ["</noise>", "a closing tag"],
    ["@name", "after an at sign"],
  ])("leaves %s as typed: %s", async (text) => {
    await type(field, text);
    expect(field.value).toBe(text);
  });

  it.each([
    ["<baby_crying>"],
    ["<uh-huh>"],
    ["<Persistent-noise-start>"],
    ["<long pause>"],
    ["[cough]"],
    ["[long pause]"],
    ["$x^2$"],
    ["\\fraction{a}{b}"],
    ["\\sqrt{x + y}"],
    [String.fromCharCode(36, 123) + "a}^{n}$"],
  ])("leaves %s as typed", async (text) => {
    await type(field, text);
    expect(field.value).toBe(text);
  });

  it.each([
    ["<noise> ami", "<noise> আমি"],
    ["a < b", "আ < ব"],
    ["[ ami ]", "[ আমি ]"],
    ["$5 ami", "$5 আমি"],
    ["$x$ ami", "$x$ আমি"],
    ["\\footnote{ami}", "\\footnote{আমি}"],
    ["ami $$$", "আমি $$$"],
  ])("converts the prose around notation: %s", async (keys, written) => {
    await type(field, keys);
    expect(field.value).toBe(written);
  });

  // Maths over spaces and lines, tag closings, addresses: none of it is prose.
  it.each([
    "$$ x + y $$",
    "$$\nx + y\n$$",
    "$ x + y $",
    "$2^n + x$",
    "\\( x + y \\)",
    "\\[ x + y \\]",
    "\\[\na = b\n\\]",
    "\\begin{align}\nx &= y\n\\end{align}",
    "[/noise]",
    "[long pause] [/long pause]",
    "http://example.com/some/path?q=ami",
    "https://bn.wikipedia.org/wiki",
    "www.shikkha.gov.bd",
    "google.com/ami",
    "amar.nam@example.com",
    "ami.tumi@kotha.org",
  ])("never converts %j", async (text) => {
    await type(field, text);
    expect(field.value).toBe(text);
  });

  it.each([
    ["$$ x $$ ami", "$$ x $$ আমি"],
    ["$ x $ ami", "$ x $ আমি"],
    ["\\( x \\) ami", "\\( x \\) আমি"],
    ["\\[ x \\] ami", "\\[ x \\] আমি"],
    ["\\begin{x} y \\end{x} ami", "\\begin{x} y \\end{x} আমি"],
    ["[/noise] ami", "[/noise] আমি"],
    ["http://x.com ami.", "http://x.com আমি।"],
    ["$5 ar $10 ami", "$5 আর $10 আমি"],
    ["5$ ami", "৫$ আমি"],
    ["ami.com ami", "ami.com আমি"],
  ])("converts the prose after %j", async (keys, written) => {
    await type(field, keys);
    expect(field.value).toBe(written);
  });

  it("converts inside maths that was never opened on an earlier line", async () => {
    await type(field, "daam $ \nami");
    expect(field.value).toBe("দাম $ \nআমি");
  });

  it("leaves the tag name typed after $$$, which the transcription screen looks up", async () => {
    await type(field, "hello$$$noise");
    expect(field.value.endsWith("$$$noise")).toBe(true);
  });

  it("keeps the bar of a choice between hypotheses", async () => {
    script = "devanagari";
    await type(field, "{mera | tera} a|b");
    expect(field.value).toBe("{मेरा | तेरा} अ|ब");
  });

  it("leaves an English word alone when it is edited", async () => {
    field.value = "Google ";
    caretAt(6);
    await type(field, "s");
    expect(field.value).toBe("Googles ");
    caretAt(0);
    await type(field, "x");
    expect(field.value).toBe("xGoogles ");
  });
});

describe("what is not typing is never converted", () => {
  it.each(["insertFromPaste", "insertFromDrop", "insertReplacementText"])("%s", async (inputType) => {
    edit(field, "hello ami", inputType);
    await settle();
    expect(field.value).toBe("hello ami");
  });

  it("a single pasted letter", async () => {
    edit(field, "a", "insertFromPaste");
    await settle();
    expect(field.value).toBe("a");
  });

  it("several characters inserted at once (voice typing, a script)", async () => {
    edit(field, "hello");
    await settle();
    expect(field.value).toBe("hello");
  });

  it("Bengali text from a Bengali keyboard", async () => {
    edit(field, "আ");
    edit(field, "ম");
    await settle();
    expect(field.value).toBe("আম");
  });

  it("an input of type number or a read-only field", async () => {
    field.readOnly = true;
    await type(field, "ami");
    expect(field.value).toBe("ami");
  });

  it("a field inside data-phonetic=off", async () => {
    field.setAttribute("data-phonetic", "off");
    await type(field, "ami");
    expect(field.value).toBe("ami");
  });
});

describe("phone keyboards (composition)", () => {
  it("leaves the field alone while composing and converts once on commit", async () => {
    const seen = [];
    field.addEventListener("input", () => seen.push(field.value));
    await compose(field, "ami");
    expect(seen.slice(0, 3)).toEqual(["a", "am", "ami"]);
    expect(field.value).toBe("আমি");
    expect(values[values.length - 1]).toBe("আমি");
    await type(field, " ");
    await compose(field, "achi");
    expect(field.value).toBe("আমি আছি");
  });

  it("does not convert again what the keyboard takes back into a composition", async () => {
    await compose(field, "ami");
    await compose(field, "", { over: 3 });
    expect(field.value).toBe("আমি");
  });

  it("does not convert an English word the keyboard takes back and extends", async () => {
    field.value = "Google";
    caretAt(6);
    await compose(field, "s", { over: 6 });
    expect(field.value).toBe("Googles");
  });

  it("converts every word of a swiped phrase", async () => {
    await compose(field, "ami jai");
    expect(field.value).toBe("আমি জাই");
  });

  it("leaves a composed Bengali word as it is", async () => {
    await compose(field, "আমি");
    expect(field.value).toBe("আমি");
  });
});

describe("undo", () => {
  it("gives the Roman spelling back, word by word, newest first", async () => {
    await type(field, "ami jai ");
    expect(await undo(field)).toBe(true);
    expect(field.value).toBe("আমি jai ");
    expect(field.selectionStart).toBe(field.value.length);
    expect(await undo(field)).toBe(true);
    expect(field.value).toBe("ami jai ");
    expect(await undo(field)).toBe(false);
  });

  it("keeps an undone word Roman while it is continued", async () => {
    await type(field, "Goo");
    await undo(field);
    await type(field, "gle ");
    expect(field.value).toBe("Google ");
  });

  it("finds the word after text was typed before it", async () => {
    await type(field, "jai");
    caretAt(0);
    await type(field, "ami ");
    await undo(field);
    await undo(field);
    expect(field.value).toBe("ami jai");
  });

  it("is also offered to a button", async () => {
    await type(field, "ami");
    expect(controller.undo()).toBe(true);
    expect(field.value).toBe("ami");
  });
});

// Rewrites go through the browser's editing command where there is one, so that its own undo and redo keep working.
describe("with the browser's editing command", () => {
  let commands;

  beforeEach(() => {
    commands = [];
    document.execCommand = jest.fn((command, ui, text) => {
      const el = document.activeElement;
      const inputType = command === "delete" ? "deleteContentBackward" : "insertText";
      const init = { bubbles: true, inputType, data: command === "delete" ? null : text };
      commands.push([command, el.value.slice(el.selectionStart, el.selectionEnd), text ?? ""]);
      el.dispatchEvent(new InputEvent("beforeinput", init));
      const next = el.value.slice(0, el.selectionStart) + (text ?? "") + el.value.slice(el.selectionEnd);
      const caret = el.selectionStart + (text ?? "").length;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, next);
      el.setSelectionRange(caret, caret);
      el.dispatchEvent(new InputEvent("input", init));
      return true;
    });
  });

  afterEach(() => {
    delete document.execCommand;
  });

  it("replaces the typed word with it, and its own events change nothing else", async () => {
    await type(field, "kha ami");
    expect(field.value).toBe("খা আমি");
    expect(commands[commands.length - 1][0]).toBe("insertText");
    expect(await undo(field)).toBe(true);
    expect(field.value).toBe("খা ami");
    expect(await undo(field)).toBe(true);
    expect(field.value).toBe("kha ami");
  });

  it("removes with the delete command when a word is taken back entirely", async () => {
    await type(field, "k");
    await backspace(field);
    expect(field.value).toBe("");
    expect(commands[commands.length - 1][0]).toBe("delete");
  });

  it("falls back to setting the value when the command does nothing", async () => {
    document.execCommand = jest.fn(() => false);
    await type(field, "ami");
    expect(field.value).toBe("আমি");
  });
});

it("leaves Ctrl+Z to the browser for a word typed over a selection; the button still gives Roman letters", async () => {
  field.value = "পুরনো লেখা";
  field.setSelectionRange(0, field.value.length);
  await type(field, "ami");
  expect(field.value).toBe("আমি");
  expect(await undo(field)).toBe(false);
  expect(field.value).toBe("আমি");
  expect(controller.undo()).toBe(true);
  expect(field.value).toBe("ami");
});

describe("undo only reaches back over typing", () => {
  // The same element showing another record: a table cell, a transcript segment after a page change.
  it("forgets the words when something else changes the value", async () => {
    await type(field, "ami ");
    field.value = "আমি যাব";
    expect(await undo(field)).toBe(false);
    expect(controller.undo()).toBe(false);
    expect(field.value).toBe("আমি যাব");
  });

  it("does not take back keys of a word that something else wrote over", async () => {
    await type(field, "kha");
    field.value = "খা";
    caretAt(2);
    field.value = "গখা";
    caretAt(3);
    await backspace(field);
    expect(field.value).toBe("গখ");
  });

  it("forgets the words when the field is left", async () => {
    await type(field, "ami ");
    field.blur();
    field.focus();
    expect(await undo(field)).toBe(false);
  });

  it.each(["deleteContentBackward", "deleteByCut", "insertFromPaste", "insertFromDrop", "historyUndo"])(
    "leaves Ctrl+Z to the browser and the screen after %s",
    async (inputType) => {
      await type(field, "ami ");
      edit(field, inputType.startsWith("insert") ? "pasted" : "", inputType);
      await settle();
      const value = field.value;
      expect(await undo(field)).toBe(false);
      expect(field.value).toBe(value);
    },
  );

  it("leaves Ctrl+Z alone after a selection was typed over", async () => {
    field.value = "OLD ";
    caretAt(4);
    await type(field, "ami ");
    field.setSelectionRange(0, 4);
    await type(field, " ");
    expect(await undo(field)).toBe(false);
  });
});

describe("backspace", () => {
  it("takes back one Roman key inside the word being typed", async () => {
    await type(field, "kha");
    await backspace(field);
    expect(field.value).toBe("খ");
    await backspace(field);
    expect(field.value).toBe("ক");
    await backspace(field);
    expect(field.value).toBe("");
  });

  it("skips keys that show nothing (inherent vowel)", async () => {
    await type(field, "ko");
    expect(field.value).toBe("ক");
    await backspace(field);
    expect(field.value).toBe("");
  });

  it("is the browser's own after the word is finished", async () => {
    await type(field, "ami ");
    await backspace(field);
    await backspace(field);
    expect(field.value).toBe("আম");
  });
});

describe("switching", () => {
  it("applies the change to the field at once when switched with Ctrl+M", () => {
    field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    onToggle.mockImplementation(() => {
      script = null;
    });
    keydown(field, { key: "m", code: "KeyM", ctrlKey: true });
    expect(field.hasAttribute("spellcheck")).toBe(false);
  });

  it("Ctrl+M asks to switch", () => {
    const event = keydown(field, { key: "m", code: "KeyM", ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(onToggle).toHaveBeenCalled();
  });

  it("turns capitals, correction and spell checking off while on, and gives the field back when off", () => {
    field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(field.getAttribute("autocapitalize")).toBe("none");
    expect(field.getAttribute("autocorrect")).toBe("off");
    expect(field.getAttribute("spellcheck")).toBe("false");
    script = null;
    field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(field.hasAttribute("autocapitalize")).toBe(false);
    expect(field.hasAttribute("spellcheck")).toBe(false);
  });
});

describe("a slower engine (a model behind the same interface)", () => {
  let asked;

  beforeEach(() => {
    asked = [];
    rules = {
      bengali: {
        candidates: (word, context) =>
          new Promise((resolve) => asked.push({ word, context, resolve: (out) => resolve(out) })),
      },
    };
  });

  const answer = async (word, ...out) => {
    asked.find((request) => request.word === word).resolve(out);
    await settle();
  };

  it("is asked for the word and its context, and its best candidate is used", async () => {
    await type(field, "a");
    expect(asked[0].context).toEqual({ previous: "", k: 1 });
    await answer("a", "প্রথম", "দ্বিতীয়");
    expect(field.value).toBe("প্রথম");
  });

  it("an answer for an older spelling is dropped", async () => {
    await type(field, "am");
    await answer("a", "পুরনো");
    expect(field.value).toBe("am");
    await answer("am", "নতুন");
    expect(field.value).toBe("নতুন");
  });

  it("an answer that arrives after the next word was started goes to its own word", async () => {
    await type(field, "a b");
    await answer("a", "এক");
    await answer("b", "দুই");
    expect(field.value).toBe("এক দুই");
    expect(field.selectionStart).toBe(field.value.length);
  });

  it("an answer for a word that was edited meanwhile is dropped", async () => {
    await type(field, "ab");
    await backspace(field);
    await answer("ab", "ভুল");
    expect(field.value).toBe("a");
  });

  it("an answer after the field lost the focus is dropped: a committed line saves on blur", async () => {
    await type(field, "a");
    field.blur();
    await answer("a", "দেরি");
    expect(field.value).toBe("a");
  });

  it("reports an engine that fails and leaves the typed text", async () => {
    rules = { bengali: { candidates: () => Promise.reject(new Error("no chunk")) } };
    await type(field, "a");
    expect(field.value).toBe("a");
    expect(onError).toHaveBeenCalled();
  });
});
