const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const CLI = path.join(__dirname, "flaky-report.js");
const run = (...args) => spawnSync("node", [CLI, ...args], { encoding: "utf8" });

function emptyReport() {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "flaky-")), "r.json");
  fs.writeFileSync(f, JSON.stringify({ config: { rootDir: "/r/e2e" }, suites: [] }));
  return f;
}

test("a missing report with --fail is an error, not a pass", () => {
  const r = run("/nonexistent/report.json", "--fail");
  assert.equal(r.status, 2);
});

test("a missing report without --fail stays informational", () => {
  assert.equal(run("/nonexistent/report.json").status, 0);
});

test("an unreadable base ref with --fail is an error, not a pass", () => {
  const r = run(emptyReport(), "--fail", "--base", "refs/nope/not-a-ref");
  assert.equal(r.status, 2);
});

test("a readable base ref with no flaky tests passes", () => {
  assert.equal(run(emptyReport(), "--fail", "--base", "HEAD").status, 0);
});

test("a flaky test in a spec the branch did not change names the command to record the issue", () => {
  const report = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "flaky-")), "r.json");
  fs.writeFileSync(report, JSON.stringify({ suites: [{ file: "a.spec.js", specs: [{ title: "t", file: "a.spec.js", tests: [{ status: "flaky", projectName: "desktop" }] }] }] }));
  const r = run(report, "--fail", "--base", "HEAD");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /npm run handoff:new -- issue --task <task-id>/);
  assert.doesNotMatch(r.stdout, /open a KNOWN-ISSUES row/);
});

// A temporary repository whose one commit adds e2e-real/a.spec.js on top of `base`.
function changedRealSpec() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flaky-repo-"));
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, encoding: "utf8" });
  git("init", "-q", "-b", "master");
  git("commit", "-q", "--allow-empty", "-m", "base");
  git("branch", "base");
  fs.mkdirSync(path.join(dir, "e2e-real"));
  fs.writeFileSync(path.join(dir, "e2e-real", "a.spec.js"), "x\n");
  git("add", "-A");
  git("commit", "-q", "-m", "spec");
  return dir;
}

test("a flaky real-backend test in a spec the branch changed fails the run, and the warning names e2e-real/", () => {
  const dir = changedRealSpec();
  const report = path.join(dir, "r.json");
  fs.writeFileSync(report, JSON.stringify({ config: { rootDir: path.join(dir, "e2e-real") }, suites: [{ file: "a.spec.js", specs: [{ title: "t", file: "a.spec.js", tests: [{ status: "flaky", projectName: "real" }] }] }] }));
  const r = spawnSync("node", [CLI, report, "--fail", "--base", "base"], { encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /::warning file=e2e-real\/a\.spec\.js,/);
});
