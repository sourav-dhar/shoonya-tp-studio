// Phonetic typing on the text fields under one element, whoever draws them (React, or Label Studio's own React).
//
// It watches the typing and rewrites the word being typed in the field itself, so the field always shows what will be
// saved; there is no hidden buffer and no suggestion list. Only keys typed one at a time, and words a phone keyboard
// commits, are converted: never a paste, never text that was already there. Rewrites are made with the browser's editing
// command, so its undo and redo keep working.
//
// Engines answer asynchronously (see ./scripts.js). An answer is used only if its word is still unchanged in the field
// that still has the focus: a Label Studio committed line saves on blur, so a later change would be shown and not saved.
import { setNativeValue, typeOver } from "./nativeValue";

const FIELDS = {
  all: 'textarea, input:not([type]), input[type="text"]',
  // Label Studio draws search boxes of its own (the OCR label filter), whose words are English. Its answer boxes are
  // textareas, one-line boxes named by their tag, and the lines already added.
  labelStudio:
    'textarea, input[name]:not([type]), input[name][type="text"], [data-testid="textarea-region"] input',
};
// What the keyboard does while writing. Anything else (a deletion, a paste, a drop, the browser's own undo, text put
// in by another script) ends what Ctrl+Z may reach back to: it belongs to the browser and the screen again.
const TYPING = ["insertText", "insertLineBreak", "insertParagraph"];
const COMPOSING = ["insertCompositionText", "insertFromComposition"];
const OWN = "phoneticOwn";
const REMEMBERED_WORDS = 100;
// A phone would capitalise the first letter ("tumi" -> "Tumi", another word) or "correct" the Roman spelling.
const TYPING_ATTRIBUTES = [["autocapitalize", "none"], ["autocorrect", "off"], ["spellcheck", "false"]];

// Inside a tag or a bracketed note (<long pause>, [/cough]) or the braces of a maths command.
const NOTATION = [
  /<\/?[A-Za-z][^<>\n]*$/,
  /\[\/?[A-Za-z][^\]\n]*$/,
  /\\(?:frac|fraction|sqrt|begin|end)(?:\{[^{}\n]*\})*\{[^{}\n]*$/,
];
// A web or e-mail address: a scheme, "www.", a common ending, or "@".
const ADDRESS = /:\/\/|@|^www\.|[A-Za-z0-9-]\.(?:com|org|net|in|bd|gov|edu|io|co|info|html?|php|pdf)(?![A-Za-z])/i;
// "$5" or "$1,200.50" followed by the end, punctuation or a word: money, not the start of maths.
const PRICE = /^\d[\d,]*(\.\d+)?($|[.,;:!?)\u0964]|\s(?!\s*[=+\-*/^_<>\\]))/;

const count = (text, pattern) => (text.match(pattern) || []).length;

// $$...$$, \(...\), \[...\] and \begin{...}...\end{...} may run over several lines.
const inDisplayMaths = (before) =>
  // Exactly two: "$$$" opens the transcription screen's tag list.
  (before.match(/\$+/g) || []).filter((run) => run.length === 2).length % 2 === 1 ||
  before.lastIndexOf("\\(") > before.lastIndexOf("\\)") ||
  before.lastIndexOf("\\[") > before.lastIndexOf("\\]") ||
  count(before, /\\begin\{/g) > count(before, /\\end\{/g);

// $...$ stays on its line. A "$" after a number ("5$") or before a price opens nothing.
const inLineMaths = (line) => {
  let open = false;
  for (const { 0: run, index } of line.matchAll(/\$+/g)) {
    const before = line[index - 1] || "";
    if (run.length !== 1 || before === "\\") continue;
    open = !open && !/[0-9\u09E6-\u09EF]/.test(before) && !PRICE.test(line.slice(index + 1));
  }
  return open;
};

// Words that are not prose: maths and LaTeX, tags, addresses, and whatever continues an English word or number.
const isLiteral = (value, start, end) => {
  const previous = value[start - 1] || "";
  const before = value.slice(0, start);
  const line = before.split("\n").pop();
  return (
    /[A-Za-z0-9\\<@#$[]/.test(previous) ||
    (previous === "/" && /[<[]/.test(value[start - 2] || "")) ||
    /[A-Za-z]/.test(value[end] || "") ||
    ADDRESS.test(line.split(/\s/).pop()) ||
    NOTATION.some((pattern) => pattern.test(line)) ||
    inDisplayMaths(before) ||
    inLineMaths(line)
  );
};

// The run of non-blank text that ends at `end`, spelled as it was typed.
const typedToken = (state, value, end) => {
  let from = end;
  while (from > 0 && !/\s/.test(value[from - 1])) from -= 1;
  const words = state.words
    .filter((word) => word.start >= from && word.start + word.shown.length <= end)
    .sort((a, b) => b.start - a.start);
  const token = words.reduce((text, word) => {
    const at = word.start - from;
    return text.slice(0, at) + word.roman + text.slice(at + word.shown.length);
  }, value.slice(from, end));
  return { from, token, words };
};

const forget = (state) => {
  state.words = [];
  state.open = null;
};

// Words are remembered for the text they were typed into. If the value is not what was last seen here, something else
// wrote it (the same box showing another cell, segment or task): none of them is where it was.
const sync = (el, state) => {
  if (el.value === state.before) return;
  forget(state);
  state.before = el.value;
};

// Moves the remembered words past an edit that turned `before` into `after`; words the edit touched are forgotten.
const shift = (state, before, after, keep) => {
  if (before === after) return;
  const max = Math.min(before.length, after.length);
  let head = 0;
  while (head < max && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const oldEnd = before.length - tail;
  const delta = after.length - before.length;
  state.words = state.words.filter((word) => {
    if (word === keep || word.start + word.shown.length <= head) return true;
    if (word.start < oldEnd) return false;
    word.start += delta;
    return true;
  });
};

/**
 * @param {Element} root            listens here (capture phase, so before a React inside it sees the event)
 * @param {object} options
 * @param {() => string|null} options.getScript  the script to write now, null while off
 * @param {(script) => Promise<{candidates}>} options.load
 * @param {(script, ch) => boolean} options.isWordChar
 * @param {() => void} options.onToggle          Ctrl+M
 * @param {(error) => void} options.onError      an engine could not be loaded or failed
 * @param {(undo) => void} [options.onUse]       a field here is being used; `undo()` is for a button outside
 * @param {"all"|"labelStudio"} [options.fields] which of the fields inside convert
 * @returns {{ undo: () => boolean, detach: () => void }}
 */
export function attachPhonetic(root, { getScript, load, isWordChar, onToggle, onError, onUse, fields = "all" }) {
  const states = new WeakMap();
  let lastField = null;
  // True while a rewrite of ours runs: the events it causes are not typing.
  let rewriting = false;

  const stateOf = (el) => {
    let state = states.get(el);
    if (!state) {
      state = { before: el.value, words: [], open: null, composing: null };
      states.set(el, state);
    }
    return state;
  };

  const fieldOf = (event) => {
    const el = event.target;
    if (!el?.matches?.(FIELDS[fields]) || el.readOnly || el.disabled || el.closest('[data-phonetic="off"]')) return null;
    // A scope inside this one looks after its own fields.
    const scope = el.closest("[data-phonetic-scope]");
    return scope && scope !== root ? null : el;
  };

  // Puts `text` where the word is shown, keeping the caret where the person left it.
  const replace = (el, state, word, text) => {
    const value = el.value;
    const end = word.start + word.shown.length;
    if (value.slice(word.start, end) !== word.shown) return false;
    if (text === word.shown) return true;
    const next = value.slice(0, word.start) + text + value.slice(end);
    // A script change to the value is not held to the field's own limit, so hold it here.
    const limit = Number(el.getAttribute("maxlength") ?? Infinity);
    if (next.length > limit && next.length > value.length) return false;
    const moved = (position) => {
      if (position >= end) return position + text.length - word.shown.length;
      return position > word.start ? word.start + text.length : position;
    };
    const selection = [moved(el.selectionStart), moved(el.selectionEnd)];
    shift(state, value, next, word);
    word.shown = text;
    state.before = next;
    rewriting = true;
    try {
      if (!typeOver(el, word.start, end, text)) setNativeValue(el, next, { [OWN]: true });
    } finally {
      rewriting = false;
    }
    el.setSelectionRange(...selection);
    return true;
  };

  const usable = (el, state, word, id) => {
    if (!state.composing) sync(el, state);
    return (
      word.seq === id && el.isConnected && el.ownerDocument.activeElement === el && !state.composing &&
      state.words.includes(word)
    );
  };

  const convert = (el, state, word) => {
    const id = (word.seq += 1);
    load(word.script)
      .then((engine) => engine.candidates(word.roman, { previous: word.previous, k: 1 }))
      .then(([best]) => {
        if (typeof best === "string" && usable(el, state, word, id)) replace(el, state, word, best);
      })
      .catch(onError);
  };

  // An address shows itself only part of the way through ("sourav@", "google.co"): give what was converted back.
  const keepAddress = (el, state, end) => {
    const { token, words } = typedToken(state, el.value, end);
    if (!ADDRESS.test(token)) return false;
    words.forEach((word) => {
      word.seq += 1;
      replace(el, state, word, word.roman);
    });
    state.words = state.words.filter((word) => !words.includes(word));
    state.open = null;
    return true;
  };

  // `overSelection`: the word was typed over a selection, so Ctrl+Z is left to the browser, which brings that back.
  const remember = (el, state, start, roman, script, overSelection) => {
    const word = { start, roman, shown: roman, previous: el.value[start - 1] || "", script, seq: 0, overSelection };
    state.words.push(word);
    if (state.words.length > REMEMBERED_WORDS) state.words.shift();
    return word;
  };

  const onBeforeInput = (event) => {
    const el = fieldOf(event);
    if (!el || event[OWN] || rewriting) return;
    const state = stateOf(el);
    if (state.composing) return;
    sync(el, state);
    // Typing over a selection removes text: that is for the browser's own undo.
    state.overSelection = el.selectionStart !== el.selectionEnd;
    if (state.overSelection) forget(state);
  };

  const onInput = (event) => {
    const el = fieldOf(event);
    if (!el || event[OWN] || rewriting) return;
    const state = stateOf(el);
    lastField = el;
    // (Firefox reports the composed text once more after the composition has ended.)
    if (state.composing || event.isComposing || COMPOSING.includes(event.inputType)) return;
    const value = el.value;
    shift(state, state.before, value);
    state.before = value;

    const script = getScript();
    const ch = event.data;
    const { overSelection } = state;
    state.overSelection = false;
    if (!TYPING.includes(event.inputType) || (typeof ch === "string" && ch.length > 1)) forget(state);
    if (!script || event.inputType !== "insertText" || typeof ch !== "string" || ch.length !== 1) {
      state.open = null;
      return;
    }
    const caret = el.selectionStart;
    const at = caret - 1;
    const word = state.open;
    const continues =
      word && word.script === script && state.words.includes(word) && at === word.start + word.shown.length &&
      value.slice(word.start, at) === word.shown && isWordChar(script, ch);
    if (continues) {
      word.roman += ch;
      word.shown += ch;
      if (!keepAddress(el, state, caret)) convert(el, state, word);
      return;
    }
    state.open = null;
    if (value[at] !== ch || keepAddress(el, state, caret)) return;
    if (!isWordChar(script, ch) || isLiteral(value, at, caret)) return;
    state.open = remember(el, state, at, ch, script, overSelection);
    convert(el, state, state.open);
  };

  const onCompositionStart = (event) => {
    const el = fieldOf(event);
    if (!el) return;
    const state = stateOf(el);
    sync(el, state);
    state.composing = { value: el.value, start: el.selectionStart, end: el.selectionEnd };
    state.open = null;
    if (el.selectionStart !== el.selectionEnd) forget(state);
    state.overSelection = false;
  };

  const onCompositionEnd = (event) => {
    const el = fieldOf(event);
    if (!el) return;
    const state = stateOf(el);
    const snapshot = state.composing;
    state.composing = null;
    if (!snapshot) return;
    const value = el.value;
    state.before = value;
    shift(state, snapshot.value, value);
    const script = getScript();
    if (!script) return;

    // What the composition added: normally at the caret; otherwise (the keyboard reworked a word) where it differs.
    const head = snapshot.value.slice(0, snapshot.start);
    const tail = snapshot.value.slice(snapshot.end);
    let from = head.length;
    let to = value.length - tail.length;
    if (!(value.startsWith(head) && value.endsWith(tail) && to >= from)) {
      // The keyboard took back or replaced text.
      forget(state);
      const before = snapshot.value;
      const max = Math.min(before.length, value.length);
      from = 0;
      while (from < max && before[from] === value[from]) from += 1;
      let same = 0;
      while (same < max - from && before[before.length - 1 - same] === value[value.length - 1 - same]) same += 1;
      to = value.length - same;
    }
    const words = Array.from(value.slice(from, to).matchAll(/\S+/g))
      .map((match) => ({ start: from + match.index, roman: match[0] }))
      .filter(
        ({ start, roman }) =>
          Array.from(roman).every((ch) => isWordChar(script, ch)) && !ADDRESS.test(roman) &&
          !isLiteral(value, start, start + roman.length),
      )
      .map(({ start, roman }) => remember(el, state, start, roman, script, snapshot.start !== snapshot.end));
    if (keepAddress(el, state, el.selectionStart)) return;
    const last = words[words.length - 1];
    state.open = last && last.start + last.shown.length === el.selectionStart ? last : null;
    words.forEach((word) => convert(el, state, word));
  };

  // Gives the newest converted word of the field back in Roman letters.
  const undoIn = (el, fromKeyboard = false) => {
    const state = el && states.get(el);
    if (!state) return false;
    sync(el, state);
    for (let i = state.words.length - 1; i >= 0; i -= 1) {
      const word = state.words[i];
      if (fromKeyboard && word.overSelection) return false;
      if (word.shown !== word.roman && el.value.slice(word.start, word.start + word.shown.length) === word.shown) {
        word.seq += 1;
        state.open = null;
        replace(el, state, word, word.roman);
        state.words.splice(state.words.indexOf(word), 1);
        return true;
      }
    }
    return false;
  };

  // Backspace inside the word being typed takes back keys, not parts of letters.
  const backspace = (event, el) => {
    const state = states.get(el);
    if (!state) return;
    sync(el, state);
    const word = state.open;
    if (!word || word.shown === word.roman || el.selectionStart !== el.selectionEnd) return;
    const end = word.start + word.shown.length;
    if (el.selectionStart !== end || el.value.slice(word.start, end) !== word.shown) return;
    event.preventDefault();
    const id = (word.seq += 1);
    const shown = word.shown;
    word.roman = word.roman.slice(0, -1);
    load(word.script)
      .then(async (engine) => {
        let roman = word.roman;
        let out = "";
        // Some keys show nothing (the inherent vowel): take back until something changes.
        while (roman) {
          [out] = await engine.candidates(roman, { previous: word.previous, k: 1 });
          if (out !== shown) break;
          roman = roman.slice(0, -1);
          out = "";
        }
        if (!usable(el, state, word, id)) return;
        word.roman = roman;
        replace(el, state, word, out);
        if (!roman) {
          state.words.splice(state.words.indexOf(word), 1);
          state.open = null;
        }
      })
      .catch(onError);
  };

  const onKeyDown = (event) => {
    const el = fieldOf(event);
    if (!el) return;
    const { ctrlKey, metaKey, altKey, shiftKey, code, key } = event;
    if (ctrlKey && !metaKey && !altKey && !shiftKey && code === "KeyM") {
      event.preventDefault();
      event.stopPropagation();
      if (states.has(el)) states.get(el).open = null;
      onToggle();
      dress(el);
      return;
    }
    if (!getScript() || event.isComposing) return;
    if ((ctrlKey || metaKey) && !altKey && !shiftKey && key.toLowerCase() === "z") {
      if (undoIn(el, true)) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (key === "Backspace" && !ctrlKey && !metaKey && !altKey) backspace(event, el);
  };

  const dress = (el) => {
    if (getScript()) {
      TYPING_ATTRIBUTES.forEach(([name, value]) => el.setAttribute(name, value));
      el.dataset.phoneticOn = "";
    } else if (el.dataset.phoneticOn !== undefined) {
      TYPING_ATTRIBUTES.forEach(([name]) => el.removeAttribute(name));
      delete el.dataset.phoneticOn;
    }
  };

  const onFocusIn = (event) => {
    const el = fieldOf(event);
    if (!el) return;
    sync(el, stateOf(el));
    lastField = el;
    onUse?.(controller.undo);
    dress(el);
  };

  // Ctrl+Z reaches back only while the person stays in the field.
  const onFocusOut = (event) => {
    const state = states.get(event.target);
    if (state && !state.composing) forget(state);
  };

  const listeners = [
    ["beforeinput", onBeforeInput],
    ["input", onInput],
    ["compositionstart", onCompositionStart],
    ["compositionend", onCompositionEnd],
    ["keydown", onKeyDown],
    ["focusin", onFocusIn],
    ["focusout", onFocusOut],
  ];
  listeners.forEach(([type, listener]) => root.addEventListener(type, listener, true));

  const controller = {
    undo: () => Boolean(lastField?.isConnected) && undoIn(lastField),
    detach: () => listeners.forEach(([type, listener]) => root.removeEventListener(type, listener, true)),
  };
  return controller;
}
