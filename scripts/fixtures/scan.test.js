// Tests of scripts/fixtures/scan.js: the check that keeps committed fixtures clean forever.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { scanValue, scanFiles } = require("./scan");
const { readDummySecrets, readDenylist } = require("./sanitise");

const SCRIPT = path.join(__dirname, "scan.js");
const password = () => "pv-" + "B".repeat(24);

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
}

function write(dir, name, value) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  return file;
}

test("scanValue returns what sanitise would find", () => {
  assert.deepEqual(scanValue({ a: { b: password() } }), [{ path: "$.a.b", kind: "password" }]);
  assert.deepEqual(scanValue({ a: "fine" }), []);
});

test("a leftover localhost origin is a finding", () => {
  assert.deepEqual(scanValue({ link: "http://localhost:8010/media/x.png" }), [
    { path: "$.link", kind: "unsanitised-origin" },
  ]);
  assert.deepEqual(scanValue({ link: "see http://localhost:3010/#/x" }), [{ path: "$.link", kind: "unsanitised-origin" }]);
  assert.deepEqual(scanValue({ link: "http://api.test/media/x.png" }), []);
});

test("a path never quotes a key that is itself a finding", () => {
  const key = ["a", "b.example"].join("@");
  const findings = scanValue({ [key]: { inner: password() }, "http://localhost:8010/x": { deep: "ok" } });
  assert.equal(JSON.stringify(findings).includes(key), false);
  assert.equal(JSON.stringify(findings).includes("localhost"), false);
  assert.deepEqual(findings, [
    { path: "$", kind: "email" },
    { path: "$[k0].inner", kind: "password" },
    { path: "$", kind: "unsanitised-origin" },
  ]);
});

test("scan finds what sanitise would, naming the file and path but never the value", () => {
  const dir = tempDir();
  write(dir, "clean.json", { a: 1, b: "fine" });
  write(dir, "nested/dirty.json", { rows: [{ note: password() }] });
  const findings = scanFiles(dir);
  assert.deepEqual(findings, [{ file: "nested/dirty.json", path: "$.rows[0].note", kind: "password" }]);
  assert.equal(JSON.stringify(findings).includes("pv-"), false);
});

test("scan reads every json file below the root, and only json", () => {
  const dir = tempDir();
  write(dir, "a/b/c/deep.json", { x: password() });
  write(dir, "notes.txt", password());
  assert.deepEqual(
    scanFiles(dir).map((f) => f.file),
    ["a/b/c/deep.json"]
  );
});

test("a file that is not JSON is a finding and its content is not quoted", () => {
  const dir = tempDir();
  write(dir, "broken.json", `{"secret-looking": ${password()}`);
  const findings = scanFiles(dir);
  assert.deepEqual(findings, [{ file: "broken.json", path: "$", kind: "invalid-json" }]);
  assert.equal(JSON.stringify(findings).includes("pv-"), false);
});

test("a missing root has nothing to scan", () => {
  assert.deepEqual(scanFiles(path.join(tempDir(), "nope")), []);
});

test("the CLI exits 1 and never prints the value", () => {
  const dir = tempDir();
  write(dir, "ok.json", { a: 1 });
  write(dir, "dirty.json", { note: `x ${password()}` });
  const result = spawnSync(process.execPath, [SCRIPT, dir], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^dirty\.json \$\.note password$/m);
  assert.equal(result.stdout.includes("pv-"), false);
  assert.equal(result.stderr.includes("pv-"), false);
});

test("the CLI says clean and exits 0 when nothing is found", () => {
  const dir = tempDir();
  write(dir, "a.json", { a: 1 });
  write(dir, "b.json", { b: "fine" });
  const result = spawnSync(process.execPath, [SCRIPT, dir], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "scan: clean (2 files)");
});

test("the CLI applies the private deny list from the environment", () => {
  const dir = tempDir();
  write(dir, "a.json", { note: "mentions Private-Literal here" });
  const deny = write(tempDir(), "deny.txt", "Private-Literal\n");
  const result = spawnSync(process.execPath, [SCRIPT, dir], {
    encoding: "utf8",
    env: { ...process.env, SHOONYA_FIXTURE_DENYLIST: deny },
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^a\.json \$\.note denylist$/m);
  assert.equal(result.stdout.includes("Private-Literal"), false);
});

test("committed fixtures contain no forbidden content", () => {
  const root = path.join(__dirname, "..", "..", "e2e", "fixtures");
  const findings = scanFiles(root, { dummySecrets: readDummySecrets(), denylist: readDenylist() });
  assert.deepEqual(findings, []);
});
