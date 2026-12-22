const test = require("node:test");
const assert = require("node:assert/strict");
const { summarize, compareLint, baselineGrowth, baselineFile, totals } = require("./compare");

const c = (e, w, s) => ({ errors: e, warnings: w, suppressed: s });
const f = (files) => ({ files });

test("summarize keeps files with problems, counts per rule and counts only security suppressions", () => {
  const results = [
    {
      filePath: "/r/src/a.js",
      messages: [
        { ruleId: "no-unused-vars", severity: 1 },
        { ruleId: "no-unused-vars", severity: 1 },
        { ruleId: "eqeqeq", severity: 2 },
      ],
      suppressedMessages: [{ ruleId: "no-restricted-properties" }, { ruleId: "react-hooks/exhaustive-deps" }],
    },
    { filePath: "/r/src/clean.js", messages: [], suppressedMessages: [] },
    { filePath: "/r/src/bad.js", messages: [{ ruleId: null, severity: 2, fatal: true }], suppressedMessages: [] },
  ];
  assert.deepEqual(
    summarize(results, "/r"),
    f({
      "src/a.js": {
        eqeqeq: c(1, 0, 0),
        "no-restricted-properties": c(0, 0, 1),
        "no-unused-vars": c(0, 2, 0),
      },
      "src/bad.js": { "(parse)": c(1, 0, 0) },
    })
  );
});

test("a problem in a file that had none fails", () => {
  const r = compareLint(f({}), f({ "src/new.js": { "no-unused-vars": c(0, 1, 0) } }));
  assert.deepEqual(r.failures, ["src/new.js: no-unused-vars warnings 0 -> 1"]);
});

test("a file may not gain problems of one rule while losing another", () => {
  const r = compareLint(
    f({ "src/a.js": { eqeqeq: c(0, 2, 0) } }),
    f({ "src/a.js": { eqeqeq: c(0, 1, 0), "no-unused-vars": c(0, 1, 0) } })
  );
  assert.deepEqual(r, {
    failures: ["src/a.js: no-unused-vars warnings 0 -> 1"],
    improvements: ["src/a.js: eqeqeq warnings 2 -> 1"],
  });
});

test("a warning turned into an error is a regression", () => {
  const r = compareLint(f({ "src/a.js": { r: c(0, 1, 0) } }), f({ "src/a.js": { r: c(1, 0, 0) } }));
  assert.deepEqual(r.failures, ["src/a.js: r errors 0 -> 1"]);
  assert.deepEqual(r.improvements, ["src/a.js: r warnings 1 -> 0"]);
});

test("fewer problems or a deleted file is an improvement", () => {
  const r = compareLint(
    f({ "src/a.js": { r: c(0, 5, 0) }, "src/gone.js": { r: c(0, 2, 0) } }),
    f({ "src/a.js": { r: c(0, 3, 0) } })
  );
  assert.deepEqual(r, {
    failures: [],
    improvements: ["src/a.js: r warnings 5 -> 3", "src/gone.js: r warnings 2 -> 0"],
  });
});

test("a new eslint-disable of a security rule fails", () => {
  const r = compareLint(
    f({ "src/Header.jsx": { "no-restricted-properties": c(0, 0, 2) } }),
    f({ "src/Header.jsx": { "no-restricted-properties": c(0, 0, 3) } })
  );
  assert.deepEqual(r.failures, ["src/Header.jsx: no-restricted-properties suppressed 2 -> 3"]);
});

test("the committed baseline may not grow against master", () => {
  const growth = baselineGrowth(
    f({ "src/a.js": { r: c(0, 2, 0) } }),
    f({ "src/a.js": { r: c(0, 3, 0) }, "src/b.js": { r: c(0, 1, 0) } })
  );
  assert.deepEqual(growth, ["src/a.js: baseline r warnings 2 -> 3", "src/b.js: baseline r warnings 0 -> 1"]);
});

test("a renamed file keeps its entry", () => {
  const growth = baselineGrowth(
    f({ "src/old/A.jsx": { r: c(0, 2, 0) } }),
    f({ "src/new/A.jsx": { r: c(0, 2, 0) } }),
    { "src/new/A.jsx": "src/old/A.jsx" }
  );
  assert.deepEqual(growth, []);
});

test("an inline eslint config that turns a security rule off is counted as hidden", () => {
  // Normal pass: the file looks clean (the comment switched the rule off). Strict pass (inline config ignored): the
  // rule reports.
  const normal = [{ filePath: "/r/src/a.js", messages: [], suppressedMessages: [] }];
  const strict = [
    {
      filePath: "/r/src/a.js",
      messages: [
        { ruleId: "no-eval", severity: 2 },
        { ruleId: "no-restricted-properties", severity: 2 },
      ],
    },
  ];
  assert.deepEqual(
    summarize(normal, "/r", strict),
    f({ "src/a.js": { "no-eval": c(0, 0, 1), "no-restricted-properties": c(0, 0, 1) } })
  );
});

test("a security problem that already shows in the normal pass is not counted as hidden", () => {
  const msg = { ruleId: "no-eval", severity: 2 };
  const normal = [{ filePath: "/r/src/a.js", messages: [msg], suppressedMessages: [] }];
  const strict = [{ filePath: "/r/src/a.js", messages: [msg] }];
  assert.deepEqual(summarize(normal, "/r", strict), f({ "src/a.js": { "no-eval": c(1, 0, 0) } }));
});

test("a disable comment is counted once: as hidden, not twice", () => {
  const normal = [
    { filePath: "/r/src/a.js", messages: [], suppressedMessages: [{ ruleId: "no-restricted-properties" }] },
  ];
  const strict = [{ filePath: "/r/src/a.js", messages: [{ ruleId: "no-restricted-properties", severity: 2 }] }];
  assert.deepEqual(summarize(normal, "/r", strict), f({ "src/a.js": { "no-restricted-properties": c(0, 0, 1) } }));
});

test("a non-security rule switched off inline is not counted", () => {
  const normal = [{ filePath: "/r/src/a.js", messages: [], suppressedMessages: [] }];
  const strict = [{ filePath: "/r/src/a.js", messages: [{ ruleId: "eqeqeq", severity: 2 }] }];
  assert.deepEqual(summarize(normal, "/r", strict), f({}));
});

test("baselineFile drops totals and keeps every file entry", () => {
  const current = f({ "src/a.js": { r: c(1, 2, 0) }, "src/b.js": { q: c(0, 0, 1) } });
  assert.deepEqual(baselineFile({ ...current, totals: totals(current) }), current);
});

test("compareLint ignores a legacy totals block", () => {
  const entry = f({ "src/a.js": { r: c(0, 1, 0) } });
  const legacy = { ...entry, totals: { files: 99, errors: 99, warnings: 99, suppressedSecurity: 99 } };
  assert.deepEqual(compareLint(legacy, entry), { failures: [], improvements: [] });
  assert.deepEqual(baselineGrowth(entry, legacy), []);
});

test("the committed baseline holds per-file entries only: no shared block that every rewrite would change", () => {
  const committed = require("./eslint-baseline.json");
  assert.deepEqual(Object.keys(committed), ["files"]);
});
