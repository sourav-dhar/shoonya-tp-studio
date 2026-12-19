// Tests of scripts/fixtures/capture-me.js: the sanitiser and the loopback-only rule. Nothing here talks to a server.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { sanitiseMe, ROLE_ACCOUNTS, assertLoopback, captureOne, captureAll, checkAccountBody, main } = require("./capture-me");

const FIXTURES = path.join(__dirname, "..", "..", "src", "test-utils", "fixtures", "me");
const CATALOGUE = require("../seed/accounts.json").accounts;
const fixture = (role) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `role-${role}.json`), "utf8"));

// Built at run time so the repository holds no literal outside address (the commit grep stays clean).
const outside = ["a", "outside.test"].join("@");
const elsewhere = ["192", "0", "2", "1"].join("."); // a non-loopback address, built at run time
// Sample sensitive inputs, built at run time so the repository holds no literal IP, home path or password.
// A non-preview address on a reserved domain, and its spellings; built at run time like `outside`.
const someone = ["someone", "elsewhere.test"].join("@");
const sampleIp = ["203", "0", "113", "9"].join(".");
const sampleHome = ["", "Users", "someone", "project"].join("/");
const sampleLinuxHome = ["", "home", "someone", ".ssh", "id"].join("/");
const samplePassword = ["pv", "abcdefghijklmnopqrstuvwx"].join("-");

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

// ---- what the sanitiser accepts and refuses (I2) ----------------------------------------------------------------

const refused = [
  ["an encoded @", { email: someone.replace("@", "%40") }, /not a preview address: email/],
  ["a full-width @ (U+FF20)", { email: someone.replace("@", "\uFF20") }, /not a preview address: email/],
  ["a small commercial at (U+FE6B)", { email: someone.replace("@", "\uFE6B") }, /not a preview address: email/],
  ["an outside address followed by a preview one", { note: `${someone}, ${["a", "x.invalid"].join("@")}` }, /not a preview address: note/],
  ["an outside address inside prose that ends in .invalid", { note: `mail ${someone} about x.invalid` }, /not a preview address: note/],
  ["a preview-looking local part with another domain", { email: "a@preview.shoonya.invalid.example" }, /not a preview address: email/],
  ["an outside address as an object key", { [someone]: 1 }, new RegExp(`not a preview address: ${someone} \\(key\\)`)],
  ["an outside address as a nested object key", { organization: { [someone]: 1 } }, new RegExp(`not a preview address: organization.${someone} \\(key\\)`)],
  ["a phone number", { phone: "+91 98765 43210" }, /holds a sensitive value: phone/],
  ["a plain phone number under the phone key", { phone: "9876543210" }, /holds a sensitive value: phone/],
  ["an IPv4 address", { note: `from ${sampleIp} today` }, /holds a sensitive value: note/],
  ["a home-directory path", { note: sampleHome }, /holds a sensitive value: note/],
  ["a Linux home path", { note: sampleLinuxHome }, /holds a sensitive value: note/],
  ["a password field", { password: "x" }, /holds a secret: password/],
  ["a nested token field", { organization: { api_key: "x" } }, /holds a secret: organization.api_key/],
  ["an access token field", { access: "eyJ" }, /holds a secret: access/],
  ["a JWT-looking value under another key", { note: "eyJhbGciOiJIUzI1NiJ9.e30.x" }, /holds a secret: note/],
  ["a generated preview password", { note: samplePassword }, /holds a secret: note/],
];
for (const [name, body, pattern] of refused) {
  test(`sanitiseMe refuses ${name}`, () => {
    assert.throws(() => sanitiseMe(body), pattern);
  });
}

test("sanitiseMe keeps every committed role body unchanged", () => {
  for (const role of Object.keys(ROLE_ACCOUNTS)) assert.doesNotThrow(() => sanitiseMe(fixture(role)));
});

test("sanitiseMe accepts empty secret-like fields and dates", () => {
  assert.doesNotThrow(() => sanitiseMe({ phone: "", password: "", unverified_email: "", date_joined: "2026-12-05T09:00:00Z" }));
});

// ---- captureAll and main (I1, I3, M5) ---------------------------------------------------------------------------

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "capture-me-"));
const files = (dir) => fs.readdirSync(dir).sort();
const PASSWORDS = Object.fromEntries(Object.values(ROLE_ACCOUNTS).map((key) => [key, `pw-${key}`]));
const getPassword = (state, key) => PASSWORDS[key];

// A fake API: login answers a token per address, me answers `answerFor(role)`.
function fakeApi({ answerFor = fixture, loginStatus = 200, spy = [] } = {}) {
  return async (url, init) => {
    spy.push({ url, init });
    if (url.endsWith("/users/auth/jwt/create")) {
      const { email } = JSON.parse(init.body);
      return { ok: loginStatus < 400, status: loginStatus, json: async () => ({ access: `tok:${email}` }) };
    }
    const email = init.headers.Authorization.replace("JWT tok:", "");
    const key = email.split("@")[0];
    const role = Object.keys(ROLE_ACCOUNTS).find((r) => ROLE_ACCOUNTS[r] === key);
    return { ok: true, status: 200, json: async () => answerFor(Number(role)) };
  };
}
const capture = (dir, extra = {}) =>
  captureAll({ api: "http://localhost:8010", stateFile: "unused", outDir: dir, allowedRoot: dir, getPassword, fetchFn: fakeApi(), ...extra });

test("captureAll writes the six bodies, exactly as the API answered, and leaves nothing else", async () => {
  const dir = tempDir();
  assert.equal(await capture(dir), 6);
  assert.deepStrictEqual(files(dir), [1, 2, 3, 4, 5, 6].map((r) => `role-${r}.json`));
  for (const role of [1, 2, 3, 4, 5, 6]) {
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, `role-${role}.json`), "utf8")), fixture(role));
  }
});

test("captureAll writes nothing when one body holds an address outside the preview domain", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 6 ? { ...fixture(6), unverified_email: outside } : fixture(role));
  await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), /not a preview address: unverified_email/);
  assert.deepStrictEqual(files(dir), []);
});

test("captureAll writes nothing when a body holds the account's password", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 3 ? { ...fixture(3), last_name: `x ${PASSWORDS.superchecker} y` } : fixture(role));
  await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), (error) => /holds a secret: last_name/.test(error.message) && !error.message.includes(PASSWORDS.superchecker));
  assert.deepStrictEqual(files(dir), []);
});

test("captureAll writes nothing when a body holds ANOTHER account's password", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 1 ? { ...fixture(1), last_name: PASSWORDS.admin } : fixture(role));
  await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), /holds a secret: last_name/);
  assert.deepStrictEqual(files(dir), []);
});

test("captureAll refuses a non-loopback api before any password is read or any request is made", async () => {
  const dir = tempDir();
  let passwordReads = 0;
  const spy = [];
  await assert.rejects(
    capture(dir, { api: "http://localhost.evil", getPassword: () => (passwordReads += 1), fetchFn: fakeApi({ spy }) }),
    /loopback/
  );
  assert.equal(passwordReads, 0);
  assert.equal(spy.length, 0);
  assert.deepStrictEqual(files(dir), []);
});

test("captureAll refuses an out directory outside the allowed root, before any request", async () => {
  const dir = tempDir();
  const spy = [];
  await assert.rejects(capture(path.join(dir, "..", "elsewhere"), { allowedRoot: dir, fetchFn: fakeApi({ spy }) }), /--out must be inside/);
  await assert.rejects(capture(path.join(dir, "..", path.basename(dir) + "-sibling"), { allowedRoot: dir, fetchFn: fakeApi({ spy }) }), /--out must be inside/);
  assert.equal(spy.length, 0);
});

test("the default allowed root is the fixtures directory", async () => {
  await assert.rejects(
    captureAll({ api: "http://localhost:8010", stateFile: "x", outDir: os.tmpdir(), getPassword, fetchFn: fakeApi() }),
    /--out must be inside src\/test-utils\/fixtures/
  );
});

test("captureAll refuses a body whose email, username, names or languages differ from the catalogue", async () => {
  for (const [field, value, pattern] of [
    ["email", "manager@preview.shoonya.invalid", /email/],
    ["username", "someone-else", /username/],
    ["first_name", "Other", /first_name/],
    ["last_name", "Other", /last_name/],
    ["languages", ["English", "Hindi"], /languages/],
  ]) {
    const dir = tempDir();
    const answerFor = (role) => (role === 2 ? { ...fixture(2), [field]: value } : fixture(role));
    await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), pattern, field);
    assert.deepStrictEqual(files(dir), [], field);
  }
});

test("captureAll refuses a top-level key outside the allow-list", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 4 ? { ...fixture(4), session_key: "x" } : fixture(role));
  await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), /unexpected key: session_key/);
  assert.deepStrictEqual(files(dir), []);
});

test("captureAll refuses a body of another role", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 1 ? fixture(2) : fixture(role));
  await assert.rejects(capture(dir, { fetchFn: fakeApi({ answerFor }) }), /answered role 2, expected 1/);
  assert.deepStrictEqual(files(dir), []);
});

test("checkAccountBody accepts every committed body against the catalogue", () => {
  for (const [role, key] of Object.entries(ROLE_ACCOUNTS)) assert.doesNotThrow(() => checkAccountBody(fixture(role), key, CATALOGUE[key], Number(role)));
});

test("every request refuses redirects, so a password-bearing POST is never forwarded", async () => {
  const dir = tempDir();
  const spy = [];
  await capture(dir, { fetchFn: fakeApi({ spy }) });
  assert.equal(spy.length, 12);
  for (const call of spy) assert.equal(call.init.redirect, "error", call.url);
});

test("a redirect error from the transport is an error, not a retry", async () => {
  const dir = tempDir();
  const fetchFn = async () => {
    throw new TypeError("fetch failed: unexpected redirect");
  };
  await assert.rejects(capture(dir, { fetchFn }), /redirect/);
  assert.deepStrictEqual(files(dir), []);
});

test("main returns 2 for a non-loopback api and 2 for a bad argument", async () => {
  assert.equal(await main(["--api", "http://localhost.evil"]), 2);
  assert.equal(await main(["--nope", "x"]), 2);
});

test("main returns 2 for an out directory outside the fixtures", async () => {
  const dir = tempDir();
  assert.equal(await main(["--out", dir], { getPassword, fetchFn: fakeApi() }), 2);
  assert.deepStrictEqual(files(dir), []);
});

test("main returns 1 with no write when a login is refused, and 0 when all is well", async () => {
  const dir = tempDir();
  const deps = { getPassword, allowedRoot: dir };
  assert.equal(await main(["--out", dir], { ...deps, fetchFn: fakeApi({ loginStatus: 401 }) }), 1);
  assert.deepStrictEqual(files(dir), []);
  assert.equal(await main(["--out", dir], { ...deps, fetchFn: fakeApi() }), 0);
  assert.equal(files(dir).length, 6);
});

test("main returns 1 with no write when the sanitiser refuses", async () => {
  const dir = tempDir();
  const answerFor = (role) => (role === 5 ? { ...fixture(5), phone: "+91 98765 43210" } : fixture(role));
  assert.equal(await main(["--out", dir], { getPassword, allowedRoot: dir, fetchFn: fakeApi({ answerFor }) }), 1);
  assert.deepStrictEqual(files(dir), []);
});
