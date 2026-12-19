// The CLI against a temporary git repository (CI_REPO_ROOT points the script at it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");
const { baselineFrom } = require("./coverage");

const CLI = path.join(__dirname, "check-coverage.js");
const T = { lines: 9.22, statements: 9.35, functions: 8.03, branches: 8.62 };
const FILE = "docs/handoff/coverage-baseline.json";

const summary = (totals) => ({ total: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, { pct: v }])) });

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coverage-cli-"));
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "docs/handoff"), { recursive: true });
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(baselineFrom(T)));
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("branch", "base");
  return { dir, git };
}

const write = (dir, name, totals) => {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(summary(totals)));
  return name;
};
const run = (dir, ...args) =>
  spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });
const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

function lowerFloor(dir, git, message) {
  git("checkout", "-q", "-b", "work");
  const b = baselineFrom(T);
  b.floor.lines = 8.9;
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(b));
  git("commit", "-q", "-am", message);
}

test("coverage at the floor passes and says when there is no base measurement", () => {
  const { dir } = repo();
  try {
    write(dir, "s.json", { ...T, lines: 9.02 });
    const r = run(dir, "--summary", "s.json", "--base-summary", "missing.json");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no base measurement \(cache miss\): the floor alone decides/);
    assert.match(r.stdout, /coverage: OK/);
  } finally {
    cleanup(dir);
  }
});

test("coverage under the floor fails, unless the base is as low", () => {
  const { dir } = repo();
  try {
    write(dir, "s.json", { ...T, lines: 8.9 });
    const failed = run(dir, "--summary", "s.json");
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /lines 8\.9% < floor 9\.02%/);
    assert.match(failed.stdout, /coverage: FAIL \(1 below the floor\)/);
    const warned = run(dir, "--summary", "s.json", "--base-summary", "s.json");
    assert.equal(warned.status, 0);
    assert.match(warned.stdout, /::warning::lines 8\.9% < floor 9\.02%, but the base is at 8\.9%/);
  } finally {
    cleanup(dir);
  }
});

test("a Coverage-drop trailer in a commit of the branch turns a shortfall into a warning", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "work");
    fs.writeFileSync(path.join(dir, "x.txt"), "x");
    git("add", "x.txt");
    git("commit", "-q", "-m", "feat: lab ui\n\nCoverage-drop: untested lab UI");
    write(dir, "s.json", { ...T, lines: 8.9 });
    const r = run(dir, "--summary", "s.json", "--against", "base");
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /::warning::lines 8\.9% < floor 9\.02% \(Coverage-drop: untested lab UI\)/);
  } finally {
    cleanup(dir);
  }
});

test("a floor lowered against the base fails without a Coverage-drop trailer", () => {
  const { dir, git } = repo();
  try {
    lowerFloor(dir, git, "ci: lower the floor");
    write(dir, "s.json", T);
    const r = run(dir, "--summary", "s.json", "--against", "base");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /floor lines 9\.02% -> 8\.9%/);
    assert.match(r.stdout, /1 floors lowered without a trailer/);
  } finally {
    cleanup(dir);
  }
});

test("a trailer that only a merge commit carries does not count", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "side");
    fs.writeFileSync(path.join(dir, "side.txt"), "x");
    git("add", "side.txt");
    git("commit", "-q", "-m", "side work");
    git("checkout", "-q", "base");
    lowerFloor(dir, git, "ci: lower the floor");
    git("merge", "-q", "--no-ff", "side", "-m", "Merge side\n\nCoverage-drop: smuggled in a merge commit");
    write(dir, "s.json", T);
    const r = run(dir, "--summary", "s.json", "--against", "base");
    assert.equal(r.status, 1, r.stdout);
    assert.doesNotMatch(r.stdout, /smuggled/);
  } finally {
    cleanup(dir);
  }
});

test("a rise of at least the margin is a notice, not a failure", () => {
  const { dir } = repo();
  try {
    write(dir, "s.json", { ...T, lines: 9.5 });
    const r = run(dir, "--summary", "s.json");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /::notice::lines 9\.5% is 0\.28 points above the recorded 9\.22%/);
  } finally {
    cleanup(dir);
  }
});

test("bad input exits 2: no summary argument, an unreadable summary, a summary without a metric, no baseline", () => {
  const { dir, git } = repo();
  try {
    assert.equal(run(dir).status, 2);
    assert.equal(run(dir, "--summary", "missing.json").status, 2);
    const partial = summary(T);
    delete partial.total.branches;
    fs.writeFileSync(path.join(dir, "partial.json"), JSON.stringify(partial));
    const r = run(dir, "--summary", "partial.json");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no total\.branches\.pct/);
    write(dir, "s.json", T);
    assert.equal(run(dir, "--summary", "s.json", "--against", "refs/nope/x").status, 2);
    assert.equal(run(dir, "--summary", "s.json", "--bogus").status, 2);
    git("rm", "-q", FILE);
    const none = run(dir, "--summary", "s.json");
    assert.equal(none.status, 2);
    assert.match(none.stderr, /no coverage floor at/);
  } finally {
    cleanup(dir);
  }
});

test("--update writes the floor as the measurement minus 0.2 points", () => {
  const { dir } = repo();
  try {
    write(dir, "s.json", { lines: 10, statements: 11, functions: 12, branches: 13 });
    const r = run(dir, "--summary", "s.json", "--update");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /coverage floor written: lines 9\.8%, statements 10\.8%, functions 11\.8%, branches 12\.8%/);
    const written = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8"));
    assert.deepEqual(written.floor, { branches: 12.8, functions: 11.8, lines: 9.8, statements: 10.8 });
  } finally {
    cleanup(dir);
  }
});

test("a Coverage-drop trailer with a blank reason does not count", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "work");
    fs.writeFileSync(path.join(dir, "x.txt"), "x");
    git("add", "x.txt");
    git("commit", "-q", "--cleanup=verbatim", "-m", "feat: lab ui\n\nCoverage-drop:   \n\nmore text\n");
    write(dir, "s.json", { ...T, lines: 8.9 });
    const r = run(dir, "--summary", "s.json", "--against", "base");
    assert.equal(r.status, 1, r.stdout);
    assert.doesNotMatch(r.stdout, /::warning::/);
  } finally {
    cleanup(dir);
  }
});
