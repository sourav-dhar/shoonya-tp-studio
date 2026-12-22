// The real-backend specs are read-only (one database per run, P-24): what the browser may send.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { verdict } = require("./guard");

const API = "http://localhost:8010";

test("the app, reads, the login request, preflights and the read-only analytics POSTs pass", () => {
  for (const [method, url] of [
    ["GET", "http://localhost:4175/static/js/main.js"],
    ["GET", `${API}/users/account/me/fetch/`],
    ["OPTIONS", `${API}/projects/1/archive/`],
    ["POST", `${API}/users/auth/jwt/create`],
    ["POST", `${API}/organizations/public/2/cumulative_tasks_count/`],
  ]) assert.equal(verdict(method, url, API), "pass", `${method} ${url}`);
});

test("a mutation, also one behind a GET, is a write", () => {
  for (const [method, url] of [
    ["POST", `${API}/projects/`],
    ["PATCH", `${API}/users/account/update/`],
    ["DELETE", `${API}/annotation/1/`],
    ["GET", `${API}/projects/1/archive/`],
    ["GET", `${API}/users/auth/jwt/create/send_mail`],
    ["POST", `${API}/users/auth/jwt/create/x`],
    ["PUT", `${API}/users/auth/jwt/create`],
  ]) assert.equal(verdict(method, url, API), "write", `${method} ${url}`);
});

test("every other host is external (the transliteration and glossary services are live, K-122)", () => {
  for (const url of ["https://xlit-api.ai4bharat.org/tl/bn/x", "https://example.com/", "http://api.test/x"]) {
    assert.equal(verdict("GET", url, API), "external", url);
  }
});

const { guardContext } = require("./guard");

test("a read-only analytics POST whose body asks for mail is a write", () => {
  const url = `${API}/organizations/public/2/user_analytics/`;
  assert.equal(verdict("POST", url, API, JSON.stringify({ send_mail: false })), "pass");
  assert.equal(verdict("POST", url, API, null), "pass");
  for (const body of [{ send_mail: true }, { filters: { send_to_managers: 1 } }]) {
    assert.equal(verdict("POST", url, API, JSON.stringify(body)), "write", JSON.stringify(body));
  }
});

// Runs guardContext with a fake browser context; `requests` are [method, url, postData] sent during the test.
async function guarded(requests) {
  let handler;
  const context = { route: async (pattern, fn) => { assert.equal(pattern, "**/*"); handler = fn; } };
  const outcome = [];
  await guardContext(context, async () => {
    for (const [method, url, data = null] of requests) {
      await handler({
        request: () => ({ method: () => method, url: () => url, postData: () => data }),
        fallback: () => outcome.push("sent"),
        abort: () => outcome.push("aborted"),
      });
    }
  }, API);
  return outcome;
}

test("the guard lets reads through, aborts other hosts silently, and fails the test after a write", async () => {
  assert.deepEqual(await guarded([["GET", `${API}/users/account/me/fetch/`], ["GET", "https://example.com/x"]]), ["sent", "aborted"]);
  await assert.rejects(guarded([["DELETE", `${API}/annotation/1/`]]), /a real-backend spec must not write[\s\S]*DELETE \/annotation\/1\//);
  await assert.rejects(guarded([["POST", `${API}/organizations/public/2/user_analytics/`, '{"send_mail":true}']]), /must not write/);
});

test("test.js holds every page to the guard", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "test.js"), "utf8");
  assert.match(source, /^\s*async \(\{ context \}, use\) => guardContext\(context, use, API\),$/m);
  assert.match(source, /\{ auto: true \}/);
});
