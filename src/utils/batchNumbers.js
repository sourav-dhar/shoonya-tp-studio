// Parses the "Enter Batch Number" field of the project-creation form: digits, commas and ranges
// ("1,2,5-8" gives [1, 2, 5, 6, 7, 8]). It used to be `new Function("return [" + text + "]")()`, which
// runs whatever is typed and needs 'unsafe-eval' in the Content-Security-Policy.
//
// Returns an array of numbers, [] for empty input, or null when the text is anything else.

// Largest list a field may expand to (a range like 1-999999999 must not freeze the tab).
export const MAX_BATCH_NUMBERS = 10000;

const TOKEN = /^(\d{1,15})(?:\s*-\s*(\d{1,15}))?$/;

export const parseBatchNumbers = (input) => {
  if (Array.isArray(input) && input.length === 0) return [];
  if (typeof input === "number") input = String(input);
  if (typeof input !== "string") return null;

  const trimmed = input.trim();
  if (trimmed === "") return [];
  // One trailing comma is fine ("1,2,"): people type the next number after it.
  const text = trimmed.replace(/,\s*$/, "");
  if (text === "") return null;

  const out = [];
  for (const rawToken of text.split(",")) {
    const match = TOKEN.exec(rawToken.trim());
    if (!match) return null;
    const first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last < first) return null;
    if (out.length + (last - first + 1) > MAX_BATCH_NUMBERS) return null;
    for (let n = first; n <= last; n++) out.push(n);
  }
  return out;
};
