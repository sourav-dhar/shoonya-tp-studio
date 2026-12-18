const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");
const { pinPlan, pinnedRunOk, rewrittenPins, judgeRewrites } = require("./characterization");

const A = "a".repeat(40);
const Bsha = "b".repeat(40);
const C = "c".repeat(40);
const ALLOWED = "pin commits may only add tests, snapshots, test helpers, e2e files and the counts file";

test("only pin commits are collected", () => {
  const plan = pinPlan(
    [
      { sha: A, subject: "test(3a-1): pin header", files: ["src/ui/Header.test.jsx"] },
      { sha: Bsha, subject: "fix(3a-3): brand link", files: ["src/ui/Header.jsx", "src/ui/Header.test.jsx"] },
      { sha: C, subject: "style(3a-3b): bar", files: ["src/ui/Bar.jsx"] },
    ],
    [],
  );
  assert.equal(plan.pins, 1);
  assert.deepEqual(plan.jest, ["src/ui/Header.test.jsx"]);
  assert.deepEqual(plan.copy, [{ path: "src/ui/Header.test.jsx", sha: A }]);
  assert.deepEqual(plan.violations, []);
});

test("e2e files and the counts file are allowed and not run", () => {
  const plan = pinPlan(
    [{ sha: A, subject: "test(3a-1): pin header", files: ["e2e/x.spec.js", "docs/handoff/test-baseline.json"] }],
    [],
  );
  assert.deepEqual(plan.jest, []);
  assert.deepEqual(plan.copy, []);
  assert.deepEqual(plan.violations, []);
});

test("test helpers changed on the branch are copied from HEAD but not run", () => {
  const plan = pinPlan([], ["src/test-utils/http.js", "src/ui/Header.jsx"]);
  assert.ok(plan.copy.some((c) => c.path === "src/test-utils/http.js" && c.sha === "HEAD"));
  assert.ok(!plan.copy.some((c) => c.path === "src/ui/Header.jsx"));
  assert.deepEqual(plan.jest, []);
});

test("snapshots of pinned tests are copied", () => {
  const plan = pinPlan(
    [{ sha: A, subject: "test(3a-1): pin header", files: ["src/ui/__snapshots__/Header.test.jsx.snap"] }],
    [],
  );
  assert.deepEqual(plan.copy, [{ path: "src/ui/__snapshots__/Header.test.jsx.snap", sha: A }]);
  assert.deepEqual(plan.jest, []);
});

test("a pin commit that changes app code is a violation", () => {
  const plan = pinPlan([{ sha: A, subject: "test(3a-1): pin header", files: ["src/ui/Header.jsx"] }], []);
  assert.deepEqual(plan.violations, [`aaaaaaa test(3a-1): pin header: changes src/ui/Header.jsx (${ALLOWED})`]);
});

test("the last pin commit's version of a file is used", () => {
  const plan = pinPlan(
    [
      { sha: A, subject: "test(3a-1): pin header", files: ["src/ui/Header.test.jsx"] },
      { sha: Bsha, subject: "test(3a-1): pin header more", files: ["src/ui/Header.test.jsx"] },
    ],
    [],
  );
  assert.deepEqual(plan.copy, [{ path: "src/ui/Header.test.jsx", sha: Bsha }]);
  assert.deepEqual(plan.jest, ["src/ui/Header.test.jsx"]);
});

// What Jest's JSON report must show for the pinned run: every file ran, every test passed, none skipped.
const REPORT = { numTotalTestSuites: 2, numTotalTests: 5, numPassedTests: 5, numPendingTests: 0, numTodoTests: 0 };

test("a run where every pinned test passed is accepted", () => {
  assert.deepEqual(pinnedRunOk(REPORT, 2), { ok: true, reason: "" });
});

test("a pinned file with only skipped tests is not a pin", () => {
  const r = pinnedRunOk({ ...REPORT, numPassedTests: 4, numPendingTests: 1 }, 2);
  assert.equal(r.ok, false);
  assert.match(r.reason, /skipped/);
});

test("todo tests are not a pin", () => {
  assert.equal(pinnedRunOk({ ...REPORT, numPassedTests: 4, numTodoTests: 1 }, 2).ok, false);
});

test("a run without any test is not a pin", () => {
  const r = pinnedRunOk({ ...REPORT, numTotalTests: 0, numPassedTests: 0 }, 2);
  assert.equal(r.ok, false);
  assert.match(r.reason, /no test/);
});

test("a failed test is not a pin", () => {
  assert.equal(pinnedRunOk({ ...REPORT, numPassedTests: 4 }, 2).ok, false);
});

test("a run with fewer suites than pinned files is not a pin", () => {
  const r = pinnedRunOk(REPORT, 3);
  assert.equal(r.ok, false);
  assert.match(r.reason, /3 test files/);
});

test("a pinned file rewritten after its pin commit is reported", () => {
  const files = { [`${A}:src/a.test.js`]: "old", "HEAD:src/a.test.js": "new", [`${A}:src/b.test.js`]: "same", "HEAD:src/b.test.js": "same" };
  const read = (sha, p) => (`${sha}:${p}` in files ? files[`${sha}:${p}`] : null);
  const copy = [
    { path: "src/a.test.js", sha: A },
    { path: "src/b.test.js", sha: A },
    { path: "src/helper.js", sha: "HEAD" },
  ];
  assert.deepEqual(rewrittenPins(copy, read), ["src/a.test.js changed after its pin commit aaaaaaa"]);
});

test("a pinned file deleted after its pin commit is reported", () => {
  const read = (sha) => (sha === "HEAD" ? null : "x");
  assert.deepEqual(rewrittenPins([{ path: "src/a.test.js", sha: A }], read), ["src/a.test.js changed after its pin commit aaaaaaa"]);
});

test("a rewrite fails without a Characterization-change reason and warns with one", () => {
  const f = ["src/a.test.js changed after its pin commit aaaaaaa"];
  assert.deepEqual(judgeRewrites(f, []), { failures: f, warnings: [] });
  assert.deepEqual(judgeRewrites(f, [""]), { failures: f, warnings: [] });
  assert.deepEqual(judgeRewrites(f, ["D4 unifies navigation"]), {
    failures: [],
    warnings: [`${f[0]} (Characterization-change: D4 unifies navigation)`],
  });
});

// The CLI against a temporary repository (CI_REPO_ROOT).
const CLI = path.join(__dirname, "check-characterization.js");

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "charact-cli-"));
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "src"));
  fs.writeFileSync(path.join(dir, "src/app.js"), "export const a = 1;\n");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("branch", "base");
  return { dir, git };
}

const run = (dir, ...args) =>
  spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });

test("a branch without pin commits passes without running Jest", () => {
  const { dir, git } = repo();
  try {
    fs.writeFileSync(path.join(dir, "src/app.js"), "export const a = 2;\n");
    git("commit", "-q", "-am", "style(x): change");
    const r = run(dir, "--base", "base");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /characterization: no pin commits/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a pin commit that changes app code fails before running Jest", () => {
  const { dir, git } = repo();
  try {
    fs.writeFileSync(path.join(dir, "src/app.js"), "export const a = 2;\n");
    fs.writeFileSync(path.join(dir, "src/app.test.js"), "test('a', () => {});\n");
    git("add", "-A");
    git("commit", "-q", "-m", "test(x): pin app");
    const r = run(dir, "--base", "base");
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /test\(x\): pin app: changes src\/app\.js \(pin commits may only add/);
    assert.match(r.stdout, /characterization: FAIL \(1 pin commits change other files\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an unreadable base is an error", () => {
  const { dir } = repo();
  try {
    const r = run(dir, "--base", "refs/nope/x");
    assert.equal(r.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a pinned test rewritten by a later commit fails before running Jest", () => {
  const { dir, git } = repo();
  try {
    fs.writeFileSync(path.join(dir, "src/app.test.js"), "test('a', () => { expect(1).toBe(1); });\n");
    git("add", "-A");
    git("commit", "-q", "-m", "test(x): pin app");
    fs.writeFileSync(path.join(dir, "src/app.test.js"), "test('a', () => {});\n");
    git("commit", "-q", "-am", "style(x): loosen the test");
    const r = run(dir, "--base", "base");
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /src\/app\.test\.js changed after its pin commit/);
    assert.match(r.stdout, /characterization: FAIL/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a Characterization-change trailer turns the rewrite into a warning (then Jest is needed: no node_modules is an error)", () => {
  const { dir, git } = repo();
  try {
    fs.writeFileSync(path.join(dir, "src/app.test.js"), "test('a', () => { expect(1).toBe(1); });\n");
    git("add", "-A");
    git("commit", "-q", "-m", "test(x): pin app");
    fs.writeFileSync(path.join(dir, "src/app.test.js"), "test('a', () => {});\n");
    git("commit", "-q", "-am", "style(x): change the test\n\nCharacterization-change: D4 unifies navigation");
    const r = run(dir, "--base", "base");
    assert.match(r.stdout, /::warning::src\/app\.test\.js changed after its pin commit .*Characterization-change: D4 unifies navigation/);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /node_modules/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
