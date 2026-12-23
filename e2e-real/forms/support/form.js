// The form of the release gate: the six question types, a Bengali label and one condition (M1-2).
"use strict";

const FORM = {
  title: "Gate review form",
  instructions: "Read the text.\nকোনো লেখা অনুমান করবেন না। Plain text only.",
  fields: [
    { column: "text", title: "Text", shownAs: "Long text" },
    { column: "source", title: "Source", shownAs: "Detail line" },
  ],
  questions: [
    {
      title: "Keep or drop?",
      name: "keep",
      required: true,
      options: [
        { label: "Keep", code: "keep", key: "k" },
        { label: "Drop", code: "drop", key: "d" },
      ],
    },
    {
      title: "Why drop it?",
      name: "reason",
      type: "Several answers",
      required: true,
      options: [
        { label: "নোংরা ভাষা", code: "dirty" },
        { label: "Duplicate 😀", code: "duplicate" },
      ],
      when: { question: "Question 1: Keep or drop?", anyOf: ["Drop"] },
    },
    { title: "How good is it?", name: "quality", type: "Rating", required: true },
    { title: "Year mentioned", name: "year", type: "Number" },
    { title: "Meaning in English", name: "meaning", type: "Written text", help: "One or two sentences." },
    {
      title: "Mark the names",
      name: "names",
      type: "Marking words",
      options: [
        { label: "Place", code: "place" },
        { label: "Person", code: "person" },
      ],
    },
  ],
};

// The same form with limits that only the server enforces: Label Studio 1.4.0 knows neither (M1-9).
const LIMITS = {
  reason: { max: 1 },
  meaning: { max: 12 },
};
const STRICT = {
  ...FORM,
  title: "Gate strict form",
  questions: FORM.questions.map((q) => {
    if (q.name === "reason") return { ...q, most: LIMITS.reason.max };
    if (q.name === "meaning") return { ...q, characters: LIMITS.meaning.max };
    return q;
  }),
};

module.exports = { FORM, STRICT };
