// Tests of scripts/fixtures/scan.js: the check that keeps committed fixtures clean forever.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { scanValue, scanFiles, listFiles } = require("./scan");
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

function cli(args, options = {}) {
  const env = { ...process.env, ...(options.env || {}) };
  if (!options.env || options.env.SHOONYA_FIXTURE_DENYLIST === undefined) delete env.SHOONYA_FIXTURE_DENYLIST;
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: options.cwd, env });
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

test("scan reads every file below the root, whatever its name or depth", () => {
  const dir = tempDir();
  write(dir, "a/b/c/deep.json", { x: password() });
  write(dir, "notes.txt", password());
  write(dir, "UPPER.JSON", { x: password() });
  write(dir, "legacy.json5", `{ x: '${password()}' }`);
  write(dir, "noextension", password());
  const found = scanFiles(dir);
  assert.deepEqual(
    found.map((f) => `${f.file} ${f.path} ${f.kind}`),
    [
      "UPPER.JSON $.x password",
      "a/b/c/deep.json $.x password",
      "legacy.json5 $raw password",
      "noextension $raw password",
      "notes.txt $raw password",
    ]
  );
});

test("a binary file is skipped, a symbolic link is a finding and is not followed", () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "image.png"), Buffer.concat([Buffer.from([0x89, 0x50, 0, 0x0a]), Buffer.from(password())]));
  const target = path.join(tempDir(), "outside.json");
  fs.writeFileSync(target, JSON.stringify({ x: password() }));
  fs.symlinkSync(target, path.join(dir, "link.json"));
  assert.deepEqual(scanFiles(dir), [{ file: "link.json", path: "$", kind: "symlink" }]);
});

test("a duplicate key cannot hide the first value", () => {
  const dir = tempDir();
  write(dir, "dup.json", `{"note": "${password()}", "note": "fine"}`);
  write(dir, "dup-secret.json", `{"password": "hunter2value", "password": ""}`);
  const found = scanFiles(dir);
  assert.deepEqual(found, [
    { file: "dup-secret.json", path: "$raw", kind: "secret-key" },
    { file: "dup.json", path: "$raw", kind: "password" },
  ]);
  assert.equal(JSON.stringify(found).includes("pv-"), false);
  assert.equal(JSON.stringify(found).includes("hunter2"), false);
});

test("a file that is not JSON is a finding and its content is not quoted", () => {
  const dir = tempDir();
  write(dir, "broken.json", `{"secret-looking": ${password()}`);
  const findings = scanFiles(dir);
  assert.deepEqual(findings, [
    { file: "broken.json", path: "$", kind: "invalid-json" },
    { file: "broken.json", path: "$raw", kind: "password" },
  ]);
  assert.equal(JSON.stringify(findings).includes("pv-"), false);
});

test("a value nested too deeply is a finding, not a pass or a crash", () => {
  const dir = tempDir();
  const depth = 200000;
  write(dir, "deep.json", "[".repeat(depth) + `"${password()}"` + "]".repeat(depth));
  const result = cli([dir]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^deep\.json \$\S* (invalid-json|unscannable|password)$/m);
  assert.equal(result.stdout.includes("pv-"), false);
  assert.equal(result.stderr.includes("pv-"), false);
});

test("a missing root and a root that is a file cannot be scanned", () => {
  const dir = tempDir();
  assert.throws(() => scanFiles(path.join(dir, "nope")), /the scan root is not a directory/);
  const file = write(dir, "a.json", {});
  assert.throws(() => scanFiles(file), /the scan root is not a directory/);
  assert.throws(() => listFiles(path.join(dir, "nope")), /the scan root is not a directory/);
});

test(
  "an unreadable directory is an error, not an empty result",
  { skip: process.getuid && process.getuid() === 0 ? "root can read everything" : false },
  () => {
    const dir = tempDir();
    write(dir, "locked/a.json", {});
    fs.chmodSync(path.join(dir, "locked"), 0o000);
    try {
      assert.throws(() => listFiles(dir));
    } finally {
      fs.chmodSync(path.join(dir, "locked"), 0o755);
    }
  }
);

test("the CLI exits 2 for a missing root and for a root that is a file", () => {
  const dir = tempDir();
  const file = write(dir, "a.json", {});
  for (const root of [path.join(dir, "nope"), file]) {
    const result = cli([root]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /scan: cannot scan: the scan root is not a directory/);
  }
});

test("the CLI resolves a relative root against the working directory and prints it", () => {
  const dir = tempDir();
  write(dir, "sub/a.json", { a: 1 });
  const result = cli(["sub"], { cwd: dir });
  assert.equal(result.status, 0);
  assert.match(result.stdout.split("\n")[0], /^scan: root .*sub$/);
  assert.match(result.stdout, /scan: clean \(1 files\)/);
});

test("--require-files fails when the root holds no file", () => {
  const dir = tempDir();
  assert.equal(cli([dir]).status, 0);
  const strict = cli([dir, "--require-files"]);
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /no files under the root/);
  write(dir, "a.json", {});
  assert.equal(cli([dir, "--require-files"]).status, 0);
});

test("the CLI exits 1 and never prints the value", () => {
  const dir = tempDir();
  write(dir, "ok.json", { a: 1 });
  write(dir, "dirty.json", { note: `x ${password()}` });
  const result = cli([dir]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^dirty\.json \$\.note password$/m);
  assert.equal(result.stdout.includes("pv-"), false);
  assert.equal(result.stderr.includes("pv-"), false);
});

test("the CLI says clean and exits 0 when nothing is found", () => {
  const dir = tempDir();
  write(dir, "a.json", { a: 1 });
  write(dir, "b.json", { b: "fine" });
  const result = cli([dir]);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim().split("\n").pop(), "scan: clean (2 files)");
});

test("the CLI applies the private deny list from the environment", () => {
  const dir = tempDir();
  write(dir, "a.json", { note: "mentions Private-Literal here" });
  const deny = write(tempDir(), "deny.txt", "Private-Literal\n");
  const result = cli([dir], { env: { SHOONYA_FIXTURE_DENYLIST: deny } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^a\.json \$\.note denylist$/m);
  assert.equal(result.stdout.includes("Private-Literal"), false);
});

test("the CLI exits 2 when SHOONYA_FIXTURE_DENYLIST is set but unreadable", () => {
  const dir = tempDir();
  write(dir, "a.json", { a: 1 });
  for (const bad of [path.join(tempDir(), "missing.txt"), tempDir()]) {
    const result = cli([dir], { env: { SHOONYA_FIXTURE_DENYLIST: bad } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /SHOONYA_FIXTURE_DENYLIST is set but the file cannot be read/);
    assert.equal(result.stdout.includes("scan: clean"), false);
  }
});

test("the CLI checks the committed dummy secrets", () => {
  const dir = tempDir();
  const secret = readDummySecrets()[0];
  write(dir, "a.json", { note: `the value is ${secret}` });
  const result = cli([dir]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^a\.json \$\.note dummy-secret$/m);
  assert.equal(result.stdout.includes(secret), false);
});

test("committed fixtures contain no forbidden content", () => {
  const root = path.join(__dirname, "..", "..", "e2e", "fixtures");
  // Vacuous until 3.0-4b1 commits fixtures; from then on the directory must exist and hold files (the CI step of that
  // PR runs the CLI with --require-files).
  if (!fs.existsSync(root)) return;
  const findings = scanFiles(root, { dummySecrets: readDummySecrets(), denylist: readDenylist() });
  assert.deepEqual(findings, []);
});
