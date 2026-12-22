// Writing into a field that a React (ours, or the one inside Label Studio) controls. Assigning `el.value` goes through
// React's value tracker, which then sees no change and ignores the event; the prototype's own setter does not, and a
// bubbling `input` event reaches React's listener, which calls the field's onChange.
// (The same technique as the voice spike's insert.js, pull request #12.)

export function setNativeValue(element, value, marks = {}) {
  const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(element, value);
  element.dispatchEvent(Object.assign(new InputEvent("input", { bubbles: true, inputType: "insertText" }), marks));
}
