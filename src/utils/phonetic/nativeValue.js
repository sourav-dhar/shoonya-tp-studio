// Writing into a field that a React (ours, or the one inside Label Studio) controls. Assigning `el.value` goes through
// React's value tracker, which then sees no change and ignores the event; the prototype's own setter does not, and a
// bubbling `input` event reaches React's listener, which calls the field's onChange.
// (The same technique as the voice spike's insert.js, pull request #12.)

export function setNativeValue(element, value, marks = {}) {
  const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(element, value);
  element.dispatchEvent(Object.assign(new InputEvent("input", { bubbles: true, inputType: "insertText" }), marks));
}

/**
 * Replaces value[start, end) with `text` the way typing would, so that the browser's own undo and redo go on working:
 * a value set by script empties them, and a selection typed over could then never be got back.
 *
 * @returns {boolean} false where the editing command is missing or did not do it (the field must have the focus)
 */
export function typeOver(element, start, end, text) {
  const page = element.ownerDocument;
  if (typeof page.execCommand !== "function" || page.activeElement !== element) return false;
  const next = element.value.slice(0, start) + text + element.value.slice(end);
  element.setSelectionRange(start, end);
  page.execCommand(text ? "insertText" : "delete", false, text);
  return element.value === next;
}
