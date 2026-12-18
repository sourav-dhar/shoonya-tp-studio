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

/**
 * Finds the field to write into under `root` (the element Label Studio was created in).
 * `names` are the config's TextArea names (controlNamesFromConfig).
 *
 * @returns {{ element: HTMLTextAreaElement|HTMLInputElement, kind: "input"|"region", name: string|null } | null}
 *   null when there is no field, it is disabled or read-only, or several committed lines exist and none has focus.
 */
export function findTarget(root, { names = [] } = {}) {
  if (!root || names.length === 0) return null;

  // Shape A: by the tag's name. CSS.escape keeps names with quotes or brackets from breaking the selector.
  for (const name of names) {
    const escaped = CSS.escape(name);
    const input = root.querySelector(`textarea[name="${escaped}"], input[name="${escaped}"]`);
    if (input) return isEditable(input) ? { element: input, kind: "input", name } : null;
  }

  // Shape B: the committed line has no name, so it can only be told apart when the config has a single TextArea.
  if (names.length !== 1) return null;
  const lines = Array.from(root.querySelectorAll(REGION_FIELD)).filter(isEditable);
  if (lines.length === 1) return { element: lines[0], kind: "region", name: names[0] };
  if (lines.length > 1) {
    // Several lines (a re-opened task with more than one result): only the one the person is in is safe.
    const focused = lines.find((line) => line === line.ownerDocument.activeElement);
    return focused ? { element: focused, kind: "region", name: names[0] } : null;
  }
  return null;
}
