import fs from "fs";
import path from "path";

// The sinks that turned task data into markup or code (dangerouslySetInnerHTML, innerHTML, new Function, eval,
// javascript: URLs, document.write) are blocked by ESLint rules at "error" level in package.json: the CRA build
// and the CI lint step both fail on them. This test only checks that the rules are still switched on and that
// the vendored Label Studio build stays excluded, so nobody weakens them without a failing test.
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).eslintConfig;

describe("ESLint security rules", () => {
  it.each(["no-eval", "no-implied-eval", "no-new-func", "no-script-url", "react/no-danger"])("%s is an error", (rule) => {
    expect(config.rules[rule]).toBe("error");
  });

  it("restricts innerHTML, outerHTML, insertAdjacentHTML and document.write", () => {
    const [level, ...restrictions] = config.rules["no-restricted-properties"];
    expect(level).toBe("error");
    const names = restrictions.map((r) => (r.object ? `${r.object}.${r.property}` : r.property));
    expect(names).toEqual(
      expect.arrayContaining(["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "document.writeln"])
    );
  });

  it("excludes only the vendored build and the test files", () => {
    expect(config.ignorePatterns).toEqual(["src/ui/pages/container/Label-Studio/lsf-build/**"]);
    expect(config.overrides).toHaveLength(1);
    expect(config.overrides[0].files).toEqual(["**/*.test.js", "**/*.test.jsx"]);
  });
});

describe("react-json-to-html stays out of src", () => {
  // Its JsonTable renders raw HTML; SafeJsonTable replaces it.
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "lsf-build" ? [] : walk(full);
      return /\.(js|jsx)$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [full] : [];
    });
  it("is not imported", () => {
    const users = walk(__dirname).filter((f) => /from ['"]react-json-to-html/.test(fs.readFileSync(f, "utf8")));
    expect(users).toEqual([]);
  });
});
