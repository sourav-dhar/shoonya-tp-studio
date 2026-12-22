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

test("the floor does not change its arguments", () => {
  const actual = { playwright: { desktop: 1 } };
  floorCounts(BASE, actual, NONE);
  assert.deepEqual(actual, { playwright: { desktop: 1 } });
});

test("a project the run no longer lists stays in the floor until a trailer acknowledges the fall", () => {
  const actual = { jest: 10, playwright: { desktop: 5 }, skipped: { jest: 1, playwright: { desktop: 1 } } };
  assert.deepEqual(floorCounts(BASE, actual, NONE), {
    jest: 10,
    playwright: { desktop: 5, mobile: 4 },
    skipped: { jest: 1, playwright: { desktop: 1, mobile: 2 } },
  });
  assert.deepEqual(floorCounts(BASE, actual, { allowDecrease: true, allowSkip: false }), actual);
  // a Jest run measures no Playwright project: the floor gains none from it
  assert.deepEqual(floorCounts(BASE, { jest: 10 }, NONE), { jest: 10 });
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

test("a run whose tests did not succeed gives every listed project the base lacks a skipped count, or says it is unknown", () => {
  // without an entry, missingFromBase fails every later pull request: "no skipped playwright visual"
  const listed = { playwright: { desktop: 5, visual: 3, csp: 2 }, skipped: { playwright: { visual: 1 } } };
  const out = joinCounts(BASE, listed);
  assert.deepEqual(out.skipped.playwright, { desktop: 1, mobile: 2, visual: null, csp: null });
  const later = { playwright: { visual: 3, csp: 2 }, skipped: { playwright: { visual: 1, csp: 9 } } };
  assert.deepEqual(missingFromBase(out, later, ["visual", "csp"]), []);
  // an unknown count is not zero: the first successful run sets it; another red run leaves it unknown
  assert.equal(floorCounts(out, later, NONE).skipped.playwright.csp, 9);
  assert.equal(joinCounts(out, later).skipped.playwright.csp, null);
  assert.deepEqual(joinCounts({}, { jest: 4, playwright: { csp: 2 }, skipped: { jest: 0, playwright: { csp: 0 } } }), { jest: 4, playwright: { csp: 2 }, skipped: { jest: null, playwright: { csp: null } } });
});

test("a run whose tests did not succeed still follows the trailers", () => {
  const measured = { jest: 8, playwright: { desktop: 3 }, skipped: { jest: 2, playwright: { desktop: 4 } } };
  assert.deepEqual(joinCounts(BASE, measured, { allowDecrease: true, allowSkip: false }), {
    jest: 8,
    playwright: { desktop: 3, mobile: 4 },
    skipped: BASE.skipped,
  });
  assert.deepEqual(joinCounts(BASE, measured, { allowDecrease: false, allowSkip: true }), {
    ...BASE,
    skipped: { jest: 2, playwright: { desktop: 4, mobile: 2 } },
  });
  // a Jest total from a run where a suite could not load is not a count: nothing is lowered from it
  assert.equal(joinCounts(BASE, { jest: 2 }, { allowDecrease: true, jestPartial: true }).jest, 10);
});
