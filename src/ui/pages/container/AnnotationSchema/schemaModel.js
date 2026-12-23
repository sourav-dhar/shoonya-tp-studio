/**
 * The form builder's data model (card P2-1a): a pure reducer over the schema document of format 1, as the server
 * reads it (backend projects/annotation_schema/spec.py). The server's problems are the authority: nothing here
 * judges what an owner typed.
 *
 * The state is that document with three additions, none of which `toSchema` sends:
 *  - every field, question and option has an `id` (a stable row key);
 *  - references (`target`, `prefill_field`, `suggestion_field`, `suggestion_score_field`, `visible_when`) hold ids,
 *    so a rename cannot break or mix them up;
 *  - `nameTyped` / `codeTyped`: until the owner types a name or code, it follows the title or label.
 * A question whose type changes keeps what the old type had (only `toSchema` leaves it out), so changing back loses
 * nothing. A reference is dropped only when its row is removed. Anything else the server would refuse (say a condition
 * whose source was moved below it, or is no longer a choice question) stays, so that its problem appears beside it.
 *
 * A form that is already in use has removed questions and options, which cannot be put back (card P2-3). Their names
 * and codes (`reserved`, given when the form is loaded) are not suggested for new rows. Once it has annotations
 * (`locked`), answers are stored under the names and codes of the rows it has: removing one and adding another in the
 * same draft must not hand them over, so those are not suggested either. An option's code is still suggested for the
 * same label: that is the same answer again.
 */

const HOTKEYS = "abcdefghijklmnopqrstvwxyz0123456789".split(""); // no "u": Label Studio uses it
const NAME_MAX = 40;
const CHOICE_TYPES = ["single_choice", "multi_choice"];
/** The types whose `min` and `max` are limits of their own: a rating's scale and a number's range. */
const NUMERIC_TYPES = ["rating", "number"];
/** The fields a suggested answer and its score are read from (card P8-1). */
const SUGGESTION_KEYS = ["suggestion_field", "suggestion_score_field"];
/** The keys of a question that name a field of the form. */
const FIELD_REFERENCES = ["target", "prefill_field", ...SUGGESTION_KEYS];
/** The keys each question type may have (spec.py, _TYPE_KEYS): the server refuses another type's keys. */
const TYPE_KEYS = {
  single_choice: ["options", "layout", ...SUGGESTION_KEYS],
  multi_choice: ["options", "min_selected", "max_selected", ...SUGGESTION_KEYS],
  rating: ["min", "max", "widget", "scale_labels", ...SUGGESTION_KEYS],
  number: ["min", "max", "step", "integer"],
  text: ["rows", "max_chars", "prefill_field", "placeholder"],
  span_labels: ["labels", "multiple_labels_per_span", "max_spans"],
};
const FEWEST_OPTIONS = { single_choice: 2, multi_choice: 1, span_labels: 1 };

const TOP_KEYS = ["title", "instructions"];
const FIELD_KEYS = ["name", "title", "type", "source", "primary", "max_display_chars", "span_granularity", "description"];
const QUESTION_KEYS = ["name", "title", "description", "type", "required", "target", "visible_when", "publishable"];
const OPTION_KEYS = ["code", "label", "description", "hotkey", "colour"];
const WORDS_LABEL_STUDIO_READS_AS_SWITCHES = ["true", "false"];

export function emptySchema() {
  return { nextId: 1, title: "", instructions: "", fields: [], questions: [] };
}

/**
 * A code (or name) from a Latin-script label, "" when the owner has to type one: a letter or digit outside a-z, 0-9
 * (Bengali, Chakma...), a digit first, or a word the server refuses.
 */
export function suggestCode(label) {
  const plain = String(label || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "");
  if (/[\p{L}\p{M}\p{N}]/u.test(plain.replace(/[a-z0-9]/g, ""))) return "";
  const code = plain
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+/, "")
    .slice(0, NAME_MAX)
    .replace(/_+$/, "");
  if (!/^[a-z]/.test(code) || WORDS_LABEL_STUDIO_READS_AS_SWITCHES.includes(code)) return "";
  return code;
}

const optionsKey = (question) => (question.type === "span_labels" ? "labels" : "options");
/** The options or span labels, under whichever key the question's type (now or before) put them. */
const optionsOf = (question) => question.options || question.labels || [];

/** The keys no option in the form has. Works on the state and on a schema document. */
export function freeHotkeys(schema) {
  const used = new Set();
  for (const question of schema.questions) {
    if (!FEWEST_OPTIONS[question.type]) continue; // options kept from an earlier type are not in the form
    for (const option of optionsOf(question)) used.add(option.hotkey);
  }
  return HOTKEYS.filter((key) => !used.has(key));
}

/** The questions a condition of `questionId` may name: earlier, unconditional choice questions. */
export function conditionSources(state, questionId) {
  const index = state.questions.findIndex((q) => q.id === questionId);
  return state.questions
    .slice(0, Math.max(index, 0))
    .filter((q) => CHOICE_TYPES.includes(q.type) && !q.visible_when);
}

/** The server's problems (`{path, code, message}`) as a Map from path to its messages. */
export function problemsByPath(problems) {
  const byPath = new Map();
  for (const { path, message } of problems || []) byPath.set(path, [...(byPath.get(path) || []), message]);
  return byPath;
}

// ---- rows ----

function numbered(prefix, taken) {
  let n = 1;
  while (taken.has(`${prefix}_${n}`)) n += 1;
  return `${prefix}_${n}`;
}

function unique(base, taken) {
  let name = base;
  for (let n = 2; taken.has(name); n += 1) name = `${base.slice(0, NAME_MAX - `_${n}`.length)}_${n}`;
  return name;
}

/** The name of a row whose owner has not typed one. `prefix` is "field" or "question". */
function autoName(rows, row, prefix, reserved = []) {
  const taken = new Set([...rows.filter((other) => other.id !== row.id).map((other) => other.name), ...reserved]);
  const suggestion = suggestCode(row.title);
  return suggestion ? unique(suggestion, taken) : numbered(prefix, taken);
}

/** `changes` without the row's own bookkeeping; a key set to undefined is removed. */
function merge(row, changes, allowed) {
  const next = { ...row };
  for (const key of Object.keys(changes)) {
    if (!allowed.includes(key)) continue;
    if (changes[key] === undefined) delete next[key];
    else next[key] = changes[key];
  }
  return next;
}

function updateNamed(rows, id, changes, allowed, prefix, reserved) {
  return rows.map((row) => {
    if (row.id !== id) return row;
    const next = merge(row, changes, allowed);
    if ("name" in changes) next.nameTyped = Boolean(changes.name);
    else if ("title" in changes && !next.nameTyped) next.name = autoName(rows, next, prefix, reserved);
    return next;
  });
}

function move(rows, id, by) {
  const from = rows.findIndex((row) => row.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const without = (row, key) => {
  const next = { ...row };
  delete next[key];
  return next;
};

/** A score is the score of a suggestion: the server refuses one alone. */
const withoutLoneScore = (question) =>
  question.suggestion_score_field !== undefined && question.suggestion_field === undefined
    ? without(question, "suggestion_score_field")
    : question;

function idMaker(state) {
  let { nextId } = state;
  const make = () => `r${nextId++}`;
  make.next = () => nextId;
  return make;
}

const blankOption = (makeId) => ({ id: makeId(), code: "", label: "" });

/**
 * `question` as a question of `type`. Option rows move to the key the type uses, with their ids. The limits of a rating
 * and of a number share their keys but not their meaning: each keeps its own (`limits`, not sent) and gets them back.
 */
function asType(question, type, makeId) {
  let next = { ...question, type };
  if (type !== question.type) {
    if (NUMERIC_TYPES.includes(question.type)) {
      next.limits = { ...question.limits, [question.type]: pick(question, ["min", "max"]) };
    }
    if (NUMERIC_TYPES.includes(type)) next = { ...without(without(next, "min"), "max"), ...next.limits?.[type] };
  }
  const fewest = FEWEST_OPTIONS[type];
  if (fewest) {
    const rows = [...optionsOf(question)];
    while (rows.length < fewest) rows.push(blankOption(makeId));
    delete next.options;
    delete next.labels;
    next[optionsKey(next)] = rows;
  }
  return next;
}

function mapQuestion(state, id, change) {
  return { ...state, questions: state.questions.map((q) => (q.id === id ? change(q) : q)) };
}

const mapOptions = (state, questionId, change) =>
  mapQuestion(state, questionId, (q) => {
    const key = optionsKey(q);
    return q[key] ? { ...q, [key]: change(q[key], q) } : q;
  });

// ---- reading a stored document ----

/** Only the keys of the format, without nulls. */
function pick(node, keys) {
  const out = {};
  for (const key of keys) {
    if (node[key] !== undefined && node[key] !== null) out[key] = node[key];
  }
  return out;
}

/** Whether answers already given under `code` would count for an option of `question` with this label. */
export function takesOldCode(question, code, label) {
  if (question.reservedCodes?.includes(code)) return true;
  return Boolean(question.keptCodes?.has(code)) && question.keptCodes.get(code) !== String(label).toLowerCase();
}

/** A preset (or any document the server has accepted) as a state. The server's marks are not read. */
function load(state, schema, reserved, locked) {
  const makeId = idMaker(state);
  const fieldIds = new Map();
  const fields = schema.fields.map((field) => {
    const row = { ...pick(field, FIELD_KEYS), id: makeId(), nameTyped: true };
    fieldIds.set(row.name, row.id);
    return row;
  });
  const sources = new Map();
  const questions = schema.questions.map((question) => {
    const row = { ...pick(question, [...QUESTION_KEYS, ...TYPE_KEYS[question.type]]), id: makeId(), nameTyped: true };
    for (const key of FIELD_REFERENCES) {
      if (row[key] === undefined) continue;
      if (fieldIds.has(row[key])) row[key] = fieldIds.get(row[key]);
      else delete row[key];
    }
    const list = optionsKey(row);
    const codeIds = new Map();
    if (row[list]) {
      row[list] = row[list].map((option) => {
        const item = { ...pick(option, OPTION_KEYS), id: makeId(), codeTyped: true };
        codeIds.set(item.code, item.id);
        return item;
      });
    }
    if (row.visible_when) {
      const source = sources.get(row.visible_when.question);
      if (source) {
        const anyOf = row.visible_when.any_of.map((code) => source.codeIds.get(code)).filter(Boolean);
        row.visible_when = { question: source.id, any_of: anyOf };
        // removing it can be taken back: a running project's question is given no other condition
        if (locked) row.keptCondition = row.visible_when;
      } else delete row.visible_when;
    }
    sources.set(row.name, { id: row.id, codeIds });
    const codes = reserved?.codes?.[row.name];
    if (codes) row.reservedCodes = codes;
    if (locked) row.keptCodes = new Map((row[list] || []).map((o) => [o.code, String(o.label).toLowerCase()]));
    // answers are compared with what was shown: how this column is read is fixed (evolution.py)
    if (locked && row.suggestion_field !== undefined) row.keptSuggestion = true;
    return row;
  });
  const names = [...(reserved?.questions || []), ...(locked ? questions.map((q) => q.name) : [])];
  return {
    nextId: makeId.next(),
    title: schema.title || "",
    instructions: schema.instructions || "",
    fields,
    questions,
    ...(names.length ? { reservedNames: names } : {}),
  };
}

// ---- the reducer ----

export function schemaReducer(state, action) {
  switch (action.type) {
    case "loadPreset":
      return load(state, action.schema, action.reserved, action.locked);

    case "setDetails":
      return merge(state, action.changes, TOP_KEYS);

    case "addField": {
      const makeId = idMaker(state);
      const { column } = action;
      const row = { id: makeId(), title: "", type: "text" };
      if (column) {
        const names = new Set(state.fields.map((f) => f.name));
        row.name = unique(column.key.slice(0, NAME_MAX), names);
        row.nameTyped = true;
        row.title = column.key;
        row.source = column.key;
        if (!(column.kinds || []).includes("str")) row.type = "metadata";
      } else {
        row.name = autoName(state.fields, row, "field");
      }
      return { ...state, nextId: makeId.next(), fields: [...state.fields, row] };
    }

    case "updateField": {
      let fields = updateNamed(state.fields, action.id, action.changes, FIELD_KEYS, "field");
      if (action.changes.primary) fields = fields.map((f) => (f.id === action.id ? f : without(f, "primary")));
      return { ...state, fields };
    }

    case "moveField":
      return { ...state, fields: move(state.fields, action.id, action.by) };

    case "removeField":
      return {
        ...state,
        fields: state.fields.filter((f) => f.id !== action.id),
        questions: state.questions.map((q) => {
          let next = q;
          for (const key of FIELD_REFERENCES) {
            if (next[key] === action.id) next = without(next, key);
          }
          return withoutLoneScore(next);
        }),
      };

    case "addQuestion": {
      const makeId = idMaker(state);
      const row = asType({ id: makeId(), title: "" }, action.questionType || "single_choice", makeId);
      row.name = autoName(state.questions, row, "question", state.reservedNames);
      return { ...state, nextId: makeId.next(), questions: [...state.questions, row] };
    }

    case "updateQuestion": {
      const question = state.questions.find((q) => q.id === action.id);
      if (!question) return state;
      // the type changes through setQuestionType, the options through their own actions, conditions through setCondition
      const allowed = [...QUESTION_KEYS, ...TYPE_KEYS[question.type]].filter(
        (key) => !["type", "visible_when", "options", "labels"].includes(key),
      );
      const questions = updateNamed(state.questions, action.id, action.changes, allowed, "question", state.reservedNames);
      return { ...state, questions: questions.map(withoutLoneScore) };
    }

    case "setQuestionType": {
      const makeId = idMaker(state);
      const next = mapQuestion(state, action.id, (q) => asType(q, action.questionType, makeId));
      return { ...next, nextId: makeId.next() };
    }

    case "moveQuestion":
      return { ...state, questions: move(state.questions, action.id, action.by) };

    case "removeQuestion":
      return {
        ...state,
        questions: state.questions
          .filter((q) => q.id !== action.id)
          .map((q) => (q.visible_when?.question === action.id ? without(q, "visible_when") : q)),
      };

    case "addOption": {
      const makeId = idMaker(state);
      const next = mapOptions(state, action.questionId, (options) => [...options, blankOption(makeId)]);
      return { ...next, nextId: makeId.next() };
    }

    case "updateOption": {
      const free = freeHotkeys(state);
      return mapOptions(state, action.questionId, (options, question) =>
        options.map((option) => {
          if (option.id !== action.id) return option;
          let { changes } = action;
          const { hotkey } = changes;
          if (hotkey && hotkey !== option.hotkey && !free.includes(hotkey)) changes = without(changes, "hotkey");
          const next = merge(option, changes, OPTION_KEYS);
          if ("code" in changes) next.codeTyped = Boolean(changes.code);
          else if ("label" in changes && !next.codeTyped) {
            const code = suggestCode(next.label);
            const old = new Set([...(question.reservedCodes || []), ...(question.keptCodes?.keys() || [])]);
            next.code = code && takesOldCode(question, code, next.label) ? unique(code, old) : code;
          }
          return next;
        }),
      );
    }

    case "moveOption":
      return mapOptions(state, action.questionId, (options) => move(options, action.id, action.by));

    case "removeOption": {
      const next = mapOptions(state, action.questionId, (options) => options.filter((o) => o.id !== action.id));
      return {
        ...next,
        questions: next.questions.map((q) => {
          if (!q.visible_when || q.visible_when.question !== action.questionId) return q;
          const anyOf = q.visible_when.any_of.filter((id) => id !== action.id);
          return { ...q, visible_when: { ...q.visible_when, any_of: anyOf } };
        }),
      };
    }

    case "setCondition": {
      const { condition } = action;
      if (!condition) return mapQuestion(state, action.questionId, (q) => without(q, "visible_when"));
      // a new source must be allowed; the one already named stays editable after a move or a type change
      const current = state.questions.find((q) => q.id === action.questionId)?.visible_when?.question;
      const candidates =
        condition.question === current ? state.questions : conditionSources(state, action.questionId);
      const source = candidates.find((q) => q.id === condition.question);
      if (!source) return state;
      const ids = new Set(optionsOf(source).map((o) => o.id));
      const anyOf = [...new Set(condition.any_of)].filter((id) => ids.has(id));
      return mapQuestion(state, action.questionId, (q) => ({
        ...q,
        visible_when: { question: source.id, any_of: anyOf },
      }));
    }

    default:
      return state;
  }
}

// ---- the document that is sent ----

/** The keys of `row` that have a value. `always` are sent even when empty: the server reports them in place. */
function filled(row, keys, always) {
  const out = {};
  for (const key of keys) {
    const value = row[key];
    if (always.includes(key)) out[key] = value === undefined ? "" : value;
    else if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

/** The scale labels the form has inputs for: inside the scale, none for stars. */
function scaleLabels(question) {
  const { scale_labels: labels, widget } = question;
  const { min = 1, max = 5 } = filled(question, ["min", "max"], []);
  const shown = Object.entries(labels || {}).filter(
    ([level, text]) => /^\d+$/.test(level) && Number(level) >= min && Number(level) <= max && text,
  );
  return widget !== "stars" && shown.length ? Object.fromEntries(shown) : undefined;
}

function fieldJson(field) {
  const out = filled(field, FIELD_KEYS, ["name", "title", "type"]);
  if (out.type === "metadata") {
    delete out.primary;
    delete out.span_granularity;
  }
  return out;
}

/**
 * The state as a schema of format 1: only keys of the format, one row for each row of the state in the same order
 * (so a problem path such as `questions[1].options[0].code` points at the same row here).
 */
export function toSchema(state) {
  const fieldNames = new Map(state.fields.map((f) => [f.id, f.name]));
  const byId = new Map(state.questions.map((q) => [q.id, q]));
  const questions = state.questions.map((question) => {
    const row = { ...question, scale_labels: scaleLabels(question) };
    for (const key of FIELD_REFERENCES) row[key] = fieldNames.get(question[key]);
    if (question.visible_when) {
      const source = byId.get(question.visible_when.question);
      const codes = new Map(optionsOf(source).map((o) => [o.id, o.code]));
      row.visible_when = { question: source.name, any_of: question.visible_when.any_of.map((id) => codes.get(id)) };
    }
    const list = optionsKey(question);
    if (row[list]) row[list] = row[list].map((o) => filled(o, OPTION_KEYS, ["code", "label"]));
    return filled(row, [...QUESTION_KEYS, ...TYPE_KEYS[question.type]], ["name", "title", "type"]);
  });
  return {
    format: 1,
    ...filled(state, TOP_KEYS, ["title"]),
    fields: state.fields.map(fieldJson),
    questions,
  };
}
