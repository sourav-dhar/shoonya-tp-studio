// The teardown of the roleApi fixture, without a browser: a request that had no answer fails the test by itself.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { roleApi } = require("./roleTest");

function stubPage() {
  let handler;
  return {
    clock: { async setFixedTime() {} },
    context: () => ({ async route() {} }),
    async route(pattern, fn) {
      handler = fn;
    },
    send(path) {
      const url = `http://api.test${path}`;
      return handler({
        request: () => ({ url: () => url, method: () => "GET", postData: () => null }),
        async fulfill() {},
      });
    },
  };
}

test("teardown passes when every request had an answer", async () => {
  const page = stubPage();
  await roleApi({ page }, async (open) => {
    const api = await open(1);
    await page.send("/users/account/me/fetch/");
    assert.equal(api.calls.length, 1);
  });
});

test("teardown fails on a request without an answer, though the test body passed", async () => {
  const page = stubPage();
  await assert.rejects(
    roleApi({ page }, async (open) => {
      await open(1);
      await page.send("/no/such/path/");
    }),
    { message: "mockApi: no fixture for: GET /no/such/path/" }
  );
});

test("teardown names the unanswered requests of every handle", async () => {
  const pages = stubPage();
  await assert.rejects(
    roleApi({ page: pages }, async (open) => {
      await open(1);
      await pages.send("/first/");
      await open(2, { overrides: { "GET /known/": { body: 1 } } });
      await pages.send("/second/");
    }),
    { message: "mockApi: no fixture for: GET /first/, GET /second/" }
  );
});
