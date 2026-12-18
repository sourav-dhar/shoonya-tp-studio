const test = require("node:test");
const assert = require("node:assert/strict");
const {
  jestCounts,
  playwrightCounts,
  playwrightSkipped,
  countRegressions,
  skipGrowth,
  countMismatches,
} = require("./test-counts");

test("jest totals and skipped come from the JSON report", () => {
  assert.deepEqual(jestCounts({ numTotalTests: 522, numPendingTests: 1, numTodoTests: 2 }), {
    total: 522,
    skipped: 3,
  });
});

test("playwright tests are counted per project through nested suites", () => {
  const report = {
    suites: [
      {
        file: "a.spec.js",
        specs: [{ tests: [{ projectName: "desktop" }, { projectName: "mobile" }] }],
        suites: [{ specs: [{ tests: [{ projectName: "desktop" }] }] }],
      },
      { file: "b.spec.js", specs: [{ tests: [{ projectName: "csp" }] }] },
    ],
  };
  assert.deepEqual(playwrightCounts(report), { desktop: 2, mobile: 1, csp: 1 });
});

test("only skipped results count as skipped", () => {
  const status = (s) => ({ projectName: "mobile", status: s });
  const report = {
    suites: [
      {
        file: "a.spec.js",
        specs: [{ tests: [status("expected"), status("skipped"), status("flaky"), status("skipped")] }],
      },
    ],
  };
  assert.deepEqual(playwrightSkipped(report), { mobile: 2 });
});

test("fewer jest tests is a regression", () => {
  assert.deepEqual(countRegressions({ jest: 522 }, { jest: 521 }), ["jest: 522 -> 521"]);
});

test("a project with fewer tests is a regression", () => {
  assert.deepEqual(
    countRegressions({ playwright: { desktop: 82, mobile: 61 } }, { playwright: { desktop: 81, mobile: 61 } }),
    ["playwright desktop: 82 -> 81"]
  );
});

test("kinds and projects not measured are not compared", () => {
  assert.deepEqual(
    countRegressions({ jest: 522, playwright: { desktop: 82, real: 10 } }, { playwright: { desktop: 83 } }),
    []
  );
});

test("more skipped tests is a regression of its own", () => {
  assert.deepEqual(
    skipGrowth({ skipped: { playwright: { mobile: 30 } } }, { skipped: { playwright: { mobile: 31 } } }),
    ["skipped playwright mobile: 30 -> 31"]
  );
});

test("the committed counts must equal the measured ones", () => {
  assert.deepEqual(
    countMismatches(
      { jest: 522, playwright: { desktop: 82 } },
      { jest: 525, playwright: { desktop: 82, "voice-desktop": 4 } }
    ),
    ["jest: committed 522, measured 525", "playwright voice-desktop: committed none, measured 4"]
  );
});

const { withProjects } = require("./test-counts");

test("a listed project with no tests counts as 0 and is a regression", () => {
  const actual = withProjects({ playwright: { desktop: 82 } }, ["desktop", "csp"]);
  assert.deepEqual(actual.playwright, { desktop: 82, csp: 0 });
  assert.deepEqual(countRegressions({ playwright: { desktop: 82, csp: 30 } }, actual), ["playwright csp: 30 -> 0"]);
  assert.deepEqual(countMismatches({ playwright: { desktop: 82, csp: 30 } }, actual), [
    "playwright csp: committed 30, measured 0",
  ]);
});

test("listed projects are also seeded in the skipped counts when those were measured", () => {
  const actual = withProjects({ playwright: { desktop: 82 }, skipped: { playwright: { desktop: 1 } } }, ["desktop", "csp"]);
  assert.deepEqual(actual.skipped.playwright, { desktop: 1, csp: 0 });
});

test("kinds that were not measured are not invented by the project list", () => {
  assert.deepEqual(withProjects({ jest: 5 }, ["desktop"]), { jest: 5 });
});
