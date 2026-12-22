/**
 * The rules of mapping, sampling and the body of an import that need no React. The limits and patterns are those of
 * the server (backend `hub/payload.py`, `dataset/document_records.py`); the server checks every one again.
 *
 * Column names come from a stranger's dataset: they are kept in arrays and Maps, never used as keys of a plain object
 * (`__proto__` is a column name too).
 */

/** The most columns a record holds. */
export const MAX_KEPT = 64;
export const MAX_ROWS = 20000;
export const DEFAULT_ROWS = 1000;
export const MAX_FILTERS = 10;
const MAX_NUMBER = Number.MAX_SAFE_INTEGER;
const MAX_EQUALS_LENGTH = 1000;
/** The key the main text is saved under. */
const TEXT_KEY = "text";
const KEY = /^[a-z][a-z0-9_]{0,63}$/;
const WHOLE = /^\d+$/;

const NUMBER_TYPE = /^(u?int(8|16|32|64)|float(16|32|64)|double|half_float|decimal.*)$/;
const TEXT_TYPE = /^((large_)?string|class_label)$/;
const OTHER_SCALAR_TYPE = /^(bool|date(32|64).*|time(32|64).*|timestamp.*|duration.*)$/;

/** One value per row that is not a list, a structure or media. */
export const isScalar = (type) => NUMBER_TYPE.test(type) || TEXT_TYPE.test(type) || OTHER_SCALAR_TYPE.test(type);

const OPS = { number: ["min", "max", "equals"], text: ["len_min", "len_max", "equals"] };

/** The comparisons that fit a column of this type. */
export function filterOps(type) {
  if (NUMBER_TYPE.test(type)) return OPS.number;
  if (TEXT_TYPE.test(type)) return OPS.text;
  return [];
}

/** A key for a column title, as the server makes it (`slug_key`): `Lang Score` -> `lang_score`. */
export function slugKey(name) {
  let text = String(name)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!text) return "col";
  if (!/^[a-z]/.test(text)) text = `c_${text}`;
  return text.slice(0, 64).replace(/_+$/, "") || "col";
}

function free(base, used) {
  let key = base;
  for (let number = 2; used.has(key); number += 1) {
    const suffix = `_${number}`;
    key = base.slice(0, 64 - suffix.length).replace(/_+$/, "") + suffix;
  }
  used.add(key);
  return key;
}

/** The column that probably holds the main text: one called `text`, else the one with the most to read. */
export function suggestText(columns, rows) {
  const texts = columns.filter((column) => /^(large_)?string$/.test(column.type));
  if (texts.some((column) => column.name === TEXT_KEY)) return TEXT_KEY;
  const maps = rows.map((row) => new Map(Object.entries(row)));
  const length = (name) => maps.reduce((total, row) => total + String(row.get(name) ?? "").length, 0);
  let best = "";
  let most = -1;
  texts.forEach(({ name }) => {
    const has = length(name);
    if (has > most) [best, most] = [name, has];
  });
  return best;
}

/** The key a column is saved under: the main text has its own, the others keep what was typed for them. */
export const keyOf = (column, text) => (column.name === text ? TEXT_KEY : column.key);

export const isKept = (column, text) => column.keep || column.name === text;

/** What the mapping and sample steps start with, for the columns and rows of a preview. */
export function initialForm(columns, rows, seed) {
  const text = suggestText(columns, rows);
  // `text` is reserved: a column of that name gets it only while it is the main text
  const used = new Set([TEXT_KEY]);
  // room for the main text, then the scalar columns in their order
  let room = MAX_KEPT - (text ? 1 : 0);
  const mapped = columns.map(({ name, type }) => {
    let keep = name === text;
    if (!keep && isScalar(type) && room > 0) {
      keep = true;
      room -= 1;
    }
    return { name, type, keep, key: free(slugKey(name), used) };
  });
  return {
    columns: mapped,
    text,
    external: "",
    language: "",
    rowCap: String(DEFAULT_ROWS),
    mode: "spread",
    seed: String(seed),
    filters: [],
    exact: true,
    near: false,
  };
}

const typeOf = (form, name) => form.columns.find((column) => column.name === name)?.type || "";

const numberOk = (value) => value.trim() !== "" && Math.abs(Number(value)) <= MAX_NUMBER;

/** Why a filter's value cannot be used, or "". */
function valueProblem(form, { column, op, value }) {
  if (op === "len_min" || op === "len_max") {
    return WHOLE.test(value.trim()) && Number(value) <= MAX_NUMBER ? "" : "Give a whole number of characters.";
  }
  if (op !== "equals" || NUMBER_TYPE.test(typeOf(form, column))) return numberOk(value) ? "" : "Give a number.";
  if (!value) return "Give the value to look for.";
  return Array.from(value).length <= MAX_EQUALS_LENGTH ? "" : "At most 1,000 characters.";
}

/**
 * What must change before the import can start: a Map from the control's id to what is wrong with it, in the order the
 * controls stand on the page.
 */
export function problemsOf(form) {
  const problems = new Map();
  if (!form.text) problems.set("hub-text", "Choose the column that holds the main text.");
  if (!form.language) problems.set("hub-language", "Choose the language of the records.");
  const kept = form.columns.filter((column) => isKept(column, form.text));
  if (kept.length > MAX_KEPT) {
    problems.set("hub-keep-0", `Keep at most ${MAX_KEPT} columns: ${kept.length} are kept now.`);
  }
  const used = new Set();
  form.columns.forEach((column, at) => {
    if (!isKept(column, form.text) || column.name === form.text) return;
    const key = column.key;
    if (!KEY.test(key)) {
      problems.set(`hub-key-${at}`, "A small letter first, then small letters, digits and _ (at most 64).");
    } else if (key === TEXT_KEY) {
      problems.set(`hub-key-${at}`, "The key text is for the main text.");
    } else if (used.has(key)) {
      problems.set(`hub-key-${at}`, "Another column has this key.");
    }
    used.add(key);
  });
  const rows = Number(form.rowCap);
  if (!WHOLE.test(form.rowCap) || rows < 1 || rows > MAX_ROWS) {
    problems.set("hub-rows", "Give a whole number from 1 to 20,000.");
  }
  if (form.mode !== "head" && (!WHOLE.test(form.seed) || Number(form.seed) > MAX_NUMBER)) {
    problems.set("hub-seed", `Give a whole number from 0 to ${MAX_NUMBER}.`);
  }
  form.filters.forEach((filter) => {
    if (!filter.column || !filter.op) {
      problems.set(`hub-filter-${filter.id}-column`, "Choose a column, or remove the filter.");
      return;
    }
    const problem = valueProblem(form, filter);
    if (problem) problems.set(`hub-filter-${filter.id}-value`, problem);
  });
  return problems;
}

function filterBody(form, { column, op, value }) {
  const text = op === "equals" && !NUMBER_TYPE.test(typeOf(form, column));
  return { column, op, value: text ? value : Number(value) };
}

/** The body of POST /hub/imports/ for a form without problems, pinned to what was previewed. */
export function importBody(form, { datasetId, job }) {
  return {
    dataset_instance_id: Number(datasetId),
    kind: "import",
    repo_id: job.repo_id,
    revision: job.revision_sha,
    config: job.config,
    split: job.split,
    mapping: {
      // `fromEntries` makes `__proto__` a key of its own; assigning it would not
      columns: Object.fromEntries(
        form.columns.filter((column) => isKept(column, form.text)).map((column) => [column.name, keyOf(column, form.text)])
      ),
      text_column: form.text,
      language: form.language,
      ...(form.external && { external_id_column: form.external }),
    },
    options: {
      row_cap: Number(form.rowCap),
      mode: form.mode,
      // the first rows need no seed
      ...(form.mode !== "head" && { seed: Number(form.seed) }),
      filters: form.filters.map((filter) => filterBody(form, filter)),
      dedupe: { exact: form.exact, near: form.near },
      license_acknowledged: true,
    },
  };
}
