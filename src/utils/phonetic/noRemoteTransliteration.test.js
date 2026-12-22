/**
 * @jest-environment node
 */
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const SRC = join(__dirname, "..", "..");

const sources = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "lsf-build" ? [] : sources(path);
    return /\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [path] : [];
  });

// What people type stays in the browser: no screen may use the library that sent it to a server for suggestions.
// (utils/privacyGuard.js names the library's logging address in order to block it.)
it("no source file imports the remote transliteration library", () => {
  const found = sources(SRC)
    .filter((path) => /from ["']@ai4bharat\/indic-transliterate["']/.test(readFileSync(path, "utf8")))
    .map((path) => relative(SRC, path));
  expect(found).toEqual([]);
});
