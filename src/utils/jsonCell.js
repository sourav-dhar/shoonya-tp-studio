/** A JSON column of a data table as one line: quotes read as quotes, and a line break stays visible as \n. */
export default function jsonCell(value) {
  return JSON.stringify(value).replace(/\\(["\\])/g, "$1");
}
