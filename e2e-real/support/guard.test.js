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
