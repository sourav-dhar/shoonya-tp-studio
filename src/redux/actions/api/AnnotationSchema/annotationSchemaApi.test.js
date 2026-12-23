import GetDatasetColumnsAPI from "./GetDatasetColumns";
import GetSchemaPresetsAPI from "./GetSchemaPresets";
import ValidateSchemaAPI from "./ValidateSchema";
import DiffProjectSchemaAPI from "./DiffProjectSchema";
import PublishProjectSchemaAPI from "./PublishProjectSchema";
import constants from "../../../constants";
import { emptySchema, schemaReducer, toSchema } from "../../../../ui/pages/container/AnnotationSchema/schemaModel";
import keepDrop from "../../../../ui/pages/container/AnnotationSchema/__fixtures__/presets/web_text_keep_drop.json";

// Contract: backend projects/schema_views.py (card P1-4b) and dataset/views.py `columns`.

beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => localStorage.clear());

const expectJsonWithToken = (api) => {
  expect(api.getHeaders().headers).toEqual({ "Content-Type": "application/json", Authorization: "JWT tok" });
};

// every key the server's parser accepts from an owner (annotation_schema/spec.py)
const ALLOWED = {
  schema: ["format", "title", "instructions", "fields", "questions"],
  field: ["name", "title", "type", "source", "primary", "max_display_chars", "span_granularity", "description"],
  question: [
    ...["name", "title", "description", "type", "required", "target", "visible_when", "publishable"],
    ...["options", "layout", "min_selected", "max_selected", "min", "max", "widget", "scale_labels"],
    ...["step", "integer", "rows", "max_chars", "prefill_field", "placeholder"],
    ...["labels", "multiple_labels_per_span", "max_spans"],
  ],
  option: ["code", "label", "description", "hotkey", "colour"],
  condition: ["question", "any_of"],
};

function expectOnlySchemaKeys(schema) {
  const check = (node, kind) => {
    for (const key of Object.keys(node)) expect(ALLOWED[kind]).toContain(key);
  };
  check(schema, "schema");
  schema.fields.forEach((field) => check(field, "field"));
  schema.questions.forEach((question) => {
    check(question, "question");
    [...(question.options || []), ...(question.labels || [])].forEach((option) => check(option, "option"));
    if (question.visible_when) check(question.visible_when, "condition");
  });
}

describe("the builder sends only schema JSON", () => {
  const build = () => {
    const actions = [
      { type: "setDetails", changes: { title: "Keep or drop", instructions: "Read it.", xml: "<View/>" } },
      { type: "addField", column: { key: "text", kinds: ["str"], samples: ["<View>sample</View>"] } },
      { type: "addQuestion" },
      { type: "addQuestion", questionType: "span_labels" },
    ];
    let state = actions.reduce(schemaReducer, emptySchema());
    const [question, spans] = state.questions;
    state = [
      { type: "updateQuestion", id: question.id, changes: { title: "Keep?", label_config: "<View/>" } },
      { type: "updateOption", questionId: question.id, id: question.options[0].id, changes: { label: "Keep", xml: "<View/>" } },
      { type: "updateOption", questionId: question.id, id: question.options[1].id, changes: { label: "Drop" } },
      { type: "updateField", id: state.fields[0].id, changes: { style: "<View/>", _secret: "<View/>" } },
      {
        type: "setCondition",
        questionId: spans.id,
        condition: { question: question.id, any_of: [question.options[1].id], extra: "<View/>" },
      },
    ].reduce(schemaReducer, state);
    return state;
  };

  it("has exactly the keys of the schema format and no XML", () => {
    const body = new ValidateSchemaAPI(toSchema(build())).getBody();
    expect(Object.keys(body)).toEqual(["schema"]);
    expect(Object.keys(body.schema)).toEqual(ALLOWED.schema);
    expectOnlySchemaKeys(body.schema);
    expect(body.schema.format).toBe(1);
    expect(body.schema.questions[1].visible_when).toEqual({ question: "keep", any_of: ["drop"] });
    expect(JSON.stringify(body)).not.toContain("<View");
    expect(JSON.stringify(body)).not.toMatch(/nameTyped|codeTyped|nextId|"id"/);
  });

  it("does so for a loaded preset, whose document is the server's own", () => {
    const state = schemaReducer(emptySchema(), { type: "loadPreset", schema: keepDrop });
    const body = new ValidateSchemaAPI(toSchema(state)).getBody();
    expectOnlySchemaKeys(body.schema);
    expect(body).toEqual({ schema: keepDrop });
  });

  it("sends a pasted tag in a label as the text it is", () => {
    let state = build();
    const [question] = state.questions;
    state = schemaReducer(state, {
      type: "updateOption",
      questionId: question.id,
      id: question.options[0].id,
      changes: { label: "<View>" },
    });
    expect(new ValidateSchemaAPI(toSchema(state)).getBody().schema.questions[0].options[0].label).toBe("<View>");
  });
});

describe("ValidateSchema", () => {
  const api = () => new ValidateSchemaAPI(toSchema(emptySchema()));

  it("posts JSON to the preview route and names no dataset", () => {
    expect(api().method).toBe("POST");
    expect(api().type).toBe(constants.VALIDATE_SCHEMA);
    expect(api().apiEndPoint()).toMatch(/\/projects\/schema\/preview\/$/);
    expectJsonWithToken(api());
  });

  it("uses only the problems of an answer", () => {
    const validate = api();
    validate.processResponse({ label_config: "<View/>", task_data: { f_text: "x" }, problems: [] });
    expect(validate.getPayload()).toEqual([]);
  });

  it("reads a valid answer", () => {
    expect(ValidateSchemaAPI.readResult(200, { label_config: "<View/>", task_data: {}, problems: [] })).toEqual({
      valid: true,
      problems: [],
      more: 0,
      message: "",
    });
  });

  it("reads the problems of a refused schema, which come with a 400", () => {
    const problems = [{ path: "title", code: "too_short", message: "This text must not be empty." }];
    expect(ValidateSchemaAPI.readResult(400, { message: "The questions are not valid.", problems, more: 3 })).toEqual({
      valid: false,
      problems,
      more: 3,
      message: "The questions are not valid.",
    });
  });

  it.each([
    [403, { message: "You do not have enough permissions to access this view!" }, "You do not have enough permissions to access this view!"],
    [413, { message: "The request is too large (at most 64 KB)." }, "The request is too large (at most 64 KB)."],
    [429, { detail: "Request was throttled." }, "Request was throttled."],
    [500, undefined, "The questions could not be checked."],
    [200, { unexpected: true }, "The questions could not be checked."],
    [200, null, "The questions could not be checked."],
  ])("never reads status %s without a list of problems as valid", (status, data, message) => {
    expect(ValidateSchemaAPI.readResult(status, data)).toEqual({ valid: false, problems: [], more: 0, message });
  });
});

describe("GetSchemaPresets", () => {
  it("gets the presets with the access token", () => {
    const api = new GetSchemaPresetsAPI();
    expect(api.method).toBe("GET");
    expect(api.type).toBe(constants.GET_SCHEMA_PRESETS);
    expect(api.apiEndPoint()).toMatch(/\/projects\/schema\/presets\/$/);
    expect(api.getBody()).toBeUndefined();
    expectJsonWithToken(api);
    const rows = [{ id: "web_text_keep_drop", title: "Keep or drop", description: "", schema: keepDrop }];
    api.processResponse(rows);
    expect(api.getPayload()).toBe(rows);
  });
});

describe("GetDatasetColumns", () => {
  it("gets the columns of one dataset with the access token", () => {
    const api = new GetDatasetColumnsAPI(7);
    expect(api.method).toBe("GET");
    expect(api.type).toBe(constants.GET_DATASET_COLUMNS);
    expect(api.apiEndPoint()).toMatch(/\/data\/instances\/7\/columns\/$/);
    expect(api.getBody()).toBeUndefined();
    expectJsonWithToken(api);
    const columns = [{ key: "text", kinds: ["str"], samples: ["a"], present_in: 3 }];
    api.processResponse(columns);
    expect(api.getPayload()).toBe(columns);
  });

  it("keeps a dataset id from a link inside its own path segment", () => {
    expect(new GetDatasetColumnsAPI("7/../../users").apiEndPoint()).toMatch(/\/data\/instances\/7%2F..%2F..%2Fusers\/columns\/$/);
  });
});

describe("a project's schema (card P2-3)", () => {
  const schema = { format: 1, title: "A form", fields: [], questions: [] };

  it.each([
    [DiffProjectSchemaAPI, "/projects/9%2F../schema/diff/", constants.DIFF_PROJECT_SCHEMA],
    [PublishProjectSchemaAPI, "/projects/9%2F../schema/", constants.PUBLISH_PROJECT_SCHEMA],
  ])("sends the draft with the version it was loaded from", (Api, path, type) => {
    const api = new Api("9/..", schema, 4);
    expect(api.method).toBe("POST");
    expect(api.apiEndPoint().endsWith(path)).toBe(true);
    expect(api.getBody()).toEqual({ schema, expected_version: 4 });
    expect(api.type).toBe(type);
    expectJsonWithToken(api);
  });
});
