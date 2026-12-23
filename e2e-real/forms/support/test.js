// `test` for the release gate (e2e-real/forms/). Unlike ../../support/test.js these specs write: they make their own
// datasets and projects, named with `runId`, and touch nothing that is seeded (TESTING.md, "Real backend", rules).
// A request to another machine is still aborted, and an uncaught error of a page fails the test.
"use strict";
const assert = require("node:assert/strict");
const base = require("@playwright/test");
const { verdict } = require("../../support/guard");
const { API } = require("../../support/accounts");
const { loginViaUi, apiToken } = require("../../support/login");

const errors = [];

// Label Studio 1.4.0 throws this on every key pressed in a saved, editable text answer. The text is kept and saved
// (M1-4, M1-8), so it is let through here; it is listed as a finding of the gate.
const KNOWN = /No matching type for union \(\(string \| string\[\]\) \| undefined\?\)/;

async function hold(context) {
  await context.route("**/*", (route) => {
    const request = route.request();
    return verdict(request.method(), request.url(), API, request.postData()) === "external" ? route.abort() : route.fallback();
  });
  context.on("page", (page) =>
    page.on("pageerror", (error) => {
      if (!KNOWN.test(error.message)) errors.push(`${new URL(page.url()).hash}: ${error.message}`);
    })
  );
}

const test = base.test.extend({
  // as(key): a page signed in as that account, in a browser context of its own. The same account gets the same page.
  as: async ({ browser, contextOptions }, use, testInfo) => {
    const open = new Map();
    errors.length = 0;
    await use(async (key, options = {}) => {
      const name = `${key} ${JSON.stringify(options)}`;
      if (!open.has(name)) {
        const { baseURL, locale, timezoneId } = testInfo.project.use;
        const context = await browser.newContext({ ...contextOptions, baseURL, locale, timezoneId, ...options });
        await hold(context);
        const page = await context.newPage();
        await loginViaUi(page, key);
        await page.waitForURL(/#\/projects$/);
        open.set(name, page);
      }
      return open.get(name);
    });
    for (const page of open.values()) await page.context().close();
    assert.deepEqual(errors, [], "an uncaught error in a page");
  },
});

/** A read of the API as an account: what the screens do not show (stored rows, stored forms). */
async function read(key, path) {
  const response = await fetch(`${API}${path}`, { headers: { Authorization: `JWT ${await apiToken(key)}` } });
  return { status: response.status, body: await response.json().catch(() => null) };
}

const runId = () => `e2e ${Date.now().toString(36)}`;

module.exports = { test, expect: base.expect, read, runId };
