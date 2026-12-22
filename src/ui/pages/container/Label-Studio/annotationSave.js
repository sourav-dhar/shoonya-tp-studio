// Which annotation row a Label Studio task screen may write.

// The server row behind the annotation in Label Studio. Label Studio keeps the row's id as `pk`. The ids inside the
// result cannot identify a row: they change when an answer is removed or ticked again, and a reviewer's copy of a row
// carries the same ones.
export const rowOf = (rows, selected) =>
  selected && selected.type !== "prediction"
    ? rows.find((row) => String(row.id) === String(selected.pk))
    : undefined;

// The same, but only the row remembered as this user's to write (null on a read-only screen).
export const editableRow = (rows, rowId, selected) => {
  const row = rowOf(rows, selected);
  return row && row.id === rowId ? row : undefined;
};

// Is `name` a text box of the config with no `value` to start from? False when the config does not show it.
const startsEmpty = (config, name) => {
  const boxes = String(config).match(/<TextArea\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g) || [];
  const box = boxes.find((tag) => /\sname\s*=\s*(["'])(.*?)\1/.exec(tag)?.[2] === name);
  return Boolean(box) && !/\svalue\s*=/.test(box.replace(/"[^"]*"|'[^']*'/g, '""'));
};

// The entries of a text box to send. When Label Studio reopens a saved row it adds the box's configured `value` again
// as one more entry, so such a box sends only its first entry, the saved one. A box without a `value` (audio
// segments, OCR regions) sends every entry.
export const entriesToSave = ({ from_name, value }, config) => {
  // A marked span's text is the marked words, not a list of entries: the server checks it against the shown text.
  if (typeof value.text === "string" && value.start !== undefined) return value.text;
  const text = Array.isArray(value.text) ? value.text : [value.text];
  return startsEmpty(config, from_name) ? text : text.slice(0, 1);
};

// Does the row hold an answer the config has no place for? Label Studio leaves it out without a word, so a save nobody
// asked for (auto-save, Clear All) would delete it.
export const cannotShow = (row, config) => {
  const names = new Set(Array.from(String(config).matchAll(/\sname\s*=\s*(["'])(.*?)\1/g), (match) => match[2]));
  const result = Array.isArray(row?.result) ? row.result : [];
  return result.some(
    ({ type, from_name, to_name }) => type !== "relation" && from_name && !(names.has(from_name) && names.has(to_name)),
  );
};

// What the review and super check screens say for a row that cannotShow.
export const CANNOT_SHOW_REVIEW =
  "Some saved answers cannot be shown with this project's form. Auto-save is off; saving would remove them.";

// What they say for a skipped or sent back row that holds answers of its own, while the screen shows those below it.
export const KEPT_ANSWERS =
  "Auto-save is off to keep the answers you saved on this task. Saving replaces them with the ones shown.";

export const holdsAnswers = (row) => Array.isArray(row?.result) && row.result.length > 0;

// The statuses of submitted work: of an annotator, a reviewer and a super checker.
const SUBMITTED = [
  "labeled",
  "accepted",
  "accepted_with_minor_changes",
  "accepted_with_major_changes",
  "to_be_revised",
  "validated",
  "validated_with_changes",
  "rejected",
];

// Why a Draft of the `loaded` row must not be sent, or null. `stored` is a fresh read of the task's rows: a screen left
// open in a second tab would otherwise put a submitted answer back to draft, with the old answers.
export const draftRefusal = (loaded, stored) => {
  if (!Array.isArray(stored)) return "Error in saving annotation";
  const row = stored.find(({ id }) => id === loaded.id);
  return row && (row.annotation_status === loaded.annotation_status || !SUBMITTED.includes(row.annotation_status))
    ? null
    : "Nothing was saved: this task was saved elsewhere. Reload the page.";
};
