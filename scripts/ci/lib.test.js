const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRefSpec, trailerValues, parseRenames } = require("./lib");

test("a ref spec splits at the first colon", () => {
  assert.deepEqual(parseRefSpec("origin/master:docs/handoff/test-baseline.json"), {
    ref: "origin/master",
    path: "docs/handoff/test-baseline.json",
  });
  assert.deepEqual(parseRefSpec("docs/handoff/test-baseline.json"), {
    ref: null,
    path: "docs/handoff/test-baseline.json",
  });
});

test("trailers are read from every commit body", () => {
  assert.deepEqual(
    trailerValues(["ci: a\n\nTest-count-decrease: D1 removes the page", "fix: b"], "Test-count-decrease"),
    ["D1 removes the page"]
  );
});

test("renames are read from name-status output", () => {
  assert.deepEqual(parseRenames("R100\tsrc/old/A.jsx\tsrc/new/A.jsx\nM\tsrc/b.js\n"), {
    "src/new/A.jsx": "src/old/A.jsx",
  });
});
