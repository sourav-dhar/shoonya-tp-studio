const test = require("node:test");
const assert = require("node:assert/strict");
const { flakyTests, splitOwned } = require("./flaky");

const report = (suites) => ({ config: { rootDir: "/r/e2e" }, suites });

test("a test whose status is flaky is listed", () => {
  const r = report([
    {
      file: "a.spec.js",
      specs: [{ title: "t1", tests: [{ projectName: "desktop", status: "flaky" }] }],
    },
  ]);
  assert.deepEqual(flakyTests(r), [{ file: "a.spec.js", title: "t1", project: "desktop" }]);
});

test("expected, unexpected and skipped tests are not listed", () => {
  const r = report([
    {
      file: "a.spec.js",
      specs: [
        {
          title: "t1",
          tests: [
            { projectName: "desktop", status: "expected" },
            { projectName: "desktop", status: "unexpected" },
            { projectName: "mobile", status: "skipped" },
          ],
        },
      ],
    },
  ]);
  assert.deepEqual(flakyTests(r), []);
});

test("nested describe blocks are searched", () => {
  const r = report([
    {
      title: "a.spec.js",
      file: "a.spec.js",
      specs: [],
      suites: [
        {
          title: "outer",
          file: "a.spec.js",
          specs: [{ title: "t2", tests: [{ projectName: "mobile", status: "flaky" }] }],
        },
      ],
    },
  ]);
  assert.deepEqual(flakyTests(r), [{ file: "a.spec.js", title: "outer > t2", project: "mobile" }]);
});

test("flaky tests in specs the branch changed are owned", () => {
  const a = { file: "a.spec.js", title: "t", project: "desktop" };
  const b = { file: "b.spec.js", title: "u", project: "mobile" };
  assert.deepEqual(splitOwned([a, b], ["e2e/a.spec.js", "src/x.js"]), { owned: [a], foreign: [b] });
});
