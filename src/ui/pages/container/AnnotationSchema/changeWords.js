/**
 * The changes of a dry run (POST /projects/<id>/schema/diff/) in the words on the screen. A change is `{kind, path}`
 * with the form's names and codes (`questions.why.options.adult`); titles and labels come from the two versions.
 */
import { word } from "./ProblemSummary";

const PATH = /^(title|instructions|fields|questions)(?:\.([^.]+)(?:\.(options|labels)(?:\.([^.]+)(?:\.(\w+))?)?|\.(\w+))?)?$/;

const QUESTION_COUNTED = ["question_retired", "question_removed", "question_changed"];
const OPTION_COUNTED = ["option_deprecated", "option_removed", "option_changed"];

const find = (rows, key, value) => rows?.find((row) => row[key] === value);
const counted = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

/** How many annotations a change touches, "" when there is nothing to say. */
function usageOf(kind, name, code, noun, result) {
  if (!result.has_annotations) return "";
  let number;
  let what;
  if (QUESTION_COUNTED.includes(kind)) {
    number = result.answers?.[name];
    what = ["answers this question", "answer this question"];
  } else if (OPTION_COUNTED.includes(kind)) {
    number = result.usage?.[name]?.[code];
    what = [`uses this ${noun}`, `use this ${noun}`];
  }
  if (number === undefined) return "";
  // counts that stopped early are lower bounds: "at least none" says nothing
  if (!number) return result.usage_complete ? `No annotations ${what[1]}.` : "";
  const least = result.usage_complete ? "" : "At least ";
  return `${least}${counted(number, "annotation")} ${what[number === 1 ? 0 : 1]}.`;
}

/** The sentence for one change, without the usage. `before` is the version in use, `after` the draft. */
function titleOf(kind, path, before, after) {
  const match = PATH.exec(path) || [];
  const [, top, name, list, code, optionKey, rowKey] = match;
  const row = (forms) => forms.map((form) => find(form?.[top], "name", name)).find(Boolean);
  // `title` and `instructions` are words of the form, not lists of rows
  const title = name ? row([after, before])?.title || name : "";
  const noun = list === "labels" ? "label" : "option";
  const Noun = noun === "label" ? "Label" : "Option";
  const options = list ? [after, before].map((form) => find(row([form])?.[list], "code", code)) : [];
  const label = options.find(Boolean)?.label || code;
  const field = `Field “${title}”`;
  const question = `Question “${title}”`;
  const option = `${Noun} “${label}” of “${title}”`;
  const words = {
    title_changed: "Form title changed",
    instructions_changed: "Instructions changed",
    field_added: `New field “${title}”`,
    field_removed: `${field} removed`,
    field_changed: `${field}: ${word(rowKey || "")} changed`,
    fields_reordered: "Fields moved",
    question_added: `New question “${title}”`,
    question_removed: `${question} removed`,
    question_retired: `${question} will be removed (retired)`,
    question_restored: `${question} put back`,
    question_changed: `${question}: ${word(rowKey || "")} changed`,
    questions_reordered: "Questions moved",
    option_added: `New ${noun} “${label}” in “${title}”`,
    option_removed: `${option} removed`,
    option_deprecated: `${option} will be removed (deprecated)`,
    option_restored: `${option} put back`,
    option_changed: `${option}: ${word(optionKey || "")} changed`,
    options_reordered: `${Noun}s of “${title}” moved`,
    option_label_taken: `${option} takes the label of a removed one`,
  };
  return { text: words[kind] || `${kind.replace(/_/g, " ")}: ${path}`, name, code, noun };
}

/** `{title, usage}` of a change; `result` is the dry run's answer. */
export function describeChange({ kind, path }, before, after, result) {
  const { text, name, code, noun } = titleOf(kind, path, before, after);
  return { title: text, usage: usageOf(kind, name, code, noun, result) };
}

/** What a publish would remove for good, "" when nothing. */
export function removalsOf(changes) {
  const questions = changes.filter((c) => c.kind === "question_retired").length;
  const options = changes.filter((c) => c.kind === "option_deprecated").length;
  const parts = [
    questions && counted(questions, "question"),
    options && `${options} ${options === 1 ? "option or label" : "options or labels"}`,
  ];
  return parts.filter(Boolean).join(" and ");
}
