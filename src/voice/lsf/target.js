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

// Every box of the form that is on screen, can be typed in and takes text for one of `names`.
function answerFields(root, names) {
  const fields = [];
  // Shape A: by the tag's name. CSS.escape keeps names with quotes or brackets from breaking the selector.
  for (const name of names) {
    const escaped = CSS.escape(name);
    root.querySelectorAll(`textarea[name="${escaped}"], input[name="${escaped}"]`).forEach((element) => {
      fields.push({ element, kind: "input", name });
    });
  }
  // Shape B: the committed line has no name, so its question is known only when the form has one TextArea.
  root.querySelectorAll(REGION_FIELD).forEach((element) => {
    fields.push({ element, kind: "region", name: names.length === 1 ? names[0] : null });
  });
  return fields.filter(({ element }) => isEditable(element));
}

/**
 * Finds the box to write into under `root` (the element Label Studio was created in).
 * `names` are the config's TextArea names (controlNamesFromConfig), `preferred` the box the person was last in.
 *
 * @returns {{ element: HTMLTextAreaElement|HTMLInputElement, kind: "input"|"region", name: string|null } | null}
 *   the preferred box while it is still there; else the input of a form with one question, or the only box, or the one
 *   that has the focus; null when there is no box that can be typed in, or there are several and none is chosen.
 */
export function findTarget(root, { names = [], preferred = null } = {}) {
  if (!root || names.length === 0) return null;
  const fields = answerFields(root, names);
  const chosen = fields.find(({ element }) => element === preferred);
  if (chosen) return chosen;
  // One question that takes several lines: new words belong in its input, not in a line already added.
  const input = names.length === 1 && fields.find((field) => field.kind === "input");
  if (input) return input;
  if (fields.length === 1) return fields[0];
  return fields.find(({ element }) => element === element.ownerDocument.activeElement) ?? null;
}
