// What the panel "Guidelines and shortcuts" of the labelling screens shows, read from a custom form's schema (card
// P2-4). Everything here is text for React to draw as text. The reader takes anything and throws nothing: a panel
// beside the task must never take the task screen down.

/** The id of a project with custom questions; null for every fixed type and for an answer that is no project. */
export const customProjectId = (project) => (project?.project_type === "CustomAnnotation" ? project.id ?? null : null);

const text = (value) => (typeof value === "string" ? value : "");
const list = (value) => (Array.isArray(value) ? value : []);

const CHOICES = ["single_choice", "multi_choice"];

// The options a question offers in the form: a deprecated one is kept for old answers only.
const offered = (question) => {
  if (CHOICES.includes(question.type)) return list(question.options).filter((o) => o && !o.deprecated);
  if (question.type === "span_labels") return list(question.labels).filter((o) => o && !o.deprecated);
  return [];
};

// A retired question, or a list question with nothing left to offer, is not in the form (the server's generator).
const inForm = (question) =>
  Boolean(question) &&
  !question.retired &&
  (![...CHOICES, "span_labels"].includes(question.type) || offered(question).length > 0);

const levels = (question) =>
  question.type === "rating"
    ? Object.entries(question.scale_labels || {})
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([level, label]) => ({ label: level, description: text(label) }))
    : [];

/**
 * `{ instructions, help, keys, marks }`: the form's instructions; per question that has any, its description and what
 * its options mean; the keys the form's owner gave to options; and whether the form has text to mark.
 */
export const readGuidelines = (schema) => {
  const questions = list(schema?.questions).filter(inForm);
  return {
    instructions: text(schema?.instructions),
    help: questions
      .map((question) => ({
        name: text(question.name),
        title: text(question.title),
        description: text(question.description),
        options: [
          ...offered(question).map((o) => ({ label: text(o.label), description: text(o.description) })),
          ...levels(question),
        ].filter((o) => o.description),
      }))
      .filter((question) => question.description || question.options.length),
    keys: questions.flatMap((question) =>
      offered(question)
        .filter((o) => text(o.hotkey))
        .map((o) => ({ key: o.hotkey, question: text(question.title), option: text(o.label) }))
    ),
    marks: questions.some((question) => question.type === "span_labels"),
  };
};
