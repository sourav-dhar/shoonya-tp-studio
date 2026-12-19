// Tests of e2e/support/requestKey.js: one key per request, however the browser or Node spelled it.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { canonicalJson, requestKey, baseKey } = require("./requestKey");

test("query parameters are sorted", () => {
  assert.equal(
    requestKey({
      method: "GET",
      url: "http://api.test/projects/projects_list/optimized/?project_type=A&archived_projects=false",
    }),
    "GET /projects/projects_list/optimized/?archived_projects=false&project_type=A"
  );
});

test("the host is ignored", () => {
  const a = requestKey({ method: "GET", url: "http://api.test/users/account/me/fetch/?x=1" });
  const b = requestKey({ method: "GET", url: "http://localhost:8010/users/account/me/fetch/?x=1" });
  const c = requestKey({ method: "GET", url: "/users/account/me/fetch/?x=1" });
  assert.equal(a, b);
  assert.equal(a, c);
  assert.equal(a, "GET /users/account/me/fetch/?x=1");
});

test("a JSON body adds a stable hash", () => {
  const url = "http://api.test/workspaces/3/get_analytics/";
  const fromObject = requestKey({ method: "POST", url, body: { b: 1, a: 2 } });
  const fromString = requestKey({ method: "POST", url, body: '{"a":2,"b":1}' });
  const fromBrowserOrder = requestKey({ method: "POST", url, body: '{ "b": 1, "a": 2 }' });
  assert.match(fromObject, /^POST \/workspaces\/3\/get_analytics\/ #[0-9a-f]{10}$/);
  assert.equal(fromObject, fromString);
  assert.equal(fromObject, fromBrowserOrder);
  assert.notEqual(fromObject, requestKey({ method: "POST", url, body: { a: 2, b: 2 } }));
});

test("no body, no hash", () => {
  const url = "http://api.test/projects/";
  const bare = requestKey({ method: "POST", url });
  assert.equal(bare, "POST /projects/");
  for (const body of ["", null, undefined]) {
    assert.equal(requestKey({ method: "POST", url, body }), bare);
  }
});

test("encoded and decoded query values give one key", () => {
  const a = requestKey({ method: "GET", url: "http://api.test/t/?annotation_status=%5B%22draft%22%5D" });
  const b = requestKey({ method: "GET", url: 'http://api.test/t/?annotation_status=["draft"]' });
  assert.equal(a, b);
});

test("repeated parameters sort by value", () => {
  assert.equal(requestKey({ method: "GET", url: "http://api.test/x/?b=2&a=1&b=1" }), "GET /x/?a=1&b=1&b=2");
});

test("a non-JSON body hashes the raw text", () => {
  const url = "http://api.test/upload/";
  const a = requestKey({ method: "POST", url, body: "name=one" });
  const b = requestKey({ method: "POST", url, body: "name=two" });
  assert.match(a, / #[0-9a-f]{10}$/);
  assert.notEqual(a, b);
  assert.equal(a, requestKey({ method: "POST", url, body: "name=one" }));
});

test("the method is upper-cased", () => {
  assert.equal(requestKey({ method: "get", url: "/a/" }), "GET /a/");
  assert.equal(baseKey({ method: "patch", url: "/a/" }), "PATCH /a/");
});

test("baseKey drops query and body", () => {
  assert.equal(baseKey({ method: "POST", url: "http://api.test/a/b/?q=1&z=2", body: { a: 1 } }), "POST /a/b/");
});

test("canonicalJson sorts object keys recursively and keeps array order", () => {
  assert.equal(canonicalJson({ b: [{ z: 1, a: 2 }, 3], a: null }), '{"a":null,"b":[{"a":2,"z":1},3]}');
  assert.equal(canonicalJson([3, 1, 2]), "[3,1,2]");
  assert.equal(canonicalJson("x"), '"x"');
});

test("canonicalJson keeps a key named __proto__ as data", () => {
  const parsed = JSON.parse('{"b":1,"__proto__":{"a":1}}');
  assert.equal(canonicalJson(parsed), '{"__proto__":{"a":1},"b":1}');
});
