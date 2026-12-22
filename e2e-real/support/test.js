// `test` for the real-backend browser specs: every page is held to guard.js. A request to another machine is aborted; a
// write is aborted and fails the test.
"use strict";
const base = require("@playwright/test");
const { verdict } = require("./guard");
const { API } = require("./accounts");

const test = base.test.extend({
  readOnly: [
    async ({ context }, use) => {
      const writes = [];
      await context.route("**/*", (route) => {
        const request = route.request();
        const answer = verdict(request.method(), request.url(), API);
        if (answer === "write") writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
        return answer === "pass" ? route.fallback() : route.abort();
      });
      await use(writes);
      base.expect(writes, "a real-backend spec must not write").toEqual([]);
    },
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
