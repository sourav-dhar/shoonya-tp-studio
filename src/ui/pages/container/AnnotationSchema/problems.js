/**
 * Where each problem of the server belongs on the screen. A problem names a place by its position in the document that
 * was checked (`questions[1].options[0].code`); here it is tied to the row's id, so that it follows the row when rows
 * move, and to the control's id (`schema-<row>-<part>`).
 */
import { ADD_FIELD, ADD_QUESTION, controlId } from "./layout";
import { conditionSources } from "./schemaModel";

/** The keys of each kind of row that have a control, and the control's part of the id where it is not the key. */
const PARTS = {
  field: {
    title: "main",
    name: "name",
    source: "source",
    type: "type",
    primary: "primary",
    max_display_chars: "max_display_chars",
    span_granularity: "span_granularity",
    description: "help",
  },
  question: {
    title: "main",
    name: "name",
    description: "help",
    type: "type",
    required: "required",
    publishable: "publishable",
    target: "target",
    suggestion_field: "suggestion_field",
    suggestion_score_field: "suggestion_score_field",
    layout: "layout",
    min_selected: "min_selected",
    max_selected: "max_selected",
    min: "min",
    max: "max",
    widget: "widget",
    step: "step",
    integer: "integer",
    rows: "rows",
    max_chars: "max_chars",
    prefill_field: "prefill_field",
    placeholder: "placeholder",
    multiple_labels_per_span: "multiple_labels_per_span",
    max_spans: "max_spans",
    options: "add-option",
    labels: "add-option",
  },
  option: { label: "main", code: "code", description: "help", hotkey: "key", colour: "colour" },
};

const TOP = {
  title: { slot: "schema-title", read: (state) => state.title },
  instructions: { slot: "schema-instructions", read: (state) => state.instructions },
  // what a list's problem counts, whatever the order of the rows: moving one fixes nothing
  fields: { slot: ADD_FIELD, read: (state) => state.fields.map((f) => [f.id, f.type, f.max_display_chars]).sort() },
  questions: { slot: ADD_QUESTION, read: (state) => state.questions.map((q) => [q.id, q.type, optionsOf(q).length]).sort() },
};

const optionsOf = (question) => question.options || question.labels || [];
const fieldById = (state, id) => state.fields.find((f) => f.id === id);
const questionById = (state, id) => state.questions.find((q) => q.id === id);

/**
 * What makes a condition right or wrong: itself, whether its source is still allowed where the rows are now, and the
 * codes of the answers it names.
 */
function conditionValue(state, question) {
  const condition = question?.visible_when;
  if (!condition) return null;
  const source = conditionSources(state, question.id).find((q) => q.id === condition.question);
  const options = optionsOf(questionById(state, condition.question) || {});
  return [condition, Boolean(source), condition.any_of.map((id) => options.find((o) => o.id === id)?.code)];
}

/** The keys that point at a field: their problem also ends when the field's type changes. */
const REFERENCES = ["target", "prefill_field"];

/** The control of `key` (the path below the row), and how to read the value it holds. */
function control(kind, row, find, key) {
  if (kind === "question") {
    const condition = /^visible_when(?:\.(question|any_of))?/.exec(key);
    if (condition) {
      const part = condition[1] === "any_of" ? "condition-any_of" : "condition-question";
      return { slot: controlId(row, part), read: (state) => conditionValue(state, find(state)) };
    }
    const scale = /^scale_labels(?:\["(\d+)"\])?/.exec(key);
    if (scale) {
      const level = scale[1];
      // the labels as a whole are a matter of how the rating is shown
      const part = level === undefined ? "widget" : `scale-${level}`;
      return {
        slot: controlId(row, part),
        read: (state) => (level === undefined ? find(state)?.widget : find(state)?.scale_labels?.[level]),
      };
    }
  }
  const own = Object.prototype.hasOwnProperty.call(PARTS[kind], key) ? PARTS[kind][key] : null;
  if (!own) return null;
  let read = (state) => find(state)?.[key];
  if (own === "add-option") read = (state) => optionsOf(find(state) || {}).map((o) => o.id).sort();
  if (REFERENCES.includes(key)) {
    read = (state) => [find(state)?.[key], fieldById(state, find(state)?.[key])?.type];
  }
  return { slot: controlId(row, own), read };
}

function locate(path, state) {
  if (Object.prototype.hasOwnProperty.call(TOP, path)) return { ...TOP[path], focus: [TOP[path].slot] };
  const match = /^(fields|questions)\[(\d+)\](?:\.(options|labels)\[(\d+)\])?(.*)$/.exec(path);
  if (!match) return null;
  const [, list, at, options, optionAt, rest] = match;
  let kind = list === "fields" ? "field" : "question";
  let row = state[list][Number(at)];
  if (!row) return null;
  const rowId = row.id;
  let find = kind === "field" ? (s) => fieldById(s, rowId) : (s) => questionById(s, rowId);
  // a row the screen does not show (an option of a type that has none now) leads to its question
  const fallback = options ? [controlId(row, "main")] : [];
  if (options) {
    kind = "option";
    row = optionsOf(row)[Number(optionAt)];
    if (!row) return null;
    const optionId = row.id;
    const parent = find;
    find = (s) => optionsOf(parent(s) || {}).find((o) => o.id === optionId);
  }
  // `.code` gives "code"; a key the server masked comes as `["x?y"]`
  const found = control(kind, row, find, rest.replace(/^\./, ""));
  const main = controlId(row, "main");
  if (found) return { ...found, focus: [found.slot, main, ...fallback], row: row.id };
  // no control of its own: the row says it
  return { slot: controlId(row, "row"), read: find, focus: [main, ...fallback], row: row.id };
}

/**
 * The problems of a check, each with its place: `slot` (the id of the control that shows it, or null), `focus` (the
 * ids to try, in order), `row` (the row's id) and `read` / `was` to see whether the control changed since.
 */
export function placeProblems(problems, state) {
  return problems.map((problem) => {
    const found = locate(problem.path, state);
    if (!found) return { ...problem, slot: null, focus: null };
    return { ...problem, ...found, was: JSON.stringify(found.read(state)) };
  });
}

/** What to say beside a control: the server's words, until the owner changes what the control holds. */
export function messageAt(placed, slot, state) {
  return placed
    .filter((p) => p.slot === slot && JSON.stringify(p.read(state)) === p.was)
    .map((p) => p.message)
    .join(" ");
}

/** Whether the row of a problem is still in the form. */
export function stillThere(problem, state) {
  if (!problem.row) return true;
  return [...state.fields, ...state.questions, ...state.questions.flatMap(optionsOf)].some((r) => r.id === problem.row);
}
