// Unit tests of the rule-count ratchet (run with npm run test:scripts; Playwright loads only *.spec.js, P-31).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const r = require("./ratchet");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ratchet-"));
const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

// Runs fn with CI_REPO_ROOT pointing at a temporary repository root.
function inRepo(files, fn) {
  const dir = tmp();
  const before = process.env.CI_REPO_ROOT;
  process.env.CI_REPO_ROOT = dir;
  try {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), text);
    }
    return fn(dir);
  } finally {
    if (before === undefined) delete process.env.CI_REPO_ROOT;
    else process.env.CI_REPO_ROOT = before;
    cleanup(dir);
  }
}

test("a new rule is added", () => {
  assert.deepEqual(r.ratchet({ "a|role1": { x: 1 } }, "a|role1", { x: 1, y: 2 }), { added: ["y: 0 -> 2"], fixed: [] });
});

test("a second instance of an existing rule is added", () => {
  assert.deepEqual(r.ratchet({ "a|role1": { x: 1 } }, "a|role1", { x: 2 }), { added: ["x: 1 -> 2"], fixed: [] });
});

test("a fixed violation is reported", () => {
  assert.deepEqual(r.ratchet({ "a|role1": { x: 1 } }, "a|role1", {}), { added: [], fixed: ["x: 1 -> 0"] });
  assert.deepEqual(r.ratchet({ "a|role1": { x: 3 } }, "a|role1", { x: 1 }), { added: [], fixed: ["x: 3 -> 1"] });
});

test("an equal measurement is neither added nor fixed", () => {
  assert.deepEqual(r.ratchet({ "a|role1": { x: 2 } }, "a|role1", { x: 2, z: 0 }), { added: [], fixed: [] });
});

test("a key missing from the baseline means none allowed", () => {
  assert.deepEqual(r.ratchet({}, "new|role5", { x: 1 }), { added: ["x: 0 -> 1"], fixed: [] });
  assert.deepEqual(r.ratchet({}, "new|role5", {}), { added: [], fixed: [] });
  // inherited properties are not baseline entries
  assert.deepEqual(r.ratchet({}, "constructor", { x: 1 }), { added: ["x: 0 -> 1"], fixed: [] });
  assert.deepEqual(r.ratchet({}, "toString", {}), { added: [], fixed: [] });
});

test("growth and a fix in the same key are both listed, sorted by rule id", () => {
  assert.deepEqual(r.ratchet({ k: { b: 1, a: 1 } }, "k", { z: 1, b: 2, y: 3 }), {
    added: ["b: 1 -> 2", "y: 0 -> 3", "z: 0 -> 1"],
    fixed: ["a: 1 -> 0"],
  });
});

test("another key's entry never decides this key", () => {
  assert.deepEqual(r.ratchet({ other: { x: 5 } }, "k", { x: 5 }), { added: ["x: 0 -> 5"], fixed: [] });
});

test("malformed measurements and baselines fail closed", () => {
  for (const bad of [null, [], "x", 3, { x: -1 }, { x: 1.5 }, { x: "2" }, { x: NaN }, { x: Infinity }, { x: null }, { "": 1 }, JSON.parse('{"__proto__": 1}')]) {
    assert.throws(() => r.ratchet({}, "k", bad), /counts|rule/i, JSON.stringify(bad));
    assert.throws(() => r.normalise(bad), /counts|rule/i, JSON.stringify(bad));
  }
  assert.throws(() => r.ratchet(null, "k", {}), /baseline/);
  assert.throws(() => r.ratchet([], "k", {}), /baseline/);
  assert.throws(() => r.ratchet({ k: [1] }, "k", {}), /counts/);
  assert.throws(() => r.ratchet({ k: { x: -2 } }, "k", {}), /counts/);
  assert.throws(() => r.ratchet({}, "", {}), /key/);
  assert.throws(() => r.ratchet({}, 5, {}), /key/);
});

test("normalise drops zeros and sorts", () => {
  const out = r.normalise({ b: 2, a: 1, z: 0 });
  assert.deepEqual(out, { a: 1, b: 2 });
  assert.deepEqual(Object.keys(out), ["a", "b"]);
  assert.deepEqual(r.normalise({}), {});
});

test("canonical output is stable: sorted at every level, two spaces, trailing newline", () => {
  const text = r.canonical({ "b|role1": { y: 1, x: 2 }, "a|role5": { z: 3 } });
  assert.equal(text, '{\n  "a|role5": {\n    "z": 3\n  },\n  "b|role1": {\n    "x": 2,\n    "y": 1\n  }\n}\n');
  assert.equal(r.canonical(JSON.parse(text)), text);
  assert.equal(r.canonical({}), "{}\n");
});

test("validateBaseline accepts the canonical shape and names every problem otherwise", () => {
  assert.deepEqual(r.validateBaseline({}), []);
  assert.deepEqual(r.validateBaseline({ "a|role5": { x: 1, y: 7 } }), []);
  const cases = [
    [null, /object/],
    [[], /object/],
    [{ a: {} }, /empty entry/],
    [{ a: { x: 0 } }, /zero/],
    [{ a: { x: -1 } }, /positive integer/],
    [{ a: { x: 1.5 } }, /positive integer/],
    [{ a: { x: "1" } }, /positive integer/],
    [{ a: [1] }, /object/],
    [{ a: 3 }, /object/],
    [JSON.parse('{"__proto__": {"x": 1}}'), /__proto__/],
    [{ a: JSON.parse('{"__proto__": 1}') }, /__proto__/],
  ];
  for (const [value, re] of cases) {
    const problems = r.validateBaseline(value);
    assert.ok(problems.length > 0, JSON.stringify(value));
    assert.match(problems.join("\n"), re, JSON.stringify(value));
  }
});

test("isCanonical is true only for byte-identical canonical text", () => {
  assert.equal(r.isCanonical("{}\n"), true);
  assert.equal(r.isCanonical('{\n  "a": {\n    "x": 1\n  }\n}\n'), true);
  assert.equal(r.isCanonical("{}"), false); // no trailing newline
  assert.equal(r.isCanonical('{"a":{"x":1}}\n'), false); // not indented
  assert.equal(r.isCanonical('{\n  "b": {\n    "x": 1\n  },\n  "a": {\n    "x": 1\n  }\n}\n'), false); // unsorted
  assert.equal(r.isCanonical('{\n    "a": {\n        "x": 1\n    }\n}\n'), false); // four spaces
  assert.equal(r.isCanonical("not json"), false);
  assert.equal(r.isCanonical(""), false);
});

test("recordActual writes one file per key and a retry overwrites it", () => {
  const dir = tmp();
  try {
    const f1 = r.recordActual("a11y", "projects|role5", { "color-contrast": 3, zero: 0 }, dir);
    const f2 = r.recordActual("a11y", "projects|role1", {}, dir);
    assert.notEqual(f1, f2);
    assert.equal(path.dirname(f1), path.join(dir, "a11y"));
    assert.match(path.basename(f1), /^[0-9a-f]{16}\.json$/);
    assert.equal(path.basename(f1), r.keyFile("projects|role5"));
    assert.deepEqual(JSON.parse(fs.readFileSync(f1, "utf8")), { counts: { "color-contrast": 3 }, key: "projects|role5" });
    // a retry of the same test measures again: same file, new content
    const again = r.recordActual("a11y", "projects|role5", { "color-contrast": 2 }, dir);
    assert.equal(again, f1);
    assert.deepEqual(JSON.parse(fs.readFileSync(f1, "utf8")).counts, { "color-contrast": 2 });
    assert.equal(fs.readdirSync(path.join(dir, "a11y")).length, 2);
    // a layout measurement of the same key lives apart
    const l = r.recordActual("layout", "projects|role5", { overflow: 1 }, dir);
    assert.equal(path.dirname(l), path.join(dir, "layout"));
    assert.equal(fs.readFileSync(f1, "utf8"), r.canonical({ counts: { "color-contrast": 2 }, key: "projects|role5" }));
  } finally {
    cleanup(dir);
  }
});

test("recordActual refuses an unknown kind, an empty key and malformed counts", () => {
  const dir = tmp();
  try {
    assert.throws(() => r.recordActual("visual", "k", {}, dir), /kind/);
    assert.throws(() => r.recordActual("a11y", "", {}, dir), /key/);
    assert.throws(() => r.recordActual("a11y", "k", { x: -1 }, dir), /counts/);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    cleanup(dir);
  }
});

test("readBaseline reads the file of its kind and refuses malformed content", () => {
  const good = r.canonical({ "a|role5": { x: 2 } });
  inRepo({ "e2e/a11y-baseline.json": good, "e2e/layout-baseline.json": "{}\n" }, () => {
    assert.deepEqual(r.readBaseline("a11y"), { "a|role5": { x: 2 } });
    assert.deepEqual(r.readBaseline("layout"), {});
    assert.throws(() => r.readBaseline("visual"), /kind/);
  });
  inRepo({ "e2e/a11y-baseline.json": "{not json" }, () => assert.throws(() => r.readBaseline("a11y"), /a11y-baseline\.json/));
  inRepo({ "e2e/a11y-baseline.json": "[]\n" }, () => assert.throws(() => r.readBaseline("a11y"), /object/));
  inRepo({ "e2e/a11y-baseline.json": '{"a":{"x":0}}\n' }, () => assert.throws(() => r.readBaseline("a11y"), /zero/));
  inRepo({}, () => assert.throws(() => r.readBaseline("a11y"), /ENOENT|a11y-baseline\.json/));
});

test("writeBaselineKey (RATCHET_WRITE) sets, replaces and removes one key, keeping the file canonical", () => {
  inRepo({ "e2e/layout-baseline.json": r.canonical({ "b|role1|360": { overflow: 1 } }) }, (dir) => {
    r.writeBaselineKey("layout", "a|role5|360", { overflow: 1, zero: 0 });
    const file = path.join(dir, "e2e/layout-baseline.json");
    assert.equal(fs.readFileSync(file, "utf8"), r.canonical({ "a|role5|360": { overflow: 1 }, "b|role1|360": { overflow: 1 } }));
    r.writeBaselineKey("layout", "b|role1|360", {});
    assert.equal(fs.readFileSync(file, "utf8"), r.canonical({ "a|role5|360": { overflow: 1 } }));
    assert.throws(() => r.writeBaselineKey("layout", "a|role5|360", { overflow: -1 }), /counts/);
  });
  inRepo({}, (dir) => {
    r.writeBaselineKey("a11y", "k", { x: 1 });
    assert.equal(fs.readFileSync(path.join(dir, "e2e/a11y-baseline.json"), "utf8"), r.canonical({ k: { x: 1 } }));
  });
});
