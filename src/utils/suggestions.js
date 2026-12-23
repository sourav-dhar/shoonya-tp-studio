// Suggested answers beside the questions of a custom form (card P8-2; owner decision N3: shown, never filled in). What
// GET /task/<id>/suggestions/ answers, the words said of one, and the places for them in the form Label Studio is given.
// Nothing here writes to the answer.

/** The class of the empty place before a question's control, followed by the question's name. */
export const PLACE = "shoonya-suggest-";
/** The class around a field's detail line, followed by the field's name. */
export const DETAIL = "shoonya-detail-";

// question and field names, as the server takes them: they end up in a class name and in a style rule
const NAME = /^[a-z0-9_]+$/;
// as the server's generator writes them (annotation_schema/generator.py): `name` is a control's first attribute, and a
// detail line is a Header whose value ends in the reference to its field
const CONTROL = /<(?:Choices|Rating) name="q_([a-z0-9_]+)"/g;
const DETAIL_LINE = /<Header value="[^"]* - \$f_([a-z0-9_]+)" size="6"\/>/g;

/**
 * The form of a custom project with an empty view before every choice and rating control, where a suggestion can be
 * shown, and one around every detail line. Label Studio hides a place with its question. Other projects: unchanged.
 */
export function markForm(xml, projectType) {
  if (projectType !== "CustomAnnotation" || typeof xml !== "string") return xml;
  return xml
    .replace(CONTROL, (control, name) => `<View className="${PLACE}${name}"/>${control}`)
    .replace(DETAIL_LINE, (line, name) => `<View className="${DETAIL}${name}">${line}</View>`);
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** `[[question name, entry]]` of the server's answer, or null when the answer is not one. */
export function readSuggestions(data) {
  if (!isObject(data) || !isObject(data.suggestions)) return null;
  return Object.entries(data.suggestions).filter(
    ([name, entry]) =>
      NAME.test(name) &&
      isObject(entry) &&
      Array.isArray(entry.labels) &&
      entry.labels.length > 0 &&
      entry.labels.every((label) => typeof label === "string")
  );
}

/** Two decimals; a whole number as it is, and a very small one not as nothing. */
const scoreText = (score) => {
  if (Number.isInteger(score)) return String(score);
  return Math.abs(score) < 0.01 ? score.toPrecision(2) : score.toFixed(2);
};

/** "Suggested: Drop, 0.93, from predicted_label". */
export function suggestedText({ value, labels, score, column }) {
  // a rating is "5 - Excellent" on its button, and the server's label is the words only
  const answer =
    typeof value === "number" && labels[0] !== String(value) ? `${value} - ${labels[0]}` : labels.join("; ");
  const sure = typeof score === "number" ? `, ${scoreText(score)}` : "";
  return `Suggested: ${answer}${sure}, from ${column}`;
}

/** The fields whose value is on screen as a suggestion: their detail line would say it a second time. */
export function hiddenDetails(found) {
  return [...new Set(found.map(([, entry]) => entry.field).filter((field) => NAME.test(field || "")))];
}
