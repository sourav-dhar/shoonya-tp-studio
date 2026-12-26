// Finding the translation field that Label Studio 1.4.0 renders (design spec 3.2).
//
// Label Studio re-creates the field on Add, on an annotation switch and on a task change, so nothing here caches
// an element: call findTarget again whenever the field is needed.
//
//   shape A, "input":  the antd TextArea inside the form, `<textarea name="<tag name>">`; gone after Add
//   shape B, "region": the committed line, `<div data-testid="textarea-region"> ... <textarea>` with no name

const REGION_FIELD = '[data-testid="textarea-region"] textarea, [data-testid="textarea-region"] input';

/**
 * The `name` of every `<TextArea>` in a Label Studio label config, in document order.
 * Returns [] for an empty, missing or malformed config.
 */
export function controlNamesFromConfig(xml) {
  if (typeof xml !== "string" || xml.trim() === "") return [];
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) return [];
  return Array.from(doc.getElementsByTagName("TextArea"))
    .map((tag) => tag.getAttribute("name"))
    .filter(Boolean);
}

const isEditable = (element) => !element.disabled && !element.readOnly;

// Label Studio keeps a question hidden by a condition on the page, with display: none.
const isHidden = (element) => {
  for (let node = element; node; node = node.parentElement) if (node.style?.display === "none") return true;
  return false;
};

/**
 * Every box under `root` that is on screen, can be typed in and takes text for one of `names`: the inputs, then the
 * committed lines.
 */
export function answerFields(root, names) {
  if (!root || names.length === 0) return [];
  const fields = [];
  // Shape A: by the tag's name. CSS.escape keeps names with quotes or brackets from breaking the selector.
  const inputs = names.map((name) => {
    const escaped = CSS.escape(name);
    return `textarea[name="${escaped}"], input[name="${escaped}"]`;
  });
  root.querySelectorAll(inputs.join(", ")).forEach((element) => {
    fields.push({ element, kind: "input", name: element.getAttribute("name") });
  });
  // Shape B: the committed line has no name, so its question is known only when the form has one TextArea.
  root.querySelectorAll(REGION_FIELD).forEach((element) => {
    fields.push({ element, kind: "region", name: names.length === 1 ? names[0] : null });
  });
  return fields.filter(({ element }) => isEditable(element) && !isHidden(element));
}

/** The block Label Studio draws for one TextArea: its input and its committed lines. */
export function fieldContainer(element) {
  return (
    element.closest("form")?.parentElement ??
    element.closest('[data-testid="textarea-region"]')?.parentElement?.parentElement ??
    element.parentElement
  );
}

/**
 * Finds the box to write into under `root` (the element Label Studio was created in, or one question's block).
 * `names` are the config's TextArea names (controlNamesFromConfig), `preferred` the box the person was last in.
 *
 * @returns {{ element: HTMLTextAreaElement|HTMLInputElement, kind: "input"|"region", name: string|null } | null}
 *   the preferred box while it is still there; else the first input (where new text goes); else the last committed
 *   line; null when there is no box that can be typed in.
 */
export function findTarget(root, { names = [], preferred = null } = {}) {
  const fields = answerFields(root, names);
  return (
    fields.find(({ element }) => element === preferred) ??
    fields.find(({ kind }) => kind === "input") ??
    fields[fields.length - 1] ??
    null
  );
}
