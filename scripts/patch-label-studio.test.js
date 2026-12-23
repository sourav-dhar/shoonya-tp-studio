"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const SCRIPT = path.join(__dirname, "patch-label-studio.js");
const { EDITS } = require("./patch-label-studio");

// The file as published, and as the script leaves it: only the expressions it looks for.
const BROKEN = EDITS.map((edit) => edit.from).join(";");
const FIXED = EDITS.map((edit) => edit.to).join(";");

// A checkout with only the files the script touches.
function checkout({ source, version = "1.4.0" }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ls-patch-"));
  const pkg = path.join(root, "node_modules", "@heartexlabs", "label-studio");
  fs.mkdirSync(path.join(pkg, "build", "static", "js"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ version }));
  fs.writeFileSync(path.join(pkg, "build", "static", "js", "main.js"), source);
  fs.mkdirSync(path.join(root, "node_modules", ".cache"));
  fs.writeFileSync(path.join(root, "node_modules", ".cache", "stale"), "");
  return {
    root,
    main: () => fs.readFileSync(path.join(pkg, "build", "static", "js", "main.js"), "utf8"),
    cached: () => fs.existsSync(path.join(root, "node_modules", ".cache", "stale")),
  };
}

const run = (root) => spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });

test("changes each expression, and drops the build cache that holds the old file", () => {
  const c = checkout({ source: `a();${BROKEN}b();` });
  assert.equal(run(c.root).status, 0);
  assert.equal(c.main(), `a();${FIXED}b();`);
  assert.equal(c.cached(), false);
});

test("run twice it changes nothing and keeps the cache", () => {
  const c = checkout({ source: `a();${FIXED}b();` });
  assert.equal(run(c.root).status, 0);
  assert.equal(c.main(), `a();${FIXED}b();`);
  assert.equal(c.cached(), true);
});

test("finishes a copy that an older script changed only in part", () => {
  const c = checkout({ source: `${EDITS[0].to};${EDITS.slice(1).map((edit) => edit.from).join(";")}` });
  assert.equal(run(c.root).status, 0);
  assert.equal(c.main(), FIXED);
  assert.equal(c.cached(), false);
});

test("no replacement holds the expression it replaces, so that a second run can tell them apart", () => {
  for (const { name, from, to } of EDITS) assert.ok(!to.includes(from) && !from.includes(to), name);
});

for (const [name, options] of [
  ["neither expression is there", { source: "a();" }],
  ["one expression of several is missing", { source: EDITS.slice(1).map((edit) => edit.from).join(";") }],
  ["the expression is there twice", { source: `${BROKEN}${BROKEN}` }],
  ["both forms are there", { source: `${BROKEN}${FIXED}` }],
  ["another version is installed", { source: `a();${BROKEN}`, version: "1.5.0" }],
]) {
  test(`fails and changes nothing when ${name}`, () => {
    const c = checkout(options);
    const result = run(c.root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /patch-label-studio: /);
    assert.equal(c.main(), options.source);
  });
}

test("every way this repository builds or starts the app applies the patch first", () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  for (const name of ["postinstall", "prestart", "prebuild", "prebuild:e2e", "prebuild:preview"]) {
    assert.equal(scripts[name], "node scripts/patch-label-studio.js", name);
  }
});

test("the script runs on the real checkout without a change", () => {
  execFileSync(process.execPath, [SCRIPT], { cwd: ROOT });
});

// Webpack takes a package of node_modules as unchanged while its version is, so a build cache made before a change of
// this script would put the old Label Studio into the bundle again.
test("every webpack cache CI restores is named by this script as well as by the lockfile", () => {
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  const keys = ci.split("\n").filter((line) => /^\s+(?:restore-)?(?:key|keys): cra-/.test(line));
  assert.ok(keys.length >= 6, `the CRA cache keys are found: ${keys.length}`);
  for (const line of keys) {
    assert.ok(line.includes("hashFiles('package-lock.json', 'scripts/patch-label-studio.js')"), line.trim());
  }
});
