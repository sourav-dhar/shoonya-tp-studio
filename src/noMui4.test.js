import fs from "fs";
import path from "path";

// MUI 4 (@material-ui/*) is gone from the app (3a-2a): one theme system, MUI 5. Its stylesheets have global class
// names (MuiSvgIcon-root ...) and restyle MUI 5 components while any MUI 4 component is mounted (DECISIONS P-143), so
// no new import may creep back. Two files are allowed until phases 4-5 and the card that deletes dead code:
// TranscriptionRightPanel.jsx (MUI 4 icons on the CL-transcription route) and DragAndDrop.jsx (dead, imports
// material-ui-dropzone, which needs @material-ui/core).
const ALLOWED_MUI4 = ["ui/pages/container/CL-Transcription/TranscriptionRightPanel.jsx"];
const ALLOWED_DROPZONE = ["ui/pages/component/common/DragAndDrop.jsx"];

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "lsf-build" || entry.name === "node_modules" ? [] : walk(full);
    return /\.(jsx?|tsx?)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });

// Comments are dropped first, so a commented-out import does not count (several files still hold one).
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const importsOf = (pattern) =>
  walk(__dirname)
    .filter((file) => pattern.test(code(fs.readFileSync(file, "utf8"))))
    .map((file) => path.relative(__dirname, file).split(path.sep).join("/"));

describe("MUI 4", () => {
  it("@material-ui/* is imported only by the CL-transcription icons", () => {
    expect(importsOf(/(?:from\s*|import\s*|require\(\s*|import\(\s*|jest\.mock\(\s*)["']@material-ui\//)).toEqual(ALLOWED_MUI4);
  });

  it("material-ui-dropzone is imported only by the dead DragAndDrop component", () => {
    expect(importsOf(/(?:from\s*|import\s*|require\(\s*|import\(\s*|jest\.mock\(\s*)["']material-ui-dropzone["']/)).toEqual(
      ALLOWED_DROPZONE
    );
  });

  it("the legacy theme and provider are gone", () => {
    expect(fs.existsSync(path.join(__dirname, "ui/theme/legacyTheme.js"))).toBe(false);
    expect(importsOf(/LegacyThemeProvider|createLegacyTheme/)).toEqual([]);
  });
});
