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

test("recordActual writes one file per key and a retry overwrites it", () => withEnv("GITHUB_SHA", undefined, () => {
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
}));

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

// Runs fn with process.env.<name> set to value (undefined removes it), then restores it.
function withEnv(name, value, fn) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

test("writeBaselineKey (RATCHET_WRITE) sets, replaces and removes one key, keeping the file canonical", () => withEnv("CI", undefined, () => {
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
}));

test("writeBaselineKey refuses to run when CI is set (a CI run must never write a baseline)", () => {
  inRepo({ "e2e/a11y-baseline.json": "{}\n" }, (dir) => {
    for (const value of ["true", "1", "yes"]) {
      withEnv("CI", value, () => assert.throws(() => r.writeBaselineKey("a11y", "k", { x: 1 }), /CI/));
    }
    assert.equal(fs.readFileSync(path.join(dir, "e2e/a11y-baseline.json"), "utf8"), "{}\n");
  });
});

test("writeBaselineKey refuses an empty, non-string or __proto__ key", () => withEnv("CI", undefined, () => {
  inRepo({ "e2e/a11y-baseline.json": "{}\n" }, (dir) => {
    for (const key of ["", "__proto__", 5, null, "a\nb"]) {
      assert.throws(() => r.writeBaselineKey("a11y", key, { x: 1 }), /key/, String(key));
    }
    assert.equal(fs.readFileSync(path.join(dir, "e2e/a11y-baseline.json"), "utf8"), "{}\n");
  });
}));

test("recordActual refuses an empty, non-string, __proto__ or control-character key", () => {
  const dir = tmp();
  try {
    for (const key of ["", "__proto__", 5, undefined, null, {}, "a\nb", "a\u0000b", "a\u007fb", "a\r::error::x"]) {
      assert.throws(() => r.recordActual("a11y", key, {}, dir), /key/, String(key));
    }
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    cleanup(dir);
  }
});

test("a key or a rule id with a control character is malformed (it could forge a workflow command)", () => {
  const evil = "a\n::error::injected";
  assert.throws(() => r.ratchet({}, evil, {}), /key/);
  assert.throws(() => r.ratchet({}, "k", { [evil]: 1 }), /control/);
  assert.throws(() => r.normalise({ "x\ty": 1 }), /control/);
  assert.throws(() => r.normalise({ "x\u007f": 1 }), /control/);
  for (const baseline of [{ [evil]: { x: 1 } }, { k: { [evil]: 1 } }]) {
    const problems = r.validateBaseline(baseline);
    assert.ok(problems.length > 0);
    assert.match(problems.join("\n"), /control/);
    // the message itself never carries the raw control characters
    assert.doesNotMatch(problems.join("\n"), /[\u0000-\u0009\u000b-\u001f\u007f]/);
    assert.equal(problems.every((line) => !line.includes("\n")), true);
  }
});

test("recordActual stamps the commit it ran on when GITHUB_SHA is set, and only then", () => {
  const dir = tmp();
  try {
    const sha = "0123456789abcdef0123456789abcdef01234567";
    const f1 = withEnv("GITHUB_SHA", sha, () => r.recordActual("a11y", "k1", { x: 1 }, dir));
    assert.deepEqual(JSON.parse(fs.readFileSync(f1, "utf8")), { commit: sha, counts: { x: 1 }, key: "k1" });
    const f2 = withEnv("GITHUB_SHA", undefined, () => r.recordActual("a11y", "k2", { x: 1 }, dir));
    assert.deepEqual(JSON.parse(fs.readFileSync(f2, "utf8")), { counts: { x: 1 }, key: "k2" });
  } finally {
    cleanup(dir);
  }
});
