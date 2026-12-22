// End-to-end tests of the CLI against a temporary git repository (CI_REPO_ROOT points the scripts at it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");

const CLI = path.join(__dirname, "check-test-counts.js");
const BASELINE = { jest: 5, playwright: { csp: 1, desktop: 2, mobile: 2 } };

function repo(pkg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "counts-cli-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "docs/handoff"), { recursive: true });
  fs.writeFileSync(path.join(dir, "docs/handoff/test-baseline.json"), JSON.stringify(BASELINE));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("branch", "base");
  return { dir, git };
}

function list(dir, counts) {
  const suites = Object.entries(counts).map(([p, n]) => ({
    file: `${p}.spec.js`,
    specs: Array.from({ length: n }, (_, i) => ({ title: `t${i}`, tests: [{ projectName: p }] })),
  }));
  const f = path.join(dir, "pw-list.json");
  fs.writeFileSync(f, JSON.stringify({ suites }));
  return f;
}

function run(dir, ...args) {
  return spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });
}

const WITH_LIST = { config: { pwProjects: "desktop,mobile,csp" } };
const base = "base:docs/handoff/test-baseline.json";

test("narrowing the project list needs a Test-count-decrease trailer", () => {
  const { dir, git } = repo(WITH_LIST);
  const l = list(dir, { desktop: 2, mobile: 2 });
  const r = run(dir, "--baseline", base, "--projects", "desktop,mobile", "--playwright", l);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /playwright csp: 1 -> not run/);
  git("commit", "-q", "--allow-empty", "-m", "narrow\n\nTest-count-decrease: csp is moved to another job (test)");
  const ok = run(dir, "--baseline", base, "--projects", "desktop,mobile", "--playwright", l);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /::warning::playwright csp: 1 -> not run/);
});

test("the full list passes", () => {
  const { dir } = repo(WITH_LIST);
  const l = list(dir, { desktop: 2, mobile: 2, csp: 1 });
  assert.equal(run(dir, "--baseline", base, "--projects", "desktop,mobile,csp", "--playwright", l).status, 0);
});

test("a base without a project list is a first run, not a failure", () => {
  const { dir } = repo({ name: "x" });
  const l = list(dir, { desktop: 2, mobile: 2, csp: 1 });
  const r = run(dir, "--baseline", base, "--projects", "desktop,mobile,csp", "--playwright", l);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("an empty --projects list fails even when a project lost all its tests", () => {
  const { dir } = repo(WITH_LIST);
  const l = list(dir, { desktop: 2, mobile: 2 }); // the csp spec is gone
  const r = run(dir, "--baseline", base, "--projects", "", "--playwright", l);
  assert.equal(r.status, 2, r.stdout + r.stderr);
});

test("a Test-count-decrease trailer with a blank reason does not count", () => {
  const { dir, git } = repo(WITH_LIST);
  const l = list(dir, { desktop: 2, mobile: 2 });
  git("commit", "-q", "--allow-empty", "--cleanup=verbatim", "-m", "narrow\n\nTest-count-decrease:   \n\nmore text\n");
  const r = run(dir, "--baseline", base, "--projects", "desktop,mobile", "--playwright", l);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /::warning::/);
});

// ---- the base commit's measured counts (3.0-10c) ----

const HELPER = "scripts/ci/wait-base-cache.js"; // its presence on a ref means that ref's master run saves counts
const FULL = { jest: 5, playwright: { csp: 1, desktop: 2, mobile: 2 }, skipped: { jest: 0, playwright: { csp: 0, desktop: 0, mobile: 0 } } };

// A repository whose base either predates the counts cache (committed file only) or saves counts (has the helper).
function repo2({ saves = false, committed = BASELINE, pkg = WITH_LIST } = {}) {
  const r = repo(pkg);
  fs.writeFileSync(path.join(r.dir, "docs/handoff/test-baseline.json"), JSON.stringify(committed));
  if (committed === null) fs.rmSync(path.join(r.dir, "docs/handoff/test-baseline.json"));
  if (saves) {
    fs.mkdirSync(path.join(r.dir, "scripts/ci"), { recursive: true });
    fs.writeFileSync(path.join(r.dir, HELPER), "// saves counts\n");
  }
  r.git("add", "-A");
  r.git("commit", "-q", "--allow-empty", "-m", "base 2");
  r.git("branch", "-f", "base");
  return r;
}

function jest(dir, total, skipped = 0) {
  const f = path.join(dir, "jest.json");
  fs.writeFileSync(f, JSON.stringify({ numTotalTests: total, numPendingTests: skipped, numTodoTests: 0 }));
  return f;
}

function json(dir, name, value) {
  const f = path.join(dir, name);
  fs.writeFileSync(f, JSON.stringify(value));
  return f;
}

const out = (r) => r.stdout + r.stderr;
const PR = ["--baseline", base, "--against", "base", "--require-base"];
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

test("the base's measured counts win over the committed baseline", () => {
  const { dir } = repo2({ committed: { jest: 5, skipped: { jest: 0 } } });
  const counts = json(dir, "base-counts.json", { jest: 7, skipped: { jest: 0 } });
  const r = run(dir, ...PR, "--base-counts", counts, "--jest", jest(dir, 6));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /jest: 7 -> 6/);
  assert.match(r.stdout, /measured on base/);
});

test("without measured counts a base that predates the cache falls back to its committed baseline", () => {
  const { dir } = repo2({ committed: { jest: 5, skipped: { jest: 0 } } });
  const r = run(dir, ...PR, "--base-counts", path.join(dir, "nope.json"), "--jest", jest(dir, 6));
  assert.equal(r.status, 0, out(r));
  assert.match(r.stdout, /committed on base/);
});

test("require-base without any base fails and asks for a re-run", () => {
  const { dir } = repo2({ committed: null });
  const r = run(dir, ...PR, "--jest", jest(dir, 6));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /no test counts measured on base yet .*re-run this job once master's CI for base has saved them/);
  // a re-run replays the same merge commit: once master has moved on, only a new one is compared with the new tip
  assert.match(r.stdout, /if master has moved on.*update the branch/i);
});

test("a baseline committed on a base that saves counts is not a base", () => {
  const { dir } = repo2({ saves: true, committed: { jest: 1 } });
  const r = run(dir, ...PR, "--jest", jest(dir, 6));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /re-run this job/);
});

test("a baseline the branch adds itself is never read", () => {
  const { dir, git } = repo2({ committed: null });
  fs.writeFileSync(path.join(dir, "docs/handoff/test-baseline.json"), JSON.stringify({ jest: 1 }));
  git("add", "-A");
  git("commit", "-q", "-m", "my own floor");
  const r = run(dir, ...PR, "--jest", jest(dir, 6));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /re-run this job/);
});

test("a base-counts file the branch committed is refused", () => {
  const { dir, git } = repo2({ saves: true });
  fs.mkdirSync(path.join(dir, "reports/base-counts"), { recursive: true });
  json(dir, "reports/base-counts/c.json", { jest: 1, skipped: { jest: 0 } });
  git("add", "-f", "reports/base-counts/c.json");
  git("commit", "-q", "-m", "plant");
  const r = run(dir, ...PR, "--base-counts", "reports/base-counts/c.json", "--jest", jest(dir, 6));
  assert.equal(r.status, 2, out(r));
  assert.match(r.stderr, /committed in this checkout/);
});

test("require-base fails on a base that lacks a count for something measured", () => {
  const { dir } = repo2({ saves: true });
  const r = run(dir, ...PR, "--base-counts", json(dir, "c.json", {}), "--jest", jest(dir, 6));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /the base counts have no jest, skipped jest/);
  const pw = run(dir, ...PR, "--base-counts", json(dir, "c.json", { playwright: { desktop: 2 } }), "--projects", "desktop,mobile,csp", "--playwright", list(dir, { desktop: 2, mobile: 2, csp: 1 }));
  assert.equal(pw.status, 1, out(pw));
  assert.match(pw.stdout, /playwright mobile, playwright csp/);
});

test("require-base with nothing measured fails", () => {
  const { dir } = repo2({ saves: true });
  const r = run(dir, ...PR, "--base-counts", json(dir, "c.json", FULL));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /nothing was measured/);
});

test("a Playwright list the base does not run yet has no base to require (a new job's first run)", () => {
  const { dir } = repo2({ saves: true, committed: null });
  const l = list(dir, { contract: 7, real: 13 });
  const r = run(dir, ...PR, "--project-list", "pwRealProjects", "--projects", "contract,real", "--playwright", l);
  assert.equal(r.status, 0, out(r));
  assert.match(r.stdout, /no project list on base yet \(first run\)/);
});

test("a list the base does run needs its base", () => {
  const { dir } = repo2({ saves: true, committed: null, pkg: { config: { pwProjects: "desktop", pwRealProjects: "real" } } });
  const r = run(dir, ...PR, "--project-list", "pwRealProjects", "--projects", "real", "--playwright", list(dir, { real: 1 }));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /re-run this job/);
});

test("--project-list compares with that list on the base", () => {
  const { dir } = repo2({ saves: true, pkg: { config: { pwProjects: "desktop", pwRealProjects: "contract,real" } } });
  const counts = json(dir, "c.json", { playwright: { contract: 7, real: 13 } });
  const r = run(dir, ...PR, "--base-counts", counts, "--project-list", "pwRealProjects", "--projects", "contract", "--playwright", list(dir, { contract: 7 }));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /playwright real: 13 -> not run/);
  assert.doesNotMatch(r.stdout, /playwright desktop/);
});

test("--project-list takes only the two lists the repository has", () => {
  const { dir } = repo2({ saves: true });
  const r = run(dir, ...PR, "--project-list", "pwNoSuchList", "--projects", "a", "--playwright", list(dir, { a: 1 }));
  assert.equal(r.status, 2, out(r));
  assert.match(r.stderr, /unknown project list/);
});

test("without require-base and without a base the counts are only printed", () => {
  const { dir } = repo2({ committed: null });
  const r = run(dir, "--jest", jest(dir, 6));
  assert.equal(r.status, 0, out(r));
  assert.match(r.stdout, /test counts: no base \(counts only\)/);
  assert.match(r.stdout, /jest 6/);
});

test("a base ref that cannot be read fails closed", () => {
  const { dir } = repo2();
  const j = jest(dir, 6);
  for (const args of [["--baseline", "nosuch:docs/handoff/test-baseline.json"], ["--against", "nosuch"]]) {
    const r = run(dir, ...args, "--jest", j);
    assert.equal(r.status, 2, out(r));
    assert.match(r.stderr, /cannot read the base ref/);
  }
});

test("--baseline is read from a ref only, never from the working tree", () => {
  const { dir } = repo2();
  const r = run(dir, "--baseline", "docs/handoff/test-baseline.json", "--jest", jest(dir, 6));
  assert.equal(r.status, 2, out(r));
  assert.match(r.stderr, /needs <ref>:<path>/);
});

test("a PR cannot lower the base by committing a lower baseline", () => {
  const { dir, git } = repo2({ committed: { jest: 5, skipped: { jest: 0 } } });
  json(dir, "docs/handoff/test-baseline.json", { jest: 1, skipped: { jest: 0 } });
  git("add", "-A");
  git("commit", "-q", "-m", "lower it");
  const r = run(dir, ...PR, "--jest", jest(dir, 4));
  assert.equal(r.status, 1, out(r));
  assert.match(r.stdout, /jest: 5 -> 4/);
});

test("the Test-count-decrease and Test-skip trailers still allow a fall and a rise", () => {
  const { dir, git } = repo2({ saves: true });
  const counts = json(dir, "c.json", FULL);
  const args = [...PR, "--base-counts", counts, "--jest", jest(dir, 4, 1)];
  const red = run(dir, ...args);
  assert.equal(red.status, 1, out(red));
  assert.match(red.stdout, /jest: 5 -> 4/);
  assert.match(red.stdout, /skipped jest: 0 -> 1/);
  git("commit", "-q", "--allow-empty", "-m", "x\n\nTest-count-decrease: two cases merged\nTest-skip: K-1 flaky");
  const ok = run(dir, ...args);
  assert.equal(ok.status, 0, out(ok));
  assert.match(ok.stdout, /::warning::jest: 5 -> 4/);
});

test("the summary shows the base beside the measurement", () => {
  const { dir } = repo2({ saves: true });
  const summary = path.join(dir, "summary.md");
  const r = spawnSync("node", [CLI, ...PR, "--base-counts", json(dir, "c.json", FULL), "--jest", jest(dir, 6)], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, CI_REPO_ROOT: dir, GITHUB_STEP_SUMMARY: summary },
  });
  assert.equal(r.status, 0, out(r));
  const text = fs.readFileSync(summary, "utf8");
  assert.match(text, /\| Kind \| base \| measured \|/);
  assert.match(text, /\| jest \| 5 \| 6 \|/);
});

test("--save writes what a later pull request compares with", () => {
  const { dir } = repo2({ saves: true });
  const counts = json(dir, "c.json", FULL);
  const save = path.join(dir, "save.json");
  const better = run(dir, "--against", "base", "--base-counts", counts, "--jest", jest(dir, 9), "--save", save);
  assert.equal(better.status, 0, out(better));
  assert.deepEqual(read(save), { jest: 9, skipped: { jest: 0 } });
});

test("--save keeps the base value for a fall that no trailer acknowledges (a stale pull request merged)", () => {
  const { dir, git } = repo2({ saves: true });
  const counts = json(dir, "c.json", FULL);
  const save = path.join(dir, "save.json");
  const args = ["--against", "base", "--base-counts", counts, "--jest", jest(dir, 3), "--save", save];
  const red = run(dir, ...args);
  assert.equal(red.status, 1, out(red));
  assert.deepEqual(read(save), { jest: 5, skipped: { jest: 0 } });
  git("commit", "-q", "--allow-empty", "-m", "x\n\nTest-count-decrease: removed with their screen");
  const ok = run(dir, ...args);
  assert.equal(ok.status, 0, out(ok));
  assert.deepEqual(read(save), { jest: 3, skipped: { jest: 0 } });
});

test("--save keeps the base's skipped count for a rise that no trailer acknowledges", () => {
  const { dir, git } = repo2({ saves: true });
  const save = path.join(dir, "save.json");
  const args = ["--against", "base", "--base-counts", json(dir, "c.json", FULL), "--jest", jest(dir, 5, 2), "--save", save];
  assert.equal(run(dir, ...args).status, 1);
  assert.equal(read(save).skipped.jest, 0);
  git("commit", "-q", "--allow-empty", "-m", "x\n\nTest-skip: K-1 quarantined");
  assert.equal(run(dir, ...args).status, 0);
  assert.equal(read(save).skipped.jest, 2);
});

test("--save without any base starts from the measurement, and --require-base is not needed for that", () => {
  const { dir } = repo2({ saves: true, committed: null });
  const save = path.join(dir, "save.json");
  const r = run(dir, "--against", "base", "--jest", jest(dir, 3), "--save", save);
  assert.equal(r.status, 0, out(r));
  assert.match(r.stdout, /::warning::/);
  assert.deepEqual(read(save), { jest: 3, skipped: { jest: 0 } });
});

test("--incomplete carries the base forward and judges nothing, with or without a measurement file", () => {
  const { dir } = repo2({ saves: true });
  const counts = json(dir, "c.json", FULL);
  const save = path.join(dir, "save.json");
  const low = run(dir, "--against", "base", "--base-counts", counts, "--jest", jest(dir, 1), "--incomplete", "--save", save);
  assert.equal(low.status, 0, out(low));
  assert.equal(read(save).jest, 5);
  const none = run(dir, "--against", "base", "--base-counts", counts, "--jest", path.join(dir, "gone.json"), "--incomplete", "--save", save);
  assert.equal(none.status, 0, out(none));
  assert.deepEqual(read(save), FULL);
  const up = run(dir, "--against", "base", "--base-counts", counts, "--jest", jest(dir, 8), "--incomplete", "--save", save);
  assert.equal(up.status, 0, out(up));
  assert.equal(read(save).jest, 8);
});

test("--incomplete lowers the floor a trailer acknowledges, unless a Jest suite could not load", () => {
  // Without this, a merged and acknowledged removal whose master run was red would fail every later pull request.
  const { dir, git } = repo2({ saves: true });
  git("commit", "-q", "--allow-empty", "-m", "x\n\nTest-count-decrease: removed with their screen\nTest-skip: K-1 flaky");
  const counts = json(dir, "c.json", FULL);
  const save = path.join(dir, "save.json");
  const args = ["--against", "base", "--base-counts", counts, "--incomplete", "--save", save];
  assert.equal(run(dir, ...args, "--jest", jest(dir, 3, 1)).status, 0);
  assert.deepEqual([read(save).jest, read(save).skipped.jest], [3, 1]);
  const broken = json(dir, "broken.json", { numTotalTests: 1, numPendingTests: 0, numTodoTests: 0, numRuntimeErrorTestSuites: 1 });
  assert.equal(run(dir, ...args, "--jest", broken).status, 0);
  assert.equal(read(save).jest, 5);
});

test("a floor that starts from a red run heals on the green re-run that restores it", () => {
  // No entry at all, the tests did not run: only the list is known. The re-run restores that entry and must not be red.
  const { dir } = repo2({ saves: true, committed: null, pkg: { config: { pwProjects: "desktop,mobile" } } });
  const save = path.join(dir, "save.json");
  const l = list(dir, { desktop: 2, mobile: 2 });
  const common = ["--against", "base", "--projects", "desktop,mobile", "--playwright", l];
  // a results report with no test in it (a failed global setup) says nothing about skips either
  const empty = json(dir, "empty.json", { suites: [] });
  assert.equal(run(dir, ...common, "--playwright-results", empty, "--incomplete", "--save", save).status, 0);
  assert.deepEqual(read(save).skipped.playwright, { desktop: null, mobile: null });
  const results = json(dir, "results.json", {
    suites: [{ specs: [{ tests: [{ projectName: "desktop" }, { projectName: "mobile", status: "skipped" }] }] }],
  });
  const counts = json(dir, "c.json", read(save));
  const green = run(dir, ...common, "--playwright-results", results, "--base-counts", counts, "--save", save);
  assert.equal(green.status, 0, out(green));
  assert.deepEqual(read(save).skipped.playwright, { desktop: 0, mobile: 1 });
  // and a pull request compared with the unmeasured floor is neither refused nor told its skips rose
  const pr = run(dir, ...PR, "--base-counts", counts, "--projects", "desktop,mobile", "--playwright", l, "--playwright-results", results);
  assert.equal(pr.status, 0, out(pr));
});

test("--incomplete gives a newly listed project its counts and a skipped entry", () => {
  const { dir } = repo2({ saves: true });
  const save = path.join(dir, "save.json");
  const l = list(dir, { desktop: 2, mobile: 2, csp: 1, visual: 3 });
  const r = run(dir, "--against", "base", "--base-counts", json(dir, "c.json", FULL), "--projects", "desktop,mobile,csp,visual", "--playwright", l, "--incomplete", "--save", save);
  assert.equal(r.status, 0, out(r));
  assert.equal(read(save).playwright.visual, 3);
  assert.equal(read(save).skipped.playwright.visual, null);
});

test("--incomplete without any base starts the chain from what was listed, every skip count unknown", () => {
  // Nothing saved here would fail every later pull request, the fix included (a new job whose first master run is red).
  const { dir } = repo2({ saves: true, committed: null });
  const save = path.join(dir, "save.json");
  const l = list(dir, { desktop: 2 });
  const r = run(dir, "--against", "base", "--jest", jest(dir, 3, 1), "--projects", "desktop", "--playwright", l, "--incomplete", "--save", save);
  assert.equal(r.status, 0, out(r));
  assert.match(r.stdout, /::warning::/);
  assert.deepEqual(read(save), { jest: 3, playwright: { desktop: 2 }, skipped: { jest: null, playwright: { desktop: null } } });
});

test("--incomplete without a base and with nothing measured saves nothing", () => {
  const { dir } = repo2({ saves: true, committed: null });
  const save = path.join(dir, "save.json");
  const r = run(dir, "--against", "base", "--jest", path.join(dir, "gone.json"), "--incomplete", "--save", save);
  assert.equal(r.status, 0, out(r));
  assert.equal(fs.existsSync(save), false);
});

test("--incomplete cannot be used to skip a pull request's check", () => {
  const { dir } = repo2({ saves: true });
  const r = run(dir, ...PR, "--base-counts", json(dir, "c.json", FULL), "--jest", jest(dir, 1), "--incomplete");
  assert.equal(r.status, 2, out(r));
});

test("--exact and --write are gone", () => {
  const { dir } = repo2();
  for (const flag of ["--exact", "--write"]) {
    const r = run(dir, flag, path.join(dir, "x.json"), "--jest", jest(dir, 6));
    assert.equal(r.status, 2, out(r));
    assert.match(r.stderr, /unknown argument/);
  }
});

// Named project lists (3.0-5b): the real-backend run is compared with the base's real list, never the mocked one.
const BOTH_LISTS = { config: { pwProjects: "desktop,mobile,csp", pwRealProjects: "contract,real" } };

test("--project-list pwRealProjects compares with the base's real list, so the mocked projects are not 'dropped'", () => {
  const { dir } = repo(BOTH_LISTS);
  const l = list(dir, { contract: 7, real: 13 });
  const r = run(dir, "--baseline", base, "--project-list", "pwRealProjects", "--projects", "contract,real", "--playwright", l);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /not run/);
});

test("--project-list pwRealProjects reports a real project the run no longer runs", () => {
  const { dir } = repo(BOTH_LISTS);
  const l = list(dir, { contract: 7 });
  const r = run(dir, "--baseline", base, "--project-list", "pwRealProjects", "--projects", "contract", "--playwright", l);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /playwright real: \? -> not run/);
});

test("without --project-list the mocked list is compared, as before", () => {
  const { dir } = repo(BOTH_LISTS);
  const l = list(dir, { contract: 7, real: 13 });
  const r = run(dir, "--baseline", base, "--projects", "contract,real", "--playwright", l);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /playwright csp: 1 -> not run/);
});

test("a base without the named list is a first run", () => {
  const { dir } = repo(WITH_LIST);
  const l = list(dir, { contract: 7, real: 13 });
  const r = run(dir, "--baseline", base, "--project-list", "pwRealProjects", "--projects", "contract,real", "--playwright", l);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /no project list on base yet \(first run\)/);
});

test("--project-list names a config key of the two the repo has", () => {
  const { dir } = repo(BOTH_LISTS);
  const l = list(dir, { contract: 7 });
  const r = run(dir, "--baseline", base, "--project-list", "pwNoSuchList", "--projects", "contract", "--playwright", l);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /unknown project list/);
});
