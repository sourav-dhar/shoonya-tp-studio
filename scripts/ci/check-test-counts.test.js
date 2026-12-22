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

test("writing one list's counts keeps the other list's, both ways", () => {
  const { dir } = repo(BOTH_LISTS);
  const out = path.join(dir, "out.json");
  fs.writeFileSync(out, JSON.stringify({ playwright: { csp: 1, desktop: 2, mobile: 2, gone: 4 }, skipped: { playwright: { desktop: 1 } } }));
  const real = list(dir, { contract: 7, real: 13 });
  const w = run(dir, "--project-list", "pwRealProjects", "--projects", "contract,real", "--playwright", real, "--playwright-results", real, "--write", out);
  assert.equal(w.status, 0, w.stdout + w.stderr);
  let got = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.deepEqual(got.playwright, { contract: 7, csp: 1, desktop: 2, mobile: 2, real: 13 });
  assert.deepEqual(got.skipped.playwright, { contract: 0, desktop: 1, real: 0 });
  const mocked = list(dir, { desktop: 3, mobile: 2, csp: 1 });
  const m = run(dir, "--projects", "desktop,mobile,csp", "--playwright", mocked, "--write", out);
  assert.equal(m.status, 0, m.stdout + m.stderr);
  got = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.deepEqual(got.playwright, { contract: 7, csp: 1, desktop: 3, mobile: 2, real: 13 });
});
