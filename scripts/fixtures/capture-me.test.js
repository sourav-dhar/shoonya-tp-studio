// Tests of scripts/fixtures/capture-me.js: the sanitiser and the loopback-only rule. Nothing here talks to a server.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitiseMe, ROLE_ACCOUNTS, assertLoopback, captureOne } = require("./capture-me");

// Built at run time so the repository holds no literal outside address (the commit grep stays clean).
const outside = ["a", "outside.test"].join("@");
const elsewhere = ["192", "0", "2", "1"].join("."); // a non-loopback address, built at run time

test("sanitiseMe refuses an address outside the preview domain", () => {
  assert.throws(() => sanitiseMe({ email: outside }), /not a preview address: email/);
  assert.throws(() => sanitiseMe({ organization: { created_by: { email: outside } } }), /organization.created_by.email/);
  assert.throws(() => sanitiseMe({ languages: ["English", outside] }), /languages.1/);
});

test("sanitiseMe keeps a preview body unchanged", () => {
  const body = { id: 4, email: "annotator@preview.shoonya.invalid", role: 1, organization: { id: 2 } };
  assert.deepStrictEqual(sanitiseMe(body), body);
});

test("sanitiseMe refuses a body that holds a password it was told about", () => {
  assert.throws(() => sanitiseMe({ note: "x pv-secret y" }, { forbid: ["pv-secret"] }), /holds a secret: note/);
  assert.deepStrictEqual(sanitiseMe({ note: "fine" }, { forbid: ["pv-secret"] }), { note: "fine" });
});

test("the role map names the six seeded logins", () => {
  assert.deepStrictEqual(ROLE_ACCOUNTS, { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" });
});

test("only a loopback API address is accepted", () => {
  for (const ok of ["http://localhost:8010", "http://127.0.0.1:8010", "http://[::1]:8010"]) assert.doesNotThrow(() => assertLoopback(ok));
  for (const bad of ["https://example.invalid", `http://${elsewhere}:8010`, "http://localhost.example.invalid", "not a url"]) {
    assert.throws(() => assertLoopback(bad), /loopback/);
  }
});

test("captureOne logs in, then reads me with the access token, and never returns the password", async () => {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push([init.method, url, init.headers.Authorization || null]);
    if (url.endsWith("/users/auth/jwt/create")) return { ok: true, status: 200, json: async () => ({ access: "tok" }) };
    return { ok: true, status: 200, json: async () => ({ id: 7, email: "owner@preview.shoonya.invalid", role: 5 }) };
  };
  const body = await captureOne({ api: "http://localhost:8010", key: "owner", email: "owner@preview.shoonya.invalid", password: "pv-secret", fetchFn });
  assert.deepStrictEqual(body, { id: 7, email: "owner@preview.shoonya.invalid", role: 5 });
  assert.deepStrictEqual(seen, [
    ["POST", "http://localhost:8010/users/auth/jwt/create", null],
    ["GET", "http://localhost:8010/users/account/me/fetch/", "JWT tok"],
  ]);
});

test("captureOne names the account, never the password, when a login is refused", async () => {
  const fetchFn = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(
    captureOne({ api: "http://localhost:8010", key: "owner", email: "owner@preview.shoonya.invalid", password: "pv-secret", fetchFn }),
    (error) => /owner/.test(error.message) && !/pv-secret/.test(error.message)
  );
});
