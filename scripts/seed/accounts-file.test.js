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

test("generated passwords are random: distinct, all character classes, the whole alphabet, crypto.randomInt(62)", (t) => {
  const crypto = require("node:crypto");
  const randomInt = t.mock.method(crypto, "randomInt");
  const random = t.mock.method(Math, "random");
  const sample = [];
  for (let i = 0; i < 2000; i += 1) sample.push(accountsFile.newPassword());
  assert.equal(new Set(sample).size, 2000, "all distinct");
  const chars = new Set(sample.join("").replace(/pv-/g, ""));
  assert.ok(/[a-z]/.test([...chars].join("")), "lower case appears");
  assert.ok(/[A-Z]/.test([...chars].join("")), "upper case appears");
  assert.ok(/[0-9]/.test([...chars].join("")), "digits appear");
  assert.ok(chars.size >= 55, `at least 55 distinct characters (got ${chars.size})`);
  assert.equal(randomInt.mock.callCount(), 2000 * 24, "24 draws per password");
  assert.ok(randomInt.mock.calls.every((c) => c.arguments.length === 1 && c.arguments[0] === 62), "every draw is crypto.randomInt(62)");
  assert.equal(random.mock.callCount(), 0, "Math.random is never used");
});

test("ensure refreshes email, role and note of an existing entry and keeps only the password", () => {
  const dir = tempDir();
  const file = path.join(dir, "accounts.local.json");
  const first = accountsFile.ensureAccounts(file, { source: "seed" });
  const state = readState(file);
  state.accounts.owner.email = "old@preview.shoonya.invalid";
  state.accounts.owner.role = 1;
  state.accounts.owner.note = "stale";
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  const again = accountsFile.ensureAccounts(file, { source: "seed" });
  assert.deepEqual(again.accounts.owner, first.accounts.owner, "refreshed from the catalogue, password kept");
});

test("a damaged accounts file says so and quotes none of it", () => {
  const dir = tempDir();
  const file = path.join(dir, "accounts.local.json");
  fs.writeFileSync(file, "{ not json SECRET-CONTENT-123");
  for (const args of [["ensure", file, "--source", "seed"], ["print", file], ["password", file, "owner"]]) {
    const r = cli(...args);
    assert.equal(r.code, 1, args[0]);
    assert.match(r.err, /damaged/);
    assert.match(r.err, /delete/);
    assert.equal(r.err.includes("SECRET-CONTENT-123"), false, "no file content in the message");
  }
  fs.writeFileSync(file, JSON.stringify({ accounts: [] }));
  assert.equal(cli("print", file).code, 1, "valid JSON of the wrong shape is damaged too");
  assert.throws(() => accountsFile.ensureAccounts(file, { source: "seed" }), (e) => e.code === "DAMAGED_STATE");
});

test("summary counts from the manifest, or from the catalogue when there is none", () => {
  const dir = tempDir();
  const manifest = path.join(dir, "manifest.json");
  const none = cli("summary", manifest);
  assert.equal(none.code, 0, none.err);
  assert.equal(none.out.trim(), "2 organisations, 15 users");
  fs.writeFileSync(manifest, JSON.stringify({ seedVersion: 1, org: { a: 1, b: 2 }, users: { x: 1, y: 2, z: 3 }, workspaces: { w: 1 } }));
  assert.equal(cli("summary", manifest).out.trim(), "2 organisations, 3 users, 1 workspaces");
  fs.writeFileSync(
    manifest,
    JSON.stringify({ seedVersion: 1, org: { a: 1 }, users: { x: 1 }, workspaces: { w: 1 }, datasets: { d: 1, e: 2, f: 3 }, counts: { dataItems: { d: 40, e: 0, f: 1200 } } })
  );
  assert.equal(cli("summary", manifest).out.trim(), "1 organisations, 1 users, 1 workspaces, 3 datasets, 1,240 rows");
  fs.writeFileSync(
    manifest,
    JSON.stringify({
      seedVersion: 1,
      org: { a: 1 },
      users: { x: 1 },
      workspaces: { w: 1 },
      datasets: { d: 1 },
      projects: { p: 1, q: 2, r: 3 },
      counts: { dataItems: { d: 40 }, tasks: { p: 60, q: 101, r: 0 } },
    })
  );
  assert.equal(cli("summary", manifest).out.trim(), "1 organisations, 1 users, 1 workspaces, 1 datasets, 40 rows, 3 projects, 161 tasks");
  fs.writeFileSync(manifest, '{"seedVersion": 1}');
  assert.equal(cli("summary", manifest).out.trim(), "2 organisations, 15 users");
});

// --- masking and redaction for GitHub Actions (3.0-5a) -----------------------------------------------------------------
// ensure writes "::add-mask::<password>" lines to the file descriptor named by ACCOUNTS_MASK_FD (a dedicated descriptor,
// so that no pipeline can swallow them), redact scrubs the passwords out of text files, scan fails when one is left.

const MASK_LINE_RE = /^::add-mask::(pv-[A-Za-z0-9]{24})$/;

// the CLI with a fourth pipe (file descriptor 3) and an environment that has no ACCOUNTS_MASK_FD unless given
function cliFd3(args, env = {}) {
  const base = { ...process.env };
  delete base.ACCOUNTS_MASK_FD;
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    env: { ...base, ...env },
    stdio: ["ignore", "pipe", "pipe", "pipe"],
  });
  return { code: r.status, out: r.stdout, err: r.stderr, fd3: r.output[3] ? r.output[3].toString() : "" };
}

function passwordsOf(file) {
  return Object.values(readState(file).accounts)
    .map((a) => a.password)
    .filter(Boolean);
}

// What the Actions runner does with a step's output: a line "::add-mask::<value>" is consumed, and from then on the
// value shows as *** in every later line.
function asTheRunnerLogs(text) {
  const masks = [];
  const out = [];
  for (const line of text.split("\n")) {
    const m = /^::add-mask::(.+)$/.exec(line);
    if (m) {
      masks.push(m[1]);
      continue;
    }
    out.push(masks.reduce((acc, value) => acc.split(value).join("***"), line));
  }
  return out.join("\n");
}

test("ensure masks every login password on the mask fd", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  const r = cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: "3" });
  assert.equal(r.code, 0, r.err);
  const lines = r.fd3.split("\n").filter(Boolean);
  assert.equal(lines.length, 13, "one line per seeded login");
  for (const line of lines) assert.match(line, MASK_LINE_RE);
  assert.deepEqual(lines.map((l) => MASK_LINE_RE.exec(l)[1]).sort(), passwordsOf(file).sort(), "exactly the passwords of the file");
  for (const password of passwordsOf(file)) {
    assert.equal(r.out.includes(password), false, "not on stdout");
    assert.equal(r.err.includes(password), false, "not on stderr");
  }
});

test("a second ensure masks the kept passwords too", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  const first = cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: "3" });
  const second = cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: "3" });
  assert.equal(second.code, 0, second.err);
  assert.equal(second.fd3.split("\n").filter(Boolean).length, 13);
  assert.deepEqual(second.fd3.split("\n").sort(), first.fd3.split("\n").sort(), "the same values");
});

test("a bootstrap ensure on a seeded file masks every password of the file, both sources", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  assert.equal(cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: "3" }).code, 0);
  const r = cliFd3(["ensure", file, "--source", "bootstrap"], { ACCOUNTS_MASK_FD: "3" });
  assert.equal(r.fd3.split("\n").filter(Boolean).length, 14, "13 seeded logins and the bootstrap");
  assert.equal(r.fd3.includes(readState(file).accounts.bootstrap.password), true);
});

test("without ACCOUNTS_MASK_FD nothing is written to fd 3", () => {
  const dir = tempDir();
  const r = cliFd3(["ensure", path.join(dir, "a.json"), "--source", "seed"]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.fd3, "");
});

test("a mask fd that cannot be written is refused, writes no password anywhere and exits 2", () => {
  for (const fd of ["", "abc", "1", "2", "0", "-1", "3.5", "99"]) {
    const dir = tempDir();
    const file = path.join(dir, "a.json");
    // fd 99 is a valid number that no one opened: fail closed (a job that cannot mask must not go on)
    const r = cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: fd });
    assert.equal(r.code, 2, `ACCOUNTS_MASK_FD=${fd}: ${r.err}`);
    assert.match(r.err, /ACCOUNTS_MASK_FD/);
    assert.equal(r.out, "", `ACCOUNTS_MASK_FD=${fd}: nothing on stdout`);
    assert.equal(fs.existsSync(file), false, `ACCOUNTS_MASK_FD=${fd}: checked before the state file is written`);
  }
});

test("a mask fd that is open but not writable is refused too", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  const readOnly = fs.openSync(path.join(dir, "ro"), "w+"); // a file we then reopen read-only
  fs.closeSync(readOnly);
  const fd = fs.openSync(path.join(dir, "ro"), "r");
  const base = { ...process.env, ACCOUNTS_MASK_FD: "3" };
  const r = spawnSync(process.execPath, [SCRIPT, "ensure", file, "--source", "seed"], { encoding: "utf8", env: base, stdio: ["ignore", "pipe", "pipe", fd] });
  fs.closeSync(fd);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /cannot write to it/);
  for (const password of passwordsOf(file)) assert.equal((r.stdout + r.stderr).includes(password), false);
});

test("a job that runs ensure and prints the logins shows only *** (the runner's masking, emulated)", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  const script = [
    "set -e",
    "exec 3>&1", // opened before anything can print: the step's own stdout
    `export ACCOUNTS_MASK_FD=3`,
    `node '${SCRIPT}' ensure '${file}' --source seed`,
    `node '${SCRIPT}' print '${file}'`, // what scripts/preview.sh up prints in its summary
    "echo done",
  ].join("\n");
  const r = spawnSync("bash", ["-c", script], { encoding: "utf8", env: { ...process.env, ACCOUNTS_MASK_FD: "" } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(passwordsOf(file)[0]), "the raw output does hold the passwords (print shows them)");
  const logged = asTheRunnerLogs(r.stdout);
  for (const password of passwordsOf(file)) assert.equal(logged.includes(password), false, "no password in the log");
  assert.ok((logged.match(/\*\*\*/g) || []).length >= 13, "the logins print as ***");
  assert.equal(logged.includes("::add-mask::"), false);
  assert.ok(logged.includes("done"));
});

test("through a pipe to tee: the masks bypass the file, redact and scan clean the file", () => {
  const dir = tempDir();
  const file = path.join(dir, "a.json");
  const report = path.join(dir, "seed-real.txt");
  const script = [
    "set -e -o pipefail",
    "exec 3>&1",
    "export ACCOUNTS_MASK_FD=3",
    `{ node '${SCRIPT}' ensure '${file}' --source seed && node '${SCRIPT}' print '${file}'; } 2>&1 | tee '${report}'`,
  ].join("\n");
  const r = spawnSync("bash", ["-c", script], { encoding: "utf8", env: { ...process.env, ACCOUNTS_MASK_FD: "" } });
  assert.equal(r.status, 0, r.stderr);
  const reportText = fs.readFileSync(report, "utf8");
  assert.equal(reportText.includes("::add-mask::"), false, "the masks did not go through tee");
  assert.equal(r.stdout.split("\n").filter((l) => l.startsWith("::add-mask::")).length, 13, "the masks reached the step's stdout");
  assert.equal(cli("scan", file, report).code, 1, "the raw report holds passwords: scan says so");
  const redacted = cli("redact", file, report);
  assert.equal(redacted.code, 0, redacted.err);
  assert.equal(cli("scan", file, report).code, 0, "nothing left after redact");
  const logged = asTheRunnerLogs(r.stdout);
  for (const password of passwordsOf(file)) {
    assert.equal(logged.includes(password), false, "the runner log has no password");
    assert.equal(fs.readFileSync(report, "utf8").includes(password), false, "the artifact has no password");
  }
});

test("redact replaces every password and prints only counts", () => {
  const dir = tempDir();
  const state = path.join(dir, "a.json");
  assert.equal(cli("ensure", state, "--source", "seed").code, 0);
  const [one, two] = passwordsOf(state);
  const text = path.join(dir, "log.txt");
  fs.writeFileSync(text, `first ${one} and ${two} again ${one}\npv-short stays\n`, { mode: 0o640 });
  fs.chmodSync(text, 0o640);
  const untouched = path.join(dir, "clean.txt");
  fs.writeFileSync(untouched, "nothing to hide\n");
  const before = fs.statSync(untouched).mtimeMs;
  const r = cli("redact", state, text, untouched);
  assert.equal(r.code, 0, r.err);
  assert.equal(fs.readFileSync(text, "utf8"), "first *** and *** again ***\npv-short stays\n");
  assert.equal(r.out, `redacted 3 in ${text}\n`, "a count per changed file, no line for an unchanged file");
  assert.equal(/pv-[A-Za-z0-9]{24}/.test(r.out + r.err), false, "no password printed");
  assert.equal(fs.statSync(text).mode & 0o777, 0o640, "mode kept");
  assert.equal(fs.statSync(untouched).mtimeMs, before, "an unchanged file is not rewritten");
});

test("redact leaves bytes it does not touch intact (a binary file)", () => {
  const dir = tempDir();
  const state = path.join(dir, "a.json");
  assert.equal(cli("ensure", state, "--source", "seed").code, 0);
  const [one] = passwordsOf(state);
  const file = path.join(dir, "blob.bin");
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0, 255, 254, 128]), Buffer.from(one), Buffer.from([0, 200])]));
  assert.equal(cli("redact", state, file).code, 0);
  assert.deepEqual(fs.readFileSync(file), Buffer.concat([Buffer.from([0, 255, 254, 128]), Buffer.from("***"), Buffer.from([0, 200])]));
});

test("redact skips a missing file and a directory", () => {
  const dir = tempDir();
  const state = path.join(dir, "a.json");
  assert.equal(cli("ensure", state, "--source", "seed").code, 0);
  const r = cli("redact", state, path.join(dir, "nope.txt"), dir);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, `skipped ${path.join(dir, "nope.txt")} (missing)\nskipped ${dir} (not a file)\n`);
});

test("redact without a state file exits 1 and does not touch the files", () => {
  const dir = tempDir();
  const text = path.join(dir, "log.txt");
  fs.writeFileSync(text, "pv-AAAAAAAAAAAAAAAAAAAAAAAA\n");
  const r = cli("redact", path.join(dir, "missing.json"), text);
  assert.equal(r.code, 1);
  assert.match(r.err, /no accounts file/);
  assert.equal(fs.readFileSync(text, "utf8"), "pv-AAAAAAAAAAAAAAAAAAAAAAAA\n");
  assert.equal(cli("redact", path.join(dir, "missing.json")).code, 2, "usage: a state file and at least one file");
});

test("scan exits 1 naming the files that hold a password and prints no password", () => {
  const dir = tempDir();
  const state = path.join(dir, "a.json");
  assert.equal(cli("ensure", state, "--source", "seed").code, 0);
  const [one] = passwordsOf(state);
  const dirty = path.join(dir, "dirty.txt");
  const clean = path.join(dir, "clean.txt");
  fs.writeFileSync(dirty, `x ${one} y\n`);
  fs.writeFileSync(clean, "x *** y\n");
  const bad = cli("scan", state, clean, dirty, path.join(dir, "nope.txt"));
  assert.equal(bad.code, 1);
  assert.equal(bad.out, `found 1 in ${dirty}\nskipped ${path.join(dir, "nope.txt")} (missing)\n`);
  assert.equal(bad.out.includes(one) || bad.err.includes(one), false);
  const good = cli("scan", state, clean, path.join(dir, "nope.txt"));
  assert.equal(good.code, 0, good.err);
  assert.equal(good.out, `skipped ${path.join(dir, "nope.txt")} (missing)\n`);
  assert.equal(cli("scan", path.join(dir, "missing.json"), clean).code, 1, "no state file: the scan cannot say clean");
});

// --- review of PR #32 (M2 to M5) -------------------------------------------------------------------------------------

// a state file whose first login password is replaced by `value` (a hand-edited file)
function stateWith(dir, value) {
  const file = path.join(dir, "edited.json");
  assert.equal(cli("ensure", file, "--source", "seed").code, 0);
  const state = readState(file);
  state.accounts.owner.password = value;
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  return file;
}

test("ensure refuses to mask a password that is not pv- plus 24 letters and digits (no escaping problem on the mask line)", () => {
  for (const value of ["pv-short", "pv-AAAAAAAAAAAAAAAAAAAAAAA%", "pv-AAAAAAAAAAAAAAAAAAAAAAAA\nx=y", "pv-AAAAAAAAAAAAAAAAAAAAAAA\r", "no-prefix-AAAAAAAAAAAAAAAAAAAA", ""]) {
    const file = stateWith(tempDir(), value);
    const r = cliFd3(["ensure", file, "--source", "seed"], { ACCOUNTS_MASK_FD: "3" });
    assert.equal(r.code, 2, `${JSON.stringify(value)}: ${r.err}`);
    assert.equal(r.fd3, "", `${JSON.stringify(value)}: not one mask line is written`);
    assert.match(r.err, /ACCOUNTS_MASK_FD/);
    assert.equal(r.err.includes("x=y"), false, "the odd value is not quoted");
  }
});

test("redact replaces the longest password first (one that begins with another leaves nothing behind)", () => {
  const dir = tempDir();
  const file = path.join(dir, "prefix.json");
  fs.writeFileSync(file, JSON.stringify({ accounts: { a: { password: "pv-abc" }, b: { password: "pv-abcdef" } } }));
  const text = path.join(dir, "log.txt");
  fs.writeFileSync(text, "x pv-abcdef y pv-abc z\n");
  assert.equal(cli("redact", file, text).code, 0);
  assert.equal(fs.readFileSync(text, "utf8"), "x *** y *** z\n");
});

test("redact and scan cannot pass vacuously: a state file without a password is exit 1 and touches nothing", () => {
  const dir = tempDir();
  const text = path.join(dir, "log.txt");
  fs.writeFileSync(text, "pv-AAAAAAAAAAAAAAAAAAAAAAAA\n");
  for (const content of [{ accounts: {} }, { accounts: { x: { email: "x@preview.shoonya.invalid", role: 1 } } }]) {
    const file = path.join(dir, "empty.json");
    fs.writeFileSync(file, JSON.stringify(content));
    for (const command of ["redact", "scan"]) {
      const r = cli(command, file, text);
      assert.equal(r.code, 1, command);
      assert.match(r.err, /no password/, command);
      assert.equal(r.out, "", command);
    }
  }
  assert.equal(fs.readFileSync(text, "utf8"), "pv-AAAAAAAAAAAAAAAAAAAAAAAA\n");
});

test("a mask fd that is set but empty is an error, not 'masking off'", () => {
  const dir = tempDir();
  const r = cliFd3(["ensure", path.join(dir, "a.json"), "--source", "seed"], { ACCOUNTS_MASK_FD: "" });
  assert.equal(r.code, 2);
  assert.match(r.err, /ACCOUNTS_MASK_FD/);
  assert.equal(r.fd3, "");
});

// the base64 text of a password inside a longer string, at each of the three alignments
function base64Forms(password) {
  const forms = [];
  for (const user of ["u:", "us:", "usr:", "user:"]) {
    forms.push("Authorization: Basic " + Buffer.from(user + password).toString("base64") + "\n");
    forms.push("token " + Buffer.from(user + password + "!").toString("base64url") + "\n");
  }
  return forms;
}

test("scan finds and redact removes a password in base64 at every alignment (an Authorization header), and keeps the byte-exact path", () => {
  const dir = tempDir();
  const state = path.join(dir, "a.json");
  assert.equal(cli("ensure", state, "--source", "seed").code, 0);
  const [one, two] = passwordsOf(state);
  for (const form of base64Forms(one)) {
    const text = path.join(dir, "headers.txt");
    fs.writeFileSync(text, form); // only the encoded form: the exact password is not in the file
    assert.equal(form.includes(one), false);
    assert.equal(cli("scan", state, text).code, 1, `scan misses ${JSON.stringify(form)}`);
    const r = cli("redact", state, text);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^redacted \d+ in /);
    assert.equal(cli("scan", state, text).code, 0, `redact leaves ${JSON.stringify(form)} behind`);
    const left = fs.readFileSync(text, "utf8");
    assert.ok(left.includes("***"), "something was replaced");
    assert.ok(left.endsWith("\n"), "the rest of the text is kept");
  }
  const exact = path.join(dir, "exact.txt");
  fs.writeFileSync(exact, `exact ${two}\n`);
  assert.equal(cli("scan", state, exact).code, 1, "the byte-exact password is still found");
  assert.equal(cli("redact", state, exact).code, 0);
  assert.equal(fs.readFileSync(exact, "utf8"), "exact ***\n");
});
