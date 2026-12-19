// The CLI against a temporary git repository (CI_REPO_ROOT points the script at it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");

const CLI = path.join(__dirname, "check-bundle-size.js");

// A build whose gzip sizes are small and fixed: main.js, one chunk, one stylesheet.
function writeBuild(dir) {
  fs.mkdirSync(path.join(dir, "build/static/js"), { recursive: true });
  fs.mkdirSync(path.join(dir, "build/static/css"), { recursive: true });
  fs.writeFileSync(path.join(dir, "build/static/js/main.0a1b2c.js"), "var a=1;".repeat(200));
  fs.writeFileSync(path.join(dir, "build/static/js/12.3f4e.chunk.js"), "var b=2;".repeat(200));
  fs.writeFileSync(path.join(dir, "build/static/css/main.9z.css"), "a{b:c}".repeat(100));
}

const BIG = { mainJsGzip: 100000, totalJsGzip: 200000, totalCssGzip: 10000 };

function repo(budget = BIG) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-cli-"));
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "scripts/bundle"), { recursive: true });
  writeBudget(dir, budget);
  writeBuild(dir);
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("branch", "base");
  return { dir, git };
}

function writeBudget(dir, budget) {
  fs.writeFileSync(path.join(dir, "scripts/bundle/budget.json"), JSON.stringify({ budget, headroomPercent: 2, measured: budget, node: "v22.24.0" }));
}

const run = (dir, ...args) =>
  spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });

const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test("a build within budget passes and says when there is no base measurement", () => {
  const { dir } = repo();
  try {
    const r = run(dir, "build", "--base-sizes", "missing.json");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no base measurement \(cache miss\): the budget alone decides/);
    assert.match(r.stdout, /bundle: OK/);
  } finally {
    cleanup(dir);
  }
});

test("a build over budget fails, unless the base is as big", () => {
  const { dir } = repo({ mainJsGzip: 1, totalJsGzip: 200000, totalCssGzip: 10000 });
  try {
    const r = run(dir, "build", "--json", "sizes.json");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /main\.js gzip \d+ B > budget 1 B/);
    assert.match(r.stdout, /bundle: FAIL \(1 over budget/);
    const sizes = JSON.parse(fs.readFileSync(path.join(dir, "sizes.json"), "utf8"));
    const warned = run(dir, "build", "--base-sizes", "sizes.json");
    assert.equal(warned.status, 0);
    assert.match(warned.stdout, /::warning::main\.js gzip \d+ B > budget 1 B, but the base is already at \d+ B/);
    assert.ok(sizes.sizes.mainJsGzip > 1);
  } finally {
    cleanup(dir);
  }
});

test("a budget raised against the base fails without a Bundle-budget-raise trailer", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "work");
    writeBudget(dir, { ...BIG, mainJsGzip: BIG.mainJsGzip + 1000 });
    git("commit", "-q", "-am", "ci: raise the budget");
    const r = run(dir, "build", "--against", "base");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /budget main\.js gzip 100000 B -> 101000 B/);
    assert.match(r.stdout, /limits raised without a trailer/);
    assert.match(r.stdout, /npm run handoff:new -- decision --task <task-id>/);
    assert.doesNotMatch(r.stdout, /line in DECISIONS\.md/);
  } finally {
    cleanup(dir);
  }
});

test("a Bundle-budget-raise trailer in a commit of the branch turns the raise into a warning", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "work");
    writeBudget(dir, { ...BIG, mainJsGzip: BIG.mainJsGzip + 1000 });
    git("commit", "-q", "-am", "ci: raise the budget\n\nBundle-budget-raise: a new library");
    const r = run(dir, "build", "--against", "base");
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /::warning::budget main\.js gzip 100000 B -> 101000 B \(Bundle-budget-raise: a new library\)/);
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
    git("checkout", "-q", "-b", "work", "base");
    writeBudget(dir, { ...BIG, mainJsGzip: BIG.mainJsGzip + 1000 });
    git("commit", "-q", "-am", "ci: raise the budget");
    git("merge", "-q", "--no-ff", "side", "-m", "Merge side\n\nBundle-budget-raise: smuggled in a merge commit");
    const r = run(dir, "build", "--against", "base");
    assert.equal(r.status, 1, r.stdout);
    assert.doesNotMatch(r.stdout, /smuggled/);
  } finally {
    cleanup(dir);
  }
});

test("a base without a budget file is a first run", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "nobudget");
    git("rm", "-q", "scripts/bundle/budget.json");
    git("commit", "-q", "-m", "a base without a budget");
    git("checkout", "-q", "master");
    const r = run(dir, "build", "--against", "nobudget");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no budget on nobudget yet \(first run\)/);
  } finally {
    cleanup(dir);
  }
});

test("bad input exits 2: no budget, an empty build, no build directory argument, an unreadable base", () => {
  const { dir, git } = repo();
  try {
    assert.equal(run(dir).status, 2);
    fs.mkdirSync(path.join(dir, "empty"));
    assert.equal(run(dir, "empty").status, 2);
    assert.equal(run(dir, "build", "--against", "refs/nope/x").status, 2);
    assert.equal(run(dir, "build", "--bogus").status, 2);
    git("rm", "-q", "scripts/bundle/budget.json");
    const r = run(dir, "build");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no bundle budget at scripts\/bundle\/budget\.json/);
  } finally {
    cleanup(dir);
  }
});

test("--update refuses sizes measured with another Node major and records Node 22's", () => {
  const { dir } = repo();
  try {
    const sizes = { mainJsGzip: 1000, totalJsGzip: 2000, totalCssGzip: 100 };
    fs.writeFileSync(path.join(dir, "local.json"), JSON.stringify({ sizes, files: [], node: "v26.13.1" }));
    const refused = run(dir, "--update", "local.json");
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /not 22/);
    fs.writeFileSync(path.join(dir, "ci.json"), JSON.stringify({ sizes, files: [], node: "v22.24.0" }));
    const ok = run(dir, "--update", "ci.json");
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /bundle budget written: main 1020 B, all js 2040 B, all css 102 B \(measured \+ 2 %\)/);
    const written = JSON.parse(fs.readFileSync(path.join(dir, "scripts/bundle/budget.json"), "utf8"));
    assert.deepEqual(written.budget, { mainJsGzip: 1020, totalCssGzip: 102, totalJsGzip: 2040 });
    assert.equal(written.node, "v22.24.0");
  } finally {
    cleanup(dir);
  }
});

test("a Bundle-budget-raise trailer with a blank reason does not count", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "-b", "work");
    writeBudget(dir, { ...BIG, mainJsGzip: BIG.mainJsGzip + 1000 });
    git("add", "-A");
    git("commit", "-q", "--cleanup=verbatim", "-m", "ci: raise the budget\n\nBundle-budget-raise:   \n\nmore text\n");
    const r = run(dir, "build", "--against", "base");
    assert.equal(r.status, 1, r.stdout);
    assert.doesNotMatch(r.stdout, /::warning::/);
  } finally {
    cleanup(dir);
  }
});
