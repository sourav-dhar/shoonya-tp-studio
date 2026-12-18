const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");
const { pinPlan } = require("./characterization");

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
