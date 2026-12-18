// Characterization check: the Jest tests of `test(<id>): pin ...` commits must pass on the unchanged base code (P1).
// Pure planning of what to copy and run; scripts/ci/check-characterization.js does the git and Jest work.
const PIN_SUBJECT = /^test\([^)]+\): pin /;
const JEST_TEST = /^src\/.+\.test\.jsx?$/;
const SNAPSHOT = /^src\/.+\/__snapshots__\/[^/]+\.snap$/;
const HELPER = /^src\/test-utils\/|^src\/setupTests\.js$|^src\/.+\/__mocks__\//;
const PIN_MAY_ALSO_CHANGE = /^e2e\/|^docs\/handoff\/test-baseline\.json$/;

const ALLOWED_TEXT = "pin commits may only add tests, snapshots, test helpers, e2e files and the counts file";

const isAllowedInPin = (f) => JEST_TEST.test(f) || SNAPSHOT.test(f) || HELPER.test(f) || PIN_MAY_ALSO_CHANGE.test(f);

// commits: oldest first, { sha, subject, files }. changedOnBranch: every file the branch changes against the base.
function pinPlan(commits, changedOnBranch) {
  const pins = commits.filter((c) => PIN_SUBJECT.test(c.subject));
  const violations = [];
  const jest = new Set();
  const lastSha = new Map();
  for (const c of pins) {
    for (const f of c.files) {
      if (!isAllowedInPin(f)) {
        violations.push(`${c.sha.slice(0, 7)} ${c.subject}: changes ${f} (${ALLOWED_TEXT})`);
      } else if (JEST_TEST.test(f)) {
        jest.add(f);
        lastSha.set(f, c.sha);
      } else if (SNAPSHOT.test(f)) {
        lastSha.set(f, c.sha);
      }
    }
  }
  const copy = [...lastSha.keys()].sort().map((p) => ({ path: p, sha: lastSha.get(p) }));
  for (const f of [...new Set(changedOnBranch)].sort()) {
    if (HELPER.test(f) && !JEST_TEST.test(f) && !lastSha.has(f)) copy.push({ path: f, sha: "HEAD" });
  }
  return { pins: pins.length, jest: [...jest].sort(), copy, violations };
}

// Is Jest's JSON report of the pinned run a real pin? Every pinned file ran and every test passed; none is skipped,
// todo or missing (a file holding only `test.skip` would otherwise pass for nothing).
function pinnedRunOk(report, expectedSuites) {
  const fail = (reason) => ({ ok: false, reason });
  if (report.numTotalTestSuites !== expectedSuites) {
    return fail(`${expectedSuites} test files were pinned, Jest ran ${report.numTotalTestSuites}`);
  }
  if (!(report.numTotalTests > 0)) return fail("no test ran in the pinned files");
  if (report.numPendingTests || report.numTodoTests) return fail("pinned tests are skipped or todo");
  if (report.numPassedTests !== report.numTotalTests) {
    return fail(`${report.numTotalTests - report.numPassedTests} pinned tests did not pass`);
  }
  return { ok: true, reason: "" };
}

// Pinned files (and snapshots) whose content at HEAD differs from their last pin commit: a later commit rewrote
// the pin, so running the pin commit's version proves nothing about what the branch ships. read(sha, path) returns
// the content or null.
function rewrittenPins(copy, read) {
  return copy
    .filter((c) => c.sha !== "HEAD" && read(c.sha, c.path) !== read("HEAD", c.path))
    .map((c) => `${c.path} changed after its pin commit ${c.sha.slice(0, 7)}`);
}

// A rewrite fails unless a commit of the branch carries a non-empty Characterization-change reason.
function judgeRewrites(findings, reasons) {
  const given = reasons.filter(Boolean);
  if (!findings.length) return { failures: [], warnings: [] };
  if (given.length) return { failures: [], warnings: findings.map((f) => `${f} (Characterization-change: ${given.join("; ")})`) };
  return { failures: findings, warnings: [] };
}

module.exports = { PIN_SUBJECT, JEST_TEST, SNAPSHOT, HELPER, PIN_MAY_ALSO_CHANGE, pinPlan, pinnedRunOk, rewrittenPins, judgeRewrites };
