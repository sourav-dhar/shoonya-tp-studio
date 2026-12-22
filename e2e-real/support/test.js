// `test` for the real-backend browser specs: every page is held to guard.js. A request to another machine is aborted; a
// write is aborted and fails the test.
"use strict";
const base = require("@playwright/test");
const { guardContext } = require("./guard");
const { API } = require("./accounts");

const test = base.test.extend({
  readOnly: [
    async ({ context }, use) => guardContext(context, use, API),
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
