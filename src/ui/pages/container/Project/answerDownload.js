/**
 * Reads the download of a custom project and says whether the file arrived whole.
 *
 * The server streams the rows, so a failure after the first bytes cannot change the 200. Two things show it:
 * the browser fails to read a body whose transfer was left unfinished, and, if something between here and the server
 * closed the transfer properly, the file does not end with a line or holds fewer rows than the server counted
 * (X-Export-Rows). More rows than counted is fine: tasks can be finished while the file is on its way.
 */

const NEWLINE = 10;
const QUOTE = 34;

const CUT = "The download was cut short, so nothing was saved. Try again.";

/**
 * The rows of a whole file, or null when the file ends in the middle of a line. A CSV cell can hold line breaks
 * between quotes (a quote inside it is doubled), and the first CSV line is the header. In JSONL a line is a row.
 */
export function countRows(bytes, type) {
  const isCsv = type === "CSV";
  let lines = 0;
  let quoted = false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (isCsv && bytes[i] === QUOTE) quoted = !quoted;
    else if (bytes[i] === NEWLINE && !quoted) lines += 1;
  }
  if (!bytes.length || quoted || bytes[bytes.length - 1] !== NEWLINE) return null;
  return isCsv ? lines - 1 : lines;
}

const header = (response, name) => {
  const value = response.headers.get(name);
  return value === null ? null : Number(value);
};

/**
 * `{ blob, name, rows, leftOut: {withoutFinalAnswer, withdrawn, withoutRecord} }` for a whole file, otherwise
 * `{ message, empty }`: `empty` when there is simply no finished task to download (404 with the counts).
 */
export async function readAnswers(api, type, fallbackName) {
  let response;
  try {
    response = await fetch(api.apiEndPoint(), { method: api.method, headers: api.getHeaders().headers });
  } catch (error) {
    return { message: "The server could not be reached. Nothing was saved." };
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    return {
      empty: response.status === 404 && data?.rows === 0,
      message: data?.message || data?.detail || `The download failed (error ${response.status}). Nothing was saved.`,
    };
  }

  let buffer;
  try {
    buffer = await response.arrayBuffer();
  } catch (error) {
    return { message: CUT };
  }
  const rows = countRows(new Uint8Array(buffer), type);
  if (rows === null) return { message: CUT };
  const counted = header(response, "X-Export-Rows");
  if (counted !== null && rows < counted) {
    return {
      message: `The file that arrived holds ${rows} of the ${counted} rows the server counted, so nothing was saved. Try again.`,
    };
  }

  const named = response.headers.get("Content-Disposition")?.match(/filename="(.+)"/);
  return {
    blob: new Blob([buffer], { type: response.headers.get("Content-Type") || "application/octet-stream" }),
    name: named ? named[1] : fallbackName,
    rows,
    leftOut: {
      withoutFinalAnswer: header(response, "X-Export-Without-Final-Answer"),
      withdrawn: header(response, "X-Export-Withdrawn"),
      withoutRecord: header(response, "X-Export-Without-Record"),
    },
  };
}

export function saveFile(blob, name) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", name);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // not at once: some browsers read the address after the click has returned
  setTimeout(() => window.URL.revokeObjectURL(url), 10000);
}
