// The CLI that collects CI's axe and layout measurements and applies them to the baselines (no git needed).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { canonical, keyFile } = require("../../e2e/support/ratchet");

const CLI = path.join(__dirname, "ratchet-apply.js");

function setup({ a11y = {}, layout = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ratchet-apply-"));
  fs.mkdirSync(path.join(dir, "e2e"), { recursive: true });
  fs.writeFileSync(path.join(dir, "e2e/a11y-baseline.json"), canonical(a11y));
  fs.writeFileSync(path.join(dir, "e2e/layout-baseline.json"), canonical(layout));
  return dir;
}
const run = (dir, ...args) => spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });
const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const read = (dir, name) => fs.readFileSync(path.join(dir, name), "utf8");
const baseline = (dir, kind) => JSON.parse(read(dir, `e2e/${kind}-baseline.json`));

// One measurement file as the specs' recordActual writes it.
function measurement(root, kind, key, counts, file = keyFile(key), extra = {}) {
  fs.mkdirSync(path.join(root, kind), { recursive: true });
  fs.writeFileSync(path.join(root, kind, file), JSON.stringify({ key, counts, ...extra }));
}
// A collected directory as --collect writes it.
function actualDir(dir, a11y, layout) {
  const out = path.join(dir, "actual");
  fs.mkdirSync(out, { recursive: true });
  if (a11y !== undefined) fs.writeFileSync(path.join(out, "a11y.json"), canonical(a11y));
  if (layout !== undefined) fs.writeFileSync(path.join(out, "layout.json"), canonical(layout));
  return out;
}

test("collect merges the measurements of both kinds and keeps clean keys", () => {
  const dir = setup();
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "projects|role5", { "color-contrast": 4, "image-alt": 1 });
    measurement(raw, "a11y", "projects|role1", { "color-contrast": 2 });
    measurement(raw, "a11y", "home|role5", {});
    measurement(raw, "layout", "projects|role5|360", { overflow: 1 });
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(
      read(dir, "out/a11y.json"),
      canonical({ "home|role5": {}, "projects|role1": { "color-contrast": 2 }, "projects|role5": { "color-contrast": 4, "image-alt": 1 } }),
    );
    assert.equal(read(dir, "out/layout.json"), canonical({ "projects|role5|360": { overflow: 1 } }));
    assert.match(r.stdout, /a11y: 3 keys measured, 2 with violations/);
    assert.match(r.stdout, /layout: 1 keys measured, 1 with violations/);
    assert.match(r.stdout, /color-contrast \(6\)/);
    assert.match(r.stdout, /overflow \(1\)/);
  } finally {
    cleanup(dir);
  }
});

test("collect lists at most the five most frequent rules per kind, most frequent first", () => {
  const dir = setup();
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "v|role5", { r1: 1, r2: 2, r3: 3, r4: 4, r5: 5, r6: 6, r7: 7 });
    fs.mkdirSync(path.join(raw, "layout")); // measured, nothing to report
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /r7 \(7\), r6 \(6\), r5 \(5\), r4 \(4\), r3 \(3\)(?!,)/);
    assert.doesNotMatch(r.stdout, /r2 \(2\)/);
    assert.equal(read(dir, "out/layout.json"), "{}\n");
  } finally {
    cleanup(dir);
  }
});

test("collect fails closed on malformed or tampered measurement files and on none at all", () => {
  const mk = (fn) => {
    const dir = setup();
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "ok|role5", { x: 1 });
    fn(raw);
    const r = run(dir, "--collect", "raw", "--out", "out");
    const wrote = fs.existsSync(path.join(dir, "out"));
    cleanup(dir);
    return { ...r, wrote };
  };
  const bad = [
    ["not JSON", (raw) => fs.writeFileSync(path.join(raw, "a11y", "0000000000000000.json"), "{oops")],
    ["negative count", (raw) => measurement(raw, "a11y", "n|role5", { x: -1 })],
    ["fractional count", (raw) => measurement(raw, "a11y", "n|role5", { x: 0.5 })],
    ["counts not an object", (raw) => measurement(raw, "a11y", "n|role5", [1])],
    ["file name does not match its key", (raw) => measurement(raw, "a11y", "n|role5", { x: 1 }, "ffffffffffffffff.json")],
    ["a record without a key", (raw) => fs.writeFileSync(path.join(raw, "a11y", "1111111111111111.json"), JSON.stringify({ counts: {} }))],
  ];
  for (const [name, fn] of bad) {
    const r = mk(fn);
    assert.equal(r.status, 1, `${name}: ${r.stdout}${r.stderr}`);
    assert.equal(r.wrote, false, `${name}: nothing is written`);
  }
  const dir = setup();
  try {
    const none = run(dir, "--collect", "nothing-here", "--out", "out");
    assert.equal(none.status, 1);
    assert.match(none.stderr + none.stdout, /no measurements/);
    fs.mkdirSync(path.join(dir, "empty"));
    assert.equal(run(dir, "--collect", "empty", "--out", "out").status, 1);
  } finally {
    cleanup(dir);
  }
});

test("apply lowers a count and removes a zero", () => {
  const dir = setup({ a11y: { "p|role5": { "color-contrast": 4, "image-alt": 1 }, "q|role5": { label: 2 } } });
  try {
    const out = actualDir(dir, { "p|role5": { "color-contrast": 3 }, "q|role5": { label: 2 } }, {});
    const r = run(dir, "--actual", out);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "p|role5": { "color-contrast": 3 }, "q|role5": { label: 2 } }));
    assert.match(r.stdout, /p\|role5 color-contrast: 4 -> 3/);
    assert.match(r.stdout, /p\|role5 image-alt: 1 -> 0/);
  } finally {
    cleanup(dir);
  }
});

test("apply drops a key whose last violation is gone", () => {
  const dir = setup({ a11y: { "p|role5": { label: 1 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": {} }, {}));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), "{}\n");
  } finally {
    cleanup(dir);
  }
});

test("apply refuses growth without --allow-growth, lists it and writes nothing", () => {
  const dir = setup({ a11y: { "p|role5": { x: 1, y: 3 } } , layout: { "p|role5|360": { overflow: 1 } } });
  try {
    // a11y has a decrease and a growth, layout a decrease: all or nothing
    const out = actualDir(dir, { "p|role5": { x: 2, y: 1 } }, { "p|role5|360": {} });
    const before = [read(dir, "e2e/a11y-baseline.json"), read(dir, "e2e/layout-baseline.json")];
    const r = run(dir, "--actual", out);
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /p\|role5 x: 1 -> 2/);
    assert.deepEqual([read(dir, "e2e/a11y-baseline.json"), read(dir, "e2e/layout-baseline.json")], before);
  } finally {
    cleanup(dir);
  }
});

test("apply treats a new key with counts as growth, and a new clean key as nothing", () => {
  const dir = setup();
  try {
    const refused = run(dir, "--actual", actualDir(dir, { "new|role5": { x: 1 }, "clean|role5": {} }, {}));
    assert.equal(refused.status, 1);
    assert.match(refused.stdout + refused.stderr, /new\|role5 x: 0 -> 1/);
    assert.doesNotMatch(refused.stdout + refused.stderr, /clean\|role5/);
    const allowed = run(dir, "--actual", path.join(dir, "actual"), "--allow-growth");
    assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "new|role5": { x: 1 } }));
  } finally {
    cleanup(dir);
  }
});

test("--allow-growth accepts a higher count and still lowers the others", () => {
  const dir = setup({ a11y: { "p|role5": { x: 1, y: 3 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 2, y: 1 } }, {}), "--allow-growth");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "p|role5": { x: 2, y: 1 } }));
  } finally {
    cleanup(dir);
  }
});

test("--init writes the measurement into an empty baseline", () => {
  const dir = setup();
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 2 }, "clean|role5": {} }, { "p|role5|360": { overflow: 1 } }), "--init");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "p|role5": { x: 2 } }));
    assert.equal(read(dir, "e2e/layout-baseline.json"), canonical({ "p|role5|360": { overflow: 1 } }));
  } finally {
    cleanup(dir);
  }
});

test("--init refuses a non-empty baseline, in either file, and writes nothing", () => {
  const dir = setup({ layout: { "p|role5|360": { overflow: 1 } } });
  try {
    const out = actualDir(dir, { "p|role5": { x: 2 } }, {});
    const r = run(dir, "--actual", out, "--init");
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /--init/);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), "{}\n");
  } finally {
    cleanup(dir);
  }
});

test("--prune removes a key that was not measured", () => {
  const dir = setup({ a11y: { "gone|role5": { x: 1 }, "kept|role5": { x: 1 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "kept|role5": { x: 1 } }, {}), "--prune");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "kept|role5": { x: 1 } }));
    assert.match(r.stdout, /gone\|role5 removed/);
  } finally {
    cleanup(dir);
  }
});

test("apply leaves keys that were not measured (without --prune)", () => {
  const dir = setup({ a11y: { "gone|role5": { x: 1 }, "kept|role5": { x: 2 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "kept|role5": { x: 1 } }, {}));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), canonical({ "gone|role5": { x: 1 }, "kept|role5": { x: 1 } }));
  } finally {
    cleanup(dir);
  }
});

test("apply with nothing to change reports it and leaves the files alone", () => {
  const dir = setup({ a11y: { "p|role5": { x: 1 } } });
  try {
    const before = read(dir, "e2e/a11y-baseline.json");
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 1 } }, {}));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no change/);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), before);
  } finally {
    cleanup(dir);
  }
});

test("apply fails closed on a missing or malformed measurement and on a malformed baseline", () => {
  const dir = setup({ a11y: { "p|role5": { x: 3 } } });
  try {
    const before = read(dir, "e2e/a11y-baseline.json");
    // one of the two files is missing: not "nothing measured"
    assert.equal(run(dir, "--actual", actualDir(dir, { "p|role5": {} }, undefined)).status, 1);
    // a negative count is not a measurement
    fs.rmSync(path.join(dir, "actual"), { recursive: true });
    assert.equal(run(dir, "--actual", actualDir(dir, { "p|role5": { x: -1 } }, {})).status, 1);
    // not JSON
    fs.writeFileSync(path.join(dir, "actual", "a11y.json"), "{oops");
    assert.equal(run(dir, "--actual", path.join(dir, "actual")).status, 1);
    // a directory that does not exist
    assert.equal(run(dir, "--actual", path.join(dir, "no-such-dir")).status, 1);
    assert.equal(read(dir, "e2e/a11y-baseline.json"), before);
    // a malformed baseline file
    fs.writeFileSync(path.join(dir, "e2e/a11y-baseline.json"), '{"p|role5":{"x":0}}\n');
    assert.equal(run(dir, "--actual", actualDir(dir, { "p|role5": {} }, {})).status, 1);
  } finally {
    cleanup(dir);
  }
});

test("usage errors exit 2", () => {
  const dir = setup();
  try {
    for (const args of [
      [],
      ["--bogus"],
      ["--actual"],
      ["--collect", "raw"],
      ["--collect", "raw", "--out", "out", "--actual", "a"],
      ["--actual", "a", "--out", "o"],
      ["--collect", "raw", "--out", "out", "--init"],
      ["--actual", "a", "--init", "--allow-growth"],
      ["--actual", "a", "--init", "--prune"],
    ]) {
      const r = run(dir, ...args);
      assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    }
  } finally {
    cleanup(dir);
  }
});

test("collect refuses a measurement directory that lacks a kind, and --prune can then not wipe that baseline", () => {
  const dir = setup({ layout: { "k|role1|360": { y: 4 } } });
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "p|role5", { x: 1 }); // the layout specs never ran: no layout/ directory
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /layout/);
    assert.equal(fs.existsSync(path.join(dir, "out")), false, "nothing is written");
    // and the other way round
    const dir2 = setup({ a11y: { "k|role1": { y: 4 } } });
    try {
      measurement(path.join(dir2, "raw"), "layout", "p|role5|360", { overflow: 1 });
      const r2 = run(dir2, "--collect", "raw", "--out", "out");
      assert.equal(r2.status, 1, r2.stdout + r2.stderr);
      assert.match(r2.stdout + r2.stderr, /a11y/);
    } finally {
      cleanup(dir2);
    }
    // a baseline is still intact (no out dir to prune with)
    assert.equal(read(dir, "e2e/layout-baseline.json"), canonical({ "k|role1|360": { y: 4 } }));
  } finally {
    cleanup(dir);
  }
});

test("a kind whose directory is present but has no key is fine (a view set with nothing to check)", () => {
  const dir = setup();
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "p|role5", {});
    fs.mkdirSync(path.join(raw, "layout"));
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(dir, "out/layout.json"), "{}\n");
    assert.match(r.stdout, /layout: 0 keys measured/);
  } finally {
    cleanup(dir);
  }
});

test("collect refuses a measurement whose key is __proto__ (it used to be dropped silently)", () => {
  const dir = setup();
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "a11y", "ok|role5", { x: 1 });
    measurement(raw, "layout", "ok|role5|360", {});
    measurement(raw, "a11y", "__proto__", { x: 1 });
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /__proto__/);
    assert.equal(fs.existsSync(path.join(dir, "out")), false);
  } finally {
    cleanup(dir);
  }
});

test("collect refuses a key with a control character and never prints it raw", () => {
  const dir = setup();
  try {
    const raw = path.join(dir, "raw");
    measurement(raw, "layout", "ok|role5|360", {});
    measurement(raw, "a11y", "a\n::error::injected", { x: 1 });
    const r = run(dir, "--collect", "raw", "--out", "out");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /^::error::/m);
  } finally {
    cleanup(dir);
  }
});

test("--init refuses when only the a11y baseline is filled", () => {
  const dir = setup({ a11y: { "p|role5": { x: 1 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 1 } }, { "p|role5|360": { overflow: 1 } }), "--init");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /a11y-baseline\.json/);
    assert.equal(read(dir, "e2e/layout-baseline.json"), "{}\n");
  } finally {
    cleanup(dir);
  }
});

test("--init tells the user that the commit needs a Ratchet-growth trailer", () => {
  const dir = setup();
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 2 } }, {}), "--init");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /Ratchet-growth: starting baselines measured in CI/);
  } finally {
    cleanup(dir);
  }
});

test("collect refuses records of different commits, or a mix of stamped and unstamped records", () => {
  const dir = setup();
  try {
    const stamped = (sha) => ({ commit: sha });
    const a = "a".repeat(40);
    const b = "b".repeat(40);
    const mk = (name, records) => {
      const raw = path.join(dir, name);
      records.forEach(([kind, key, extra], i) => measurement(raw, kind, key, { x: i + 1 }, undefined, extra));
      return run(dir, "--collect", name, "--out", `out-${name}`);
    };
    const same = mk("same", [["a11y", "k1", stamped(a)], ["a11y", "k2", stamped(a)], ["layout", "k3|360", stamped(a)]]);
    assert.equal(same.status, 0, same.stdout + same.stderr);
    const mixed = mk("mixed", [["a11y", "k1", stamped(a)], ["layout", "k3|360", stamped(b)]]);
    assert.equal(mixed.status, 1, mixed.stdout + mixed.stderr);
    assert.match(mixed.stdout + mixed.stderr, /commit/);
    const partial = mk("partial", [["a11y", "k1", stamped(a)], ["layout", "k3|360", {}]]);
    assert.equal(partial.status, 1, partial.stdout + partial.stderr);
    const none = mk("none", [["a11y", "k1", {}], ["layout", "k3|360", {}]]);
    assert.equal(none.status, 0, none.stdout + none.stderr);
  } finally {
    cleanup(dir);
  }
});

test("a write that fails halfway leaves both baselines as they were (all or nothing)", () => {
  const dir = setup({ a11y: { "p|role5": { x: 3 } }, layout: { "p|role5|360": { overflow: 1 } } });
  try {
    // the layout temp file cannot be created: a directory sits where it would go
    fs.mkdirSync(path.join(dir, "e2e/layout-baseline.json.tmp"));
    const before = [read(dir, "e2e/a11y-baseline.json"), read(dir, "e2e/layout-baseline.json")];
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 1 } }, { "p|role5|360": {} }));
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.deepEqual([read(dir, "e2e/a11y-baseline.json"), read(dir, "e2e/layout-baseline.json")], before);
    assert.equal(fs.existsSync(path.join(dir, "e2e/a11y-baseline.json.tmp")), false, "no temp file is left behind");
  } finally {
    cleanup(dir);
  }
});

test("a successful apply leaves no temp file", () => {
  const dir = setup({ a11y: { "p|role5": { x: 3 } }, layout: { "p|role5|360": { overflow: 1 } } });
  try {
    const r = run(dir, "--actual", actualDir(dir, { "p|role5": { x: 1 } }, { "p|role5|360": {} }));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(fs.readdirSync(path.join(dir, "e2e")).sort(), ["a11y-baseline.json", "layout-baseline.json"]);
  } finally {
    cleanup(dir);
  }
});
