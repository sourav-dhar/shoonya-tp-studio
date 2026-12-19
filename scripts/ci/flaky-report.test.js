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
