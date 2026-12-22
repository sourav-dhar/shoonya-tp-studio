const test = require("node:test");
const assert = require("node:assert/strict");
const { floorCounts, joinCounts, missingFromBase } = require("./counts-base");

const BASE = {
  jest: 10,
  playwright: { desktop: 5, mobile: 4 },
  skipped: { jest: 1, playwright: { desktop: 1, mobile: 2 } },
};
const WORSE = {
  jest: 8,
  playwright: { desktop: 6, mobile: 3 },
  skipped: { jest: 2, playwright: { desktop: 0, mobile: 3 } },
};
const NONE = { allowDecrease: false, allowSkip: false };

test("the saved floor keeps the base value where the measurement is weaker and nothing acknowledges it", () => {
  assert.deepEqual(floorCounts(BASE, WORSE, NONE), {
    jest: 10,
    playwright: { desktop: 6, mobile: 4 },
    skipped: { jest: 1, playwright: { desktop: 0, mobile: 2 } },
  });
});

test("each trailer lowers only its own side of the floor", () => {
  assert.deepEqual(floorCounts(BASE, WORSE, { allowDecrease: true, allowSkip: false }), {
    jest: 8,
    playwright: { desktop: 6, mobile: 3 },
    skipped: { jest: 1, playwright: { desktop: 0, mobile: 2 } },
  });
  assert.deepEqual(floorCounts(BASE, WORSE, { allowDecrease: false, allowSkip: true }), {
    jest: 10,
    playwright: { desktop: 6, mobile: 4 },
    skipped: { jest: 2, playwright: { desktop: 0, mobile: 3 } },
  });
});

test("the floor holds only what was measured, and does not change its arguments", () => {
  const actual = { playwright: { desktop: 1 } };
  assert.deepEqual(floorCounts(BASE, actual, NONE), { playwright: { desktop: 5 } });
  assert.deepEqual(actual, { playwright: { desktop: 1 } });
});

test("an incomplete run can raise a total, and never lowers one or touches a skipped count", () => {
  assert.deepEqual(joinCounts(BASE, WORSE), {
    jest: 10,
    playwright: { desktop: 6, mobile: 4 },
    skipped: { jest: 1, playwright: { desktop: 1, mobile: 2 } },
  });
  assert.deepEqual(joinCounts(BASE, {}), BASE);
  assert.deepEqual(joinCounts(BASE, { jest: 12, playwright: { csp: 3 } }).playwright, { csp: 3, desktop: 5, mobile: 4 });
});

test("missingFromBase names what the base should hold for this measurement and does not", () => {
  const actual = { jest: 1, skipped: { jest: 0, playwright: { desktop: 0 } }, playwright: { desktop: 1, csp: 1 } };
  assert.deepEqual(missingFromBase({}, actual, ["desktop"]), ["jest", "skipped jest", "playwright desktop", "skipped playwright desktop"]);
  assert.deepEqual(missingFromBase({ jest: 1, skipped: { jest: 0, playwright: { desktop: 0 } }, playwright: { desktop: 1 } }, actual, ["desktop"]), []);
  // csp is not in the base's list: it is new, so the base cannot hold it
  assert.deepEqual(missingFromBase({ jest: 1, skipped: { jest: 0 } }, { jest: 1, skipped: { jest: 0 }, playwright: { csp: 1 } }, ["desktop"]), []);
});
