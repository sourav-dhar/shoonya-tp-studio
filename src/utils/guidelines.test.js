import { customProjectId, readGuidelines } from "./guidelines";

const HTML = '<img src=x onerror="window.__pwned=1">';

const SCHEMA = {
  format: 1,
  title: "Dialect validation",
  instructions: `First line.\nSecond line. ${HTML}`,
  fields: [{ name: "text", title: "Text", type: "text", source: "text" }],
  questions: [
    {
      name: "is_claimed",
      title: "Is this the claimed dialect?",
      description: "Judge the words, not the spelling.",
      type: "single_choice",
      options: [
        { code: "yes", label: "Yes", description: "It is the claimed dialect", hotkey: "y" },
        { code: "no", label: "No", hotkey: "n" },
        { code: "unsure", label: "Unsure" },
        { code: "old", label: "Old answer", description: "gone", hotkey: "o", deprecated: true },
      ],
    },
    {
      name: "naturalness",
      title: "How natural does it sound?",
      type: "rating",
      min: 1,
      max: 5,
      scale_labels: { 5: "Natural", 1: "Unnatural" },
    },
    { name: "note", title: "Note", type: "text" },
    {
      name: "gone",
      title: "Retired question",
      description: "Not asked any more.",
      type: "single_choice",
      retired: true,
      options: [{ code: "a", label: "A", hotkey: "a" }],
    },
  ],
};

describe("customProjectId", () => {
  it("is the id of a project with custom questions", () => {
    expect(customProjectId({ id: 7, project_type: "CustomAnnotation" })).toBe(7);
  });

  it.each([
    "MonolingualTranslation",
    "ContextualTranslationEditing",
    "OCRTranscriptionEditing",
    "AudioTranscription",
    "ConversationTranslation",
  ])("is null for the fixed type %s", (project_type) => {
    expect(customProjectId({ id: 7, project_type })).toBeNull();
  });

  it("is null for an answer that is no project", () => {
    expect(customProjectId(undefined)).toBeNull();
    expect(customProjectId(new Error("Network Error"))).toBeNull();
    expect(customProjectId({ detail: "Not found." })).toBeNull();
  });
});

describe("readGuidelines", () => {
  it("keeps the instructions as written, markup and line breaks included", () => {
    expect(readGuidelines(SCHEMA).instructions).toBe(`First line.\nSecond line. ${HTML}`);
  });

  it("lists the help of each question that has some, without retired questions and deprecated options", () => {
    expect(readGuidelines(SCHEMA).help).toEqual([
      {
        name: "is_claimed",
        title: "Is this the claimed dialect?",
        description: "Judge the words, not the spelling.",
        options: [{ label: "Yes", description: "It is the claimed dialect" }],
      },
      {
        name: "naturalness",
        title: "How natural does it sound?",
        description: "",
        options: [
          { label: "1", description: "Unnatural" },
          { label: "5", description: "Natural" },
        ],
      },
    ]);
  });

  it("lists the keys the form sets itself", () => {
    expect(readGuidelines(SCHEMA).keys).toEqual([
      { key: "y", question: "Is this the claimed dialect?", option: "Yes" },
      { key: "n", question: "Is this the claimed dialect?", option: "No" },
    ]);
    expect(readGuidelines(SCHEMA).marks).toBe(false);
  });

  it("takes the labels of a span question, and says there is marking", () => {
    const read = readGuidelines({
      questions: [
        {
          name: "entities",
          title: "Mark the names",
          type: "span_labels",
          labels: [{ code: "person", label: "Person", description: "A human being", hotkey: "p" }],
        },
      ],
    });
    expect(read.marks).toBe(true);
    expect(read.keys).toEqual([{ key: "p", question: "Mark the names", option: "Person" }]);
    expect(read.help[0].options).toEqual([{ label: "Person", description: "A human being" }]);
  });

  it("leaves out a question whose options are all deprecated: the form does not show it", () => {
    const read = readGuidelines({
      questions: [
        {
          name: "q",
          title: "Old",
          description: "Old help",
          type: "multi_choice",
          options: [{ code: "a", label: "A", hotkey: "a", deprecated: true }],
        },
      ],
    });
    expect(read).toEqual({ instructions: "", help: [], keys: [], marks: false });
  });

  it.each([
    undefined,
    null,
    [],
    "text",
    { instructions: { a: 1 }, questions: "no" },
    { questions: [null, 3, {}, { type: "single_choice", options: "no" }, { title: {}, description: 4, options: [null] }] },
    { questions: [{ type: "rating", title: "R", scale_labels: null }] },
  ])("never throws, whatever it is given: %j", (schema) => {
    expect(readGuidelines(schema)).toEqual({ instructions: "", help: [], keys: [], marks: false });
  });
});
