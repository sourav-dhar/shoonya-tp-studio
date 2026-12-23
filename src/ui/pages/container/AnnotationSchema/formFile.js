/**
 * A form taken from somewhere else (card P2-5): another project's stored schema, or a JSON file. Nothing here judges
 * whether it is a good form: the server does (POST /projects/schema/preview/). A file is hostile input, so nothing is
 * copied key by key into an object and no value is turned into text here.
 */

/** The server takes no request body over this (backend annotation_schema/body.py). */
export const MAX_FORM_BYTES = 64 * 1024;

const NOT_JSON = "This file is not a JSON file.";
// what the request to the server puts around the text of a file
const WRAPPER_BYTES = '{"schema":}'.length;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** `rows` without those the server marked with `mark`, which are counted; a `false` mark is taken off the rest. */
function unmarked(rows, mark, count) {
  if (!Array.isArray(rows)) return rows;
  const kept = [];
  for (const row of rows) {
    if (!isObject(row) || typeof row[mark] !== "boolean") kept.push(row);
    else if (row[mark]) count();
    else {
      // a rest pattern defines own properties, so a key such as "__proto__" stays a key
      const { [mark]: _mark, ...rest } = row;
      kept.push(rest);
    }
  }
  return kept;
}

/**
 * A stored schema as the start of a new form: what the server marked as removed (`retired` questions, `deprecated`
 * options and span labels) is left out, as the server itself reads an owner's draft (annotation_schema/evolution.py).
 * Anything that does not look like a form is passed on for the server to refuse.
 * @returns {{document: *, questions: number, options: number}} with the numbers left out
 */
export function withoutServerMarks(document) {
  const removed = { questions: 0, options: 0 };
  if (!isObject(document) || !Array.isArray(document.questions)) return { document, ...removed };
  const questions = unmarked(document.questions, "retired", () => (removed.questions += 1)).map((question) => {
    if (!isObject(question)) return question;
    let next = question;
    for (const list of ["options", "labels"]) {
      if (!Array.isArray(next[list])) continue;
      next = { ...next, [list]: unmarked(next[list], "deprecated", () => (removed.options += 1)) };
    }
    return next;
  });
  return { document: { ...document, questions }, ...removed };
}

/** The text of a saved form: indented to be read, unless that alone takes its request over the limit. */
export function formFileText(schema) {
  const text = `${JSON.stringify(schema, null, 2)}\n`;
  return new Blob([text]).size > MAX_FORM_BYTES - WRAPPER_BYTES ? JSON.stringify(schema) : text;
}

/** A file name from the form's title: letters (of any script) and digits, joined by hyphens. */
export function formFileName(title) {
  const words = String(title || "").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const name = [...words.join("-")].slice(0, 60).join("");
  return `${name || "form"}.form.json`;
}

const textOf = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

/** `{ok: true, document, text}` for a JSON file within the limit, else `{ok: false, message}`. Never throws. */
export async function readFormFile(file) {
  if (file.size > MAX_FORM_BYTES) {
    return { ok: false, message: "This file is larger than 64 KB, the most a form may be." };
  }
  try {
    const text = (await textOf(file)).replace(/^\uFEFF/, "");
    // what a byte that is not UTF-8 is read as
    if (text.includes("\uFFFD")) return { ok: false, message: "This file is not UTF-8 text." };
    return { ok: true, document: JSON.parse(text), text };
  } catch (error) {
    return { ok: false, message: NOT_JSON };
  }
}
