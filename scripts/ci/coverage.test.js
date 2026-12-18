const test = require("node:test");
const assert = require("node:assert/strict");
const { baselineFrom, coverageCheck, floorDrops, totalsOf } = require("./coverage");

const T = { lines: 9.22, statements: 9.35, functions: 8.03, branches: 8.62 };
const base = baselineFrom(T);

test("the floor is the measurement minus 0.2 points", () => {
  const b = baselineFrom(T);
  assert.deepEqual(b.floor, { lines: 9.02, statements: 9.15, functions: 7.83, branches: 8.42 });
  assert.deepEqual(b.measured, T);
  assert.equal(b.margin, 0.2);
});

test("at or above the floor passes", () => {
  assert.deepEqual(coverageCheck(base, { ...T, lines: 9.02 }), { failures: [], warnings: [], notices: [] });
});

test("below the floor fails", () => {
  assert.deepEqual(coverageCheck(base, { ...T, lines: 9.01 }).failures, ["lines 9.01% < floor 9.02%"]);
});

test("below the floor but not below the base is a warning", () => {
  const totals = { ...T, lines: 9.01 };
  const r = coverageCheck(base, totals, totals);
  assert.deepEqual(r.failures, []);
  assert.deepEqual(r.warnings, ["lines 9.01% < floor 9.02%, but the base is at 9.01%: this branch does not lower it"]);
});

test("below the floor and below the base fails", () => {
  const r = coverageCheck(base, { ...T, lines: 9.0 }, { ...T, lines: 9.01 });
  assert.deepEqual(r.failures, ["lines 9% < floor 9.02%"]);
  assert.deepEqual(r.warnings, []);
});

test("a rise of at least the margin is a notice to raise the floor", () => {
  const r = coverageCheck(base, { ...T, lines: 9.45 });
  assert.deepEqual(r.notices, [
    "lines 9.45% is 0.23 points above the recorded 9.22%: run npm run coverage:update to raise the floor",
  ]);
  assert.deepEqual(r.failures, []);
});

test("a floor lowered against the base is reported", () => {
  assert.deepEqual(floorDrops(base, { ...base, floor: { ...base.floor, lines: 8.9 } }), ["floor lines 9.02% -> 8.9%"]);
});

test("a metric missing from the summary is an error", () => {
  assert.throws(() => totalsOf({ total: { lines: { pct: 1 } } }), /no total.statements.pct/);
});
