// The shared `test` of role-mode specs: `const { test, expect } = require("./support/roleTest")`. Its `roleApi` fixture
// is mockApi in role mode, and at teardown every handle it gave out must have answered every request: a 501 fails the
// test by itself, without a call to expectNoUnmatched. A test that means to cause one empties `api.unmatched` after
// asserting it. A request sent after the test body returned is not seen, so wait for the screen to settle.
"use strict";
const base = require("@playwright/test");
const { mockApi } = require("./mockApi");

async function roleApi({ page }, use) {
  const handles = [];
  await use(async (role, options) => {
    const api = await mockApi(page, { ...options, role });
    handles.push(api);
    return api;
  });
  const unmatched = handles.flatMap((api) => api.unmatched);
  if (unmatched.length) throw new Error(`mockApi: no fixture for: ${unmatched.join(", ")}`);
}

module.exports = { test: base.test.extend({ roleApi }), expect: base.expect, roleApi };
