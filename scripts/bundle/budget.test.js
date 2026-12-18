const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { measureBuild, budgetFrom, checkBudget, budgetGrowth } = require("./budget");

const B = { mainJsGzip: 100, totalJsGzip: 500, totalCssGzip: 50 };

test("within budget passes", () => {
  assert.deepEqual(checkBudget(B, B), { failures: [], warnings: [] });
});

test("main bundle over budget fails", () => {
  assert.deepEqual(checkBudget({ ...B, mainJsGzip: 101 }, B).failures, ["main.js gzip 101 B > budget 100 B"]);
});

test("all js over budget fails", () => {
  assert.deepEqual(checkBudget({ ...B, totalJsGzip: 501 }, B).failures, ["all js gzip 501 B > budget 500 B"]);
});

test("all css over budget fails", () => {
  assert.deepEqual(checkBudget({ ...B, totalCssGzip: 51 }, B).failures, ["all css gzip 51 B > budget 50 B"]);
});

test("over budget but not bigger than the base is a warning", () => {
  const sizes = { ...B, mainJsGzip: 101 };
  assert.deepEqual(checkBudget(sizes, B, sizes), {
    failures: [],
    warnings: ["main.js gzip 101 B > budget 100 B, but the base is already at 101 B: this branch does not grow it"],
  });
});

test("over budget and bigger than the base fails", () => {
  assert.deepEqual(checkBudget({ ...B, mainJsGzip: 102 }, B, { ...B, mainJsGzip: 101 }), {
    failures: ["main.js gzip 102 B > budget 100 B"],
    warnings: [],
  });
});

test("the budget is the measurement plus 2 percent, rounded up", () => {
  assert.deepEqual(budgetFrom({ mainJsGzip: 943326, totalJsGzip: 2512596, totalCssGzip: 95348 }), {
    mainJsGzip: 962193,
    totalJsGzip: 2562848,
    totalCssGzip: 97255,
  });
});

test("a budget that rises against the base is reported", () => {
  assert.deepEqual(budgetGrowth(B, { ...B, mainJsGzip: 110, totalCssGzip: 40 }), ["budget main.js gzip 100 B -> 110 B"]);
});

test("sizes are measured per file with gzip level 9", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-test-"));
  try {
    fs.mkdirSync(path.join(dir, "static/js"), { recursive: true });
    fs.mkdirSync(path.join(dir, "static/css"), { recursive: true });
    const mainBytes = Buffer.from("var a=1;".repeat(50));
    fs.writeFileSync(path.join(dir, "static/js/main.0a1b2c.js"), mainBytes);
    fs.writeFileSync(path.join(dir, "static/js/12.3f4e.chunk.js"), "x");
    fs.writeFileSync(path.join(dir, "static/js/main.0a1b2c.js.LICENSE.txt"), "license");
    fs.writeFileSync(path.join(dir, "static/css/main.9z.css"), "a{b:c}");
    const m = measureBuild(dir);
    const gz = (b) => zlib.gzipSync(b, { level: 9 }).length;
    assert.equal(m.sizes.mainJsGzip, gz(mainBytes));
    assert.equal(m.sizes.totalJsGzip, gz(mainBytes) + gz(Buffer.from("x")));
    assert.equal(m.sizes.totalCssGzip, gz(Buffer.from("a{b:c}")));
    assert.equal(m.files.length, 3);
    assert.equal(m.node, process.version);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a build directory without static/js is an error", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-test-"));
  try {
    assert.throws(() => measureBuild(dir), /no static\/js/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
