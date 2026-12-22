// Typing as a browser does it, for the phonetic controller: beforeinput, the field changes, then an `input` event of
// type insertText per key. jsdom fires neither composition nor the caret moves by itself.

const nativeSet = (el, value) => {
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
};

/** Lets every pending promise (the candidates of the last key) finish. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Replaces the selection with `text` in one edit, as `inputType`. */
export function edit(el, text, inputType = "insertText") {
  const { selectionStart: start, selectionEnd: end, value } = el;
  el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, inputType, data: text }));
  nativeSet(el, value.slice(0, start) + text + value.slice(end));
  el.setSelectionRange(start + text.length, start + text.length);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType, data: text }));
}

/** One key at a time, each settled. */
export async function type(el, text) {
  for (const ch of text) {
    edit(el, ch);
    await settle();
  }
}

export function keydown(el, init) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

export async function backspace(el) {
  const event = keydown(el, { key: "Backspace", code: "Backspace" });
  if (!event.defaultPrevented) {
    const { selectionStart, selectionEnd, value } = el;
    const start = selectionStart === selectionEnd ? selectionStart - 1 : selectionStart;
    el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, inputType: "deleteContentBackward" }));
    nativeSet(el, value.slice(0, start) + value.slice(selectionEnd));
    el.setSelectionRange(start, start);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  }
  await settle();
}

export async function undo(el) {
  const event = keydown(el, { key: "z", code: "KeyZ", ctrlKey: true });
  await settle();
  return event.defaultPrevented;
}

/**
 * A phone keyboard: the word is composed in place (`insertCompositionText`, one update per key) and committed at the
 * end. `over` is how many characters before the caret the keyboard takes back into the composition.
 */
export async function compose(el, word, { over = 0 } = {}) {
  const at = el.selectionStart - over;
  const taken = el.value.slice(at, at + over);
  const tail = el.value.slice(el.selectionStart);
  const head = el.value.slice(0, at);
  el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
  let composed = taken;
  for (const ch of word) {
    composed += ch;
    const init = { bubbles: true, inputType: "insertCompositionText", data: composed, isComposing: true };
    el.dispatchEvent(new InputEvent("beforeinput", init));
    nativeSet(el, head + composed + tail);
    el.setSelectionRange(head.length + composed.length, head.length + composed.length);
    el.dispatchEvent(new InputEvent("input", init));
    await settle();
  }
  el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: composed }));
  await settle();
}
