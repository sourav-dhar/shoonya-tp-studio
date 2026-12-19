// Tests of scripts/seed/accounts-file.js: the committed account catalogue and the private, per-database passwords file.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "accounts-file.js");
const CATALOGUE_PATH = path.join(__dirname, "accounts.json");
const accountsFile = require("./accounts-file");

const PASSWORD_RE = /^pv-[A-Za-z0-9]{24}$/;

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "acc-"));
}

function cli(...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function readState(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

test("the catalogue is all .invalid and complete", () => {
  const cat = accountsFile.readCatalogue();
  assert.equal(cat.domain, "preview.shoonya.invalid");
  const entries = Object.entries(cat.accounts);
  assert.equal(entries.length, 16);
  assert.equal(entries.filter(([, a]) => a.source === "seed").length, 15);
  assert.equal(entries.filter(([, a]) => a.source === "bootstrap").length, 1);
  const seeded = entries.filter(([, a]) => a.source === "seed");
  assert.deepEqual([...new Set(seeded.map(([, a]) => a.role))].sort(), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(
    seeded.filter(([, a]) => a.superuser).map(([k]) => k),
    ["owner"]
  );
  const emails = entries.map(([, a]) => a.email);
  assert.equal(new Set(emails).size, emails.length, "addresses are unique");
  for (const [key, a] of entries) {
    assert.equal(a.email, `${key}@${cat.domain}`);
    assert.ok(a.email.endsWith(".invalid"), key);
    if (a.unverified_email) assert.ok(a.unverified_email.endsWith("@preview.shoonya.invalid"), key);
  }
  assert.equal(entries.filter(([, a]) => a.login).length, 14, "13 seeded logins and the bootstrap");
  assert.deepEqual(
    seeded.filter(([, a]) => !a.login).map(([k]) => k),
    ["invited", "requested"]
  );
  assert.deepEqual(
    entries.map(([k]) => k),
    ["neighbour_owner", "owner", "owner_plain", "admin", "manager", "annotator", "reviewer", "superchecker", "frozen",
      "inactive", "unverified", "nolang", "photo", "invited", "requested", "bootstrap"],
    "key order is creation order"
  );
  assert.equal(JSON.stringify(cat).match(/password/gi).length, 1, "only the note mentions passwords");
});

test("ensure creates a private file with a password per login account", () => {
  const dir = tempDir();
  const file = path.join(dir, "state", "accounts.local.json");
  const state = accountsFile.ensureAccounts(file, { source: "seed" });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const onDisk = readState(file);
  assert.deepEqual(onDisk, state);
  assert.match(onDisk._warning, /LOCAL PREVIEW AND CI ONLY/);
  const cat = accountsFile.readCatalogue();
  const seeded = Object.entries(cat.accounts).filter(([, a]) => a.source === "seed");
  assert.deepEqual(Object.keys(onDisk.accounts), seeded.map(([k]) => k).sort(), "keys are sorted");
  const passwords = [];
  for (const [key, a] of seeded) {
    const entry = onDisk.accounts[key];
    assert.equal(entry.email, a.email);
    assert.equal(entry.role, a.role);
    assert.equal(entry.note, a.note);
    if (a.login) {
      assert.match(entry.password, PASSWORD_RE, key);
      passwords.push(entry.password);
    } else {
      assert.equal("password" in entry, false, `${key} has no password`);
    }
  }
  assert.equal(passwords.length, 13);
  assert.equal(new Set(passwords).size, 13, "passwords are distinct");
  assert.match(fs.readFileSync(file, "utf8"), /^\{\n {2}"_warning"/, "two-space JSON");
});

test("ensure keeps existing passwords and adds missing ones", () => {
  const dir = tempDir();
  const file = path.join(dir, "accounts.local.json");
  const first = accountsFile.ensureAccounts(file, { source: "seed" });
  const second = accountsFile.ensureAccounts(file, { source: "seed" });
  assert.deepEqual(second, first, "a second ensure changes nothing");
  const state = readState(file);
  const removedPassword = state.accounts.reviewer.password;
  delete state.accounts.reviewer;
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  const third = accountsFile.ensureAccounts(file, { source: "seed" });
  assert.match(third.accounts.reviewer.password, PASSWORD_RE);
  assert.notEqual(third.accounts.reviewer.password, removedPassword);
  for (const key of Object.keys(first.accounts).filter((k) => k !== "reviewer")) {
    assert.deepEqual(third.accounts[key], first.accounts[key], key);
  }
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test("ensure for the bootstrap adds only the bootstrap", () => {
  const dir = tempDir();
  const alone = path.join(dir, "alone.json");
  const only = accountsFile.ensureAccounts(alone, { source: "bootstrap" });
  assert.deepEqual(Object.keys(only.accounts), ["bootstrap"]);
  assert.match(only.accounts.bootstrap.password, PASSWORD_RE);
  assert.equal(only.accounts.bootstrap.email, "bootstrap@preview.shoonya.invalid");
  assert.equal(only.accounts.bootstrap.role, 5);

  const both = path.join(dir, "both.json");
  const seeded = accountsFile.ensureAccounts(both, { source: "seed" });
  const after = accountsFile.ensureAccounts(both, { source: "bootstrap" });
  assert.equal(Object.keys(after.accounts).length, 16);
  for (const key of Object.keys(seeded.accounts)) assert.deepEqual(after.accounts[key], seeded.accounts[key], key);
  assert.match(after.accounts.bootstrap.password, PASSWORD_RE);

  const cliFile = path.join(dir, "cli.json");
  const r = cli("ensure", cliFile, "--source", "bootstrap");
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(Object.keys(readState(cliFile).accounts), ["bootstrap"]);
});

test("an address outside the domain is refused", () => {
  const dir = tempDir();
  const cat = JSON.parse(fs.readFileSync(CATALOGUE_PATH, "utf8"));
  cat.accounts.owner.email = "owner@outside.invalid";
  const badPath = path.join(dir, "accounts.json");
  fs.writeFileSync(badPath, JSON.stringify(cat));
  const file = path.join(dir, "accounts.local.json");
  assert.throws(
    () => accountsFile.ensureAccounts(file, { source: "seed", catalogue: accountsFile.readCatalogue(badPath) }),
    (e) => e.code === "OUTSIDE_DOMAIN" && /owner@outside\.invalid is not on @preview\.shoonya\.invalid/.test(e.message)
  );
  assert.equal(fs.existsSync(file), false);
  const r = cli("ensure", file, "--source", "seed", "--catalogue", badPath);
  assert.equal(r.code, 2);
  assert.equal(r.err.trim(), "refusing: owner@outside.invalid is not on @preview.shoonya.invalid");
  assert.equal(fs.existsSync(file), false);

  const unverified = JSON.parse(fs.readFileSync(CATALOGUE_PATH, "utf8"));
  unverified.accounts.unverified.unverified_email = "x@elsewhere.invalid";
  assert.throws(
    () => accountsFile.ensureAccounts(file, { source: "seed", catalogue: unverified }),
    (e) => e.code === "OUTSIDE_DOMAIN"
  );
  assert.equal(fs.existsSync(file), false);
});

test("print and password", () => {
  const dir = tempDir();
  const file = path.join(dir, "accounts.local.json");
  assert.equal(cli("ensure", file, "--source", "seed").code, 0);
  const state = readState(file);

  const printed = cli("print", file);
  assert.equal(printed.code, 0, printed.err);
  const lines = printed.out.split("\n").filter(Boolean);
  const accountLines = lines.filter((l) => /^ {2}\d /.test(l));
  assert.equal(accountLines.length, 15);
  const owner = accountLines.find((l) => l.includes("owner@preview.shoonya.invalid") && l.includes(" owner "));
  assert.ok(owner, "the owner line");
  assert.match(owner, new RegExp(`^ {2}5 {2}owner {13}owner@preview\\.shoonya\\.invalid {2}${state.accounts.owner.password} {2}`));
  const roles = accountLines.map((l) => Number(l.trim().split(/\s+/)[0]));
  assert.deepEqual(roles, [...roles].sort((a, b) => a - b), "sorted by role");
  assert.ok(accountLines.find((l) => /\sinvited\s.*\(no login\)/.test(l)));
  assert.ok(accountLines.find((l) => /\srequested\s.*\(no login\)/.test(l)));
  assert.equal(printed.out.includes(state.accounts.invited.email), true);
  assert.equal(accountsFile.formatTable(state), printed.out.replace(/\n$/, ""));

  const pw = cli("password", file, "owner");
  assert.equal(pw.code, 0);
  assert.equal(pw.out, state.accounts.owner.password + "\n");
  assert.equal(cli("password", file, "nobody").code, 1);
  assert.equal(cli("password", file, "invited").code, 1, "an account without a password");
  assert.equal(cli("password", path.join(dir, "missing.json"), "owner").code, 1);
  assert.equal(cli("print", path.join(dir, "missing.json")).code, 1);
  assert.equal(cli("frobnicate").code, 2);
  assert.equal(cli("ensure", file).code, 2);
  assert.equal(cli("ensure", file, "--source", "other").code, 2);
});
