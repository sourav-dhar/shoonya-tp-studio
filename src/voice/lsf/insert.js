// Writing text into a Label Studio field so that Label Studio stores it (design spec 3.3 and 2.5).
//
// Label Studio's fields are React-controlled. Assigning `el.value = x` goes through React's value tracker, which
// then sees no change and ignores the input event. The prototype's own setter bypasses the tracker, and a bubbling
// `input` event reaches React's root listener, which calls the field's onChange.

/** Sets `element.value` through the prototype setter and dispatches a bubbling `input` event. */
export function setNativeValue(element, value, data = null) {
  const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(element, value);
  element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data }));
}

const clamp = (n, max) => Math.min(Math.max(n, 0), max);

/**
 * Inserts `text` into `element`, replacing the range `start`..`end` (default: the element's own selection),
 * and puts the caret after the inserted text.
 *
 * The element is focused first (unless `focus: false`): a committed line (shape B) keeps typed text in local state
 * and hands it to Label Studio on blur, so a line that never had focus would never be saved.
 *
 * @returns {{ before: string, after: string, caret: number, start: number, end: number }}
 *   what the later Undo needs: the value before and after, and where the insert went.
 */
export function insertAt(element, text, { start, end, focus = true } = {}) {
  const before = element.value;
  const s = clamp(start ?? element.selectionStart ?? before.length, before.length);
  const e = clamp(end ?? element.selectionEnd ?? s, before.length);
  const from = Math.min(s, e);
  const to = Math.max(s, e);
  const after = before.slice(0, from) + text + before.slice(to);
  const caret = from + text.length;

  if (focus) element.focus({ preventScroll: true });
  setNativeValue(element, after, text);
  element.setSelectionRange(caret, caret);
  return { before, after, caret, start: from, end: to };
}

// Punctuation that stays against the word before it.
const CLOSING = /[\s।॥,.?!;:)\]}]/;

/**
 * Writes dictated text into `element`: over the selection (or at the cursor) when the person has put one there, else
 * at the end; with a space on each side that needs one. Returns what insertAt returns.
 */
export function insertDictation(element, text, { useSelection }) {
  const { value } = element;
  const start = useSelection ? element.selectionStart : value.length;
  const end = useSelection ? element.selectionEnd : value.length;
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !CLOSING.test(after[0]) ? " " : "";
  return insertAt(element, lead + text + trail, { start, end });
}
