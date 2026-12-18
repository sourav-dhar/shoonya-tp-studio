import fs from "fs";
import path from "path";

// Guards the fixes for the stored-XSS review: these constructs run text as markup or code, and the
// Content-Security-Policy `script-src 'self'` (no unsafe-inline, no unsafe-eval) breaks the last two.
// A new use has to be reviewed on purpose: add it to the allow-list with the reason it cannot take data
// written by another user.

const SRC = __dirname;
const SKIP_DIRS = new Set(["lsf-build", "node_modules"]);

const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(full);
    return /\.(js|jsx)$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [full] : [];
  });

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const files = sourceFiles(SRC).map((file) => ({
  name: path.relative(SRC, file),
  text: stripComments(fs.readFileSync(file, "utf8")),
}));

const uses = (pattern) =>
  files.filter(({ text }) => pattern.test(text)).map(({ name }) => name).sort();

describe("no code or HTML sinks fed by task data", () => {
  it("never renders raw HTML", () => {
    expect(uses(/dangerouslySetInnerHTML/)).toEqual([]);
    expect(uses(/insertAdjacentHTML/)).toEqual([]);
    expect(uses(/document\.write\(/)).toEqual([]);
    expect(uses(/\bouterHTML\s*=/)).toEqual([]);
  });

  it("never uses the react-json-to-html JsonTable (it renders raw HTML)", () => {
    expect(uses(/react-json-to-html/)).toEqual([]);
  });

  it("never evaluates strings as code", () => {
    expect(uses(/\bnew\s+Function\s*\(/)).toEqual([]);
    expect(uses(/(^|[^\w.$])eval\s*\(/)).toEqual([]);
    expect(uses(/set(Timeout|Interval)\s*\(\s*["'`]/)).toEqual([]);
  });

  it("assigns innerHTML only in the reviewed places", () => {
    // Each of these assigns a fixed CSS string (RTL typing) to a <style> element; none takes data.
    expect(uses(/\.innerHTML\s*=/)).toEqual([
      "ui/Layout.js",
      "ui/pages/component/CL-Transcription/SettingsButtonComponent.jsx",
      "ui/pages/component/common/Header.jsx",
      "ui/pages/container/Label-Studio/AllTaskLSF.jsx",
    ]);
  });

  it("opens windows only through openSafeUrl, except for the fixed help link", () => {
    expect(uses(/window\.open\(/)).toEqual([
      "ui/pages/component/common/Header.jsx", // fixed GitHub wiki URL constants
      "utils/safeUrl.js",
    ]);
  });

  it("builds javascript:-capable links from data nowhere", () => {
    expect(uses(/javascript:/i)).toEqual([]);
  });
});
