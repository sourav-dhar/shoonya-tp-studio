// The real-backend specs' accounts: passwords come from the private state file of this preview and are never printed.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { account, manifest, ROLE_ACCOUNT, API } = require("./accounts");

const PASSWORD = "pv-abcdefghijklmnopqrstuvwx";

function withFile(name, content, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-real-"));
  const file = path.join(dir, "file.json");
  if (content !== null) fs.writeFileSync(file, content);
  const before = process.env[name];
  process.env[name] = file;
  try {
    return fn(file);
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const state = (accounts) => JSON.stringify({ accounts });

test("an account is the catalogue's address and role with this preview's password", () => {
  withFile("SEED_ACCOUNTS", state({ annotator: { email: "other@preview.shoonya.invalid", password: PASSWORD } }), () => {
    assert.deepEqual(account("annotator"), { email: "annotator@preview.shoonya.invalid", password: PASSWORD, role: 1 });
  });
});

test("a missing file, account or password says how to fix it and names nothing from the file", () => {
  for (const content of [null, state({}), state({ annotator: {} })]) {
    withFile("SEED_ACCOUNTS", content, () => {
      assert.throws(() => account("annotator"), { message: "no password for annotator: run scripts/preview.sh up" });
    });
  }
});

test("a damaged state file never appears in the error (a JSON.parse message quotes its input)", () => {
  withFile("SEED_ACCOUNTS", `{"accounts":{"annotator":{"password":"${PASSWORD}"}}} trailing ${PASSWORD}`, () => {
    let message = "";
    try {
      account("annotator");
    } catch (error) {
      message = `${error.message}\n${error.stack}\n${String(error.cause)}`;
    }
    assert.match(message, /no password for annotator/);
    assert.equal(message.includes("pv-"), false, "the error holds no part of the file");
  });
});

test("a key that is not in the catalogue is refused", () => {
  for (const key of ["nobody", "__proto__", "toString"]) assert.throws(() => account(key), /not in the catalogue/, key);
});

test("the manifest is read from SEED_MANIFEST", () => {
  withFile("SEED_MANIFEST", JSON.stringify({ seedVersion: 1 }), () => assert.deepEqual(manifest(), { seedVersion: 1 }));
  withFile("SEED_MANIFEST", null, () => assert.throws(() => manifest(), /no seed manifest/));
});

test("the six roles map to the seeded accounts and the API is the local preview", () => {
  assert.deepEqual(ROLE_ACCOUNT, { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" });
  assert.equal(API, "http://localhost:8010");
});

test("E2E_REAL_API may only be a local preview: passwords are never sent anywhere else", () => {
  const load = (value) => spawnSync("node", ["-e", `console.log(require(${JSON.stringify(path.join(__dirname, "accounts.js"))}).API)`], { encoding: "utf8", env: { PATH: process.env.PATH, E2E_REAL_API: value } });
  assert.equal(load("http://127.0.0.1:8011").stdout.trim(), "http://127.0.0.1:8011");
  for (const bad of ["http://example.com", "https://localhost:8010", "http://user:pw@localhost:8010"]) {
    assert.notEqual(load(bad).status, 0, bad);
  }
});
