const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRefSpec, trailerValues, parseRenames, commitBodies } = require("./lib");

test("a ref spec splits at the first colon", () => {
  assert.deepEqual(parseRefSpec("origin/master:docs/handoff/test-baseline.json"), {
    ref: "origin/master",
    path: "docs/handoff/test-baseline.json",
  });
  assert.deepEqual(parseRefSpec("docs/handoff/test-baseline.json"), {
    ref: null,
    path: "docs/handoff/test-baseline.json",
  });
});

test("trailers are read from every commit body", () => {
  assert.deepEqual(
    trailerValues(["ci: a\n\nTest-count-decrease: D1 removes the page", "fix: b"], "Test-count-decrease"),
    ["D1 removes the page"]
  );
});

test("renames are read from name-status output", () => {
  assert.deepEqual(parseRenames("R100\tsrc/old/A.jsx\tsrc/new/A.jsx\nM\tsrc/b.js\n"), {
    "src/new/A.jsx": "src/old/A.jsx",
  });
});

// --- readJsonSpec against a real (temporary) git repository: the ratchets must never pass silently when the base
// ref cannot be read.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { readJsonSpec } = require("./lib");

function tempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lib-test-"));
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  for (const [f, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), content);
  }
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  return dir;
}

test("a ref that does not resolve throws instead of falling back to the working tree", () => {
  const dir = tempRepo({ "b.json": '{"a":1}' });
  assert.throws(() => readJsonSpec("origin/nope:b.json", { cwd: dir }), /origin\/nope/);
});

test("malformed JSON on the base ref throws", () => {
  const dir = tempRepo({ "b.json": "{not json" });
  assert.throws(() => readJsonSpec("master:b.json", { cwd: dir }), SyntaxError);
});

test("a file absent on the base ref is a first run: the working-tree file is returned and marked", () => {
  const dir = tempRepo({ "other.txt": "x" });
  fs.writeFileSync(path.join(dir, "new.json"), '{"n":2}');
  const r = readJsonSpec("master:new.json", { cwd: dir });
  assert.deepEqual(r.data, { n: 2 });
  assert.match(r.source, /working tree: not on master yet/);
});

test("a file present on the base ref is read from the ref, not the working tree", () => {
  const dir = tempRepo({ "b.json": '{"a":1}' });
  fs.writeFileSync(path.join(dir, "b.json"), '{"a":99}');
  assert.deepEqual(readJsonSpec("master:b.json", { cwd: dir }).data, { a: 1 });
});

// --- trailers and commit bodies (the helper every ratchet's escape hatch uses)
test("a trailer with a blank reason is not a value, for every escape-hatch name the ratchets use", () => {
  for (const name of ["Lint-baseline-growth", "Coverage-drop", "Bundle-budget-raise", "Characterization-change", "Test-count-decrease", "Test-skip", "Ratchet-growth"]) {
    assert.deepEqual(trailerValues([`x\n\n${name}:   \n\nmore`, `y\n\n${name}:\t\nz`], name), [], name);
    assert.deepEqual(trailerValues([`x\n\n${name}:   \n\nmore`, `y\n\n${name}: because\n`], name), ["because"], name);
  }
});

test("commitBodies lists the branch's own commits and leaves merge commits out", () => {
  const dir = tempRepo({ "a.txt": "a" });
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });
  git("branch", "base");
  git("checkout", "-q", "-b", "side");
  fs.writeFileSync(path.join(dir, "s.txt"), "s");
  git("add", "s.txt");
  git("commit", "-q", "-m", "side commit\n\nTest-skip: from the side");
  git("checkout", "-q", "-b", "work", "base");
  fs.writeFileSync(path.join(dir, "w.txt"), "w");
  git("add", "w.txt");
  git("commit", "-q", "-m", "work commit");
  git("merge", "-q", "--no-ff", "side", "-m", "Merge side\n\nTest-skip: only in the merge commit");
  const bodies = commitBodies("base", { cwd: dir });
  assert.equal(bodies.some((b) => b.includes("only in the merge commit")), false, "the merge commit is skipped");
  assert.equal(bodies.some((b) => b.includes("work commit")), true);
  assert.equal(bodies.some((b) => b.includes("from the side")), true, "commits that came in through the merge are the branch's own");
  assert.equal(bodies.length, 2);
});
