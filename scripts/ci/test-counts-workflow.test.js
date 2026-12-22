// The wiring of the test-count ratchet (3.0-10c): .github/actions/test-counts/action.yml and its use in ci.yml. The YAML
// is read as text (no YAML parser is a dependency of this repo). The action's own shell scripts are also run here, in a
// temporary repository, the way Actions runs them (bash -eo pipefail).
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const WORKFLOW = read(".github/workflows/ci.yml");
const ACTION_FILE = ".github/actions/test-counts/action.yml";
const ACTION = fs.existsSync(path.join(ROOT, ACTION_FILE)) ? read(ACTION_FILE) : "";
const USES = "uses: ./.github/actions/test-counts";

function jobBlocks() {
  const lines = WORKFLOW.slice(WORKFLOW.indexOf("\njobs:\n")).split("\n");
  const jobs = {};
  let name = null;
  for (const line of lines) {
    const m = /^ {2}([A-Za-z0-9_-]+):$/.exec(line);
    if (m) name = m[1];
    if (name) jobs[name] = `${jobs[name] || ""}${line}\n`;
  }
  return jobs;
}

// The "- " items at the steps' indent of a job (6 spaces) or of the composite action (4 spaces).
function steps(block, indent) {
  const out = [];
  let current = null;
  for (const line of block.split("\n")) {
    if (line.startsWith(`${" ".repeat(indent)}- `)) out.push((current = []));
    else if (current && line.trim() && !line.startsWith(" ".repeat(indent + 1))) current = null;
    if (current) current.push(line);
  }
  return out.map((s) => s.join("\n"));
}

const actionSteps = steps(ACTION, 4);
const stepWith = (text) => actionSteps.find((s) => s.includes(text)) || "";
const indexOfStep = (text) => actionSteps.findIndex((s) => s.includes(text));

function script(step) {
  const lines = step.split("\n");
  const i = lines.findIndex((l) => /(^| )run: \|$/.test(l));
  if (i === -1) return (/(?:^| )run: (.+)$/m.exec(step) || [])[1] || "";
  const indent = lines[i + 1].length - lines[i + 1].trimStart().length;
  const body = [];
  for (const line of lines.slice(i + 1)) {
    if (line.trim() && line.length - line.trimStart().length < indent) break;
    body.push(line.slice(indent));
  }
  return body.join("\n");
}

const USERS = Object.entries(jobBlocks()).filter(([, block]) => block.includes(USES));

test("nothing compares with a committed counts file, and only the action calls the checker", () => {
  assert.doesNotMatch(WORKFLOW, /check-test-counts|--exact|test-baseline\.json/);
  assert.doesNotMatch(ACTION, /--exact/);
  assert.equal(fs.existsSync(path.join(ROOT, "docs/handoff/test-baseline.json")), false);
});

test("the jobs that count tests are unit (Jest), e2e-mocked and e2e-real (Playwright), each under its own name", () => {
  const names = USERS.map(([job, block]) => [job, /^ {10}name: (\S+)$/m.exec(block.slice(block.indexOf(USES)))[1]]);
  for (const [job, name] of [["unit", "jest"], ["e2e-mocked", "pw"], ["e2e-real", "pw-real"]]) {
    assert.ok(names.some(([j, n]) => j === job && n === name), `${job} counts as ${name}`);
  }
  assert.equal(new Set(names.map(([, n]) => n)).size, names.length, "one cache name per job");
});

test("every job that counts may read the caches, has the history, and has time to wait", () => {
  // For the whole workflow, not per job: a job-level block would be one more thing a new counting job can forget.
  const top = WORKFLOW.slice(WORKFLOW.indexOf("\npermissions:\n"), WORKFLOW.indexOf("\nenv:\n"));
  assert.deepEqual(top.split("\n").filter((l) => l && !l.trimStart().startsWith("#")), ["permissions:", "  contents: read", "  actions: read"]);
  for (const [job, block] of USERS) {
    assert.doesNotMatch(block, /^ {4}permissions:/m, `${job} would replace the workflow's permissions`);
    assert.match(block, /fetch-depth: 0/, job);
    const minutes = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(block)[1]);
    assert.ok(minutes >= 30, `${job}: ${minutes} minutes leave no room for the 15-minute wait`);
  }
});

test("the count step runs after the tests, also when they failed, and on a push whatever happened before", () => {
  for (const [job, id] of [["unit", "jest"], ["e2e-mocked", "e2e"], ["e2e-real", "e2e"]]) {
    const list = steps(jobBlocks()[job] || "", 6);
    const count = list.findIndex((s) => s.includes(USES));
    assert.ok(count > list.findIndex((s) => s.includes(`id: ${id}\n`)), `${job}: after the ${id} step`);
    const condition = `if: \${{ !cancelled() && (steps.${id}.outcome != 'skipped' || github.event_name != 'pull_request') }}`;
    assert.ok(list[count].includes(condition), `${job}: ${condition}`);
    assert.match(list[count], new RegExp(`tests-passed: \\$\\{\\{ steps\\.${id}\\.outcome == 'success'`), job);
  }
});

test("e2e-mocked checks out before its build guard, so a master run without a bundle still carries the floor", () => {
  const list = steps(jobBlocks()["e2e-mocked"], 6);
  const checkout = list.findIndex((s) => s.includes("actions/checkout@"));
  const guard = list.findIndex((s) => s.includes("The e2e bundle was built"));
  assert.equal(checkout, 0);
  assert.equal(guard, 1);
  assert.match(list[guard], /if: needs\.build-e2e\.result != 'success'/);
});

test("the restore directory is emptied right before the restore, which runs only when the wait found master's entry", () => {
  const rm = actionSteps.findIndex((s) => /run: rm -rf reports\/base-counts$/.test(s));
  const restore = indexOfStep("actions/cache/restore@");
  assert.ok(indexOfStep("wait-base-cache.js") < rm && rm >= 0);
  assert.equal(restore, rm + 1);
  // a run that saves always restores: a floor must never restart from its own measurement while an older one exists
  assert.match(actionSteps[restore], /if: steps\.wait\.outputs\.restore == 'true' \|\| steps\.base\.outputs\.saving == 'true'$/m);
  assert.match(actionSteps[restore], /key: test-counts-\$\{\{ inputs\.name \}\}\.\$\{\{ steps\.base\.outputs\.sha \}\}-latest$/m);
  assert.ok(
    actionSteps[restore].includes(
      "restore-keys: |\n" +
        "          test-counts-${{ inputs.name }}.${{ steps.base.outputs.sha }}-\n" +
        "          ${{ steps.base.outputs.saving == 'true' && format('test-counts-{0}.', inputs.name) || format('test-counts-{0}.{1}-', inputs.name, steps.base.outputs.sha) }}",
    ),
    "the base commit's entries first; only a saving run falls back to the newest entry of this name",
  );
});

test("counts are saved by runs on master only, under the commit's own sha and the run attempt", () => {
  const save = stepWith("actions/cache/save@");
  assert.match(save, /if: \$\{\{ !cancelled\(\) && steps\.floor\.outputs\.saved == 'true' \}\}/);
  assert.match(save, /key: test-counts-\$\{\{ inputs\.name \}\}\.\$\{\{ github\.sha \}\}-\$\{\{ github\.run_id \}\}\.\$\{\{ github\.run_attempt \}\}$/m);
  assert.match(stepWith("id: floor"), /if: \$\{\{ !cancelled\(\) && steps\.base\.outputs\.saving == 'true' \}\}/);
  const paths = [...ACTION.matchAll(/^ +path: (\S+.*)$/gm)].map((m) => m[1]);
  assert.equal(paths.length, 2);
  assert.equal(paths[0], paths[1], "a cache entry is found only under the path it was saved from");
});

test("the real-backend job lists its own projects, compares them with that list and saves them apart", () => {
  const list = steps(jobBlocks()["e2e-real"], 6);
  const listing = list.find((s) => s.includes("id: list")) || "";
  assert.ok(listing.includes("if: ${{ !cancelled() && steps.e2e.outcome != 'skipped' }}"), listing);
  const lines = script(listing).split("\n");
  for (const line of [
    "PW_FLAGS=$(node scripts/ci/pw-projects.js flags real)",
    "PW_CSV=$(node scripts/ci/pw-projects.js csv real)",
    "E2E_REAL=1 npx playwright test --list --reporter=json $PW_FLAGS > reports/pw-list-real.json", // no `|| true`
    'echo "projects=$PW_CSV" >> "$GITHUB_OUTPUT"',
  ]) assert.ok(lines.includes(line), line);
  const count = list.find((s) => s.includes(USES)) || "";
  assert.match(count, /^ {10}list-key: pwRealProjects$/m);
  assert.ok(
    count.includes(
      "measure: ${{ steps.list.outcome == 'success' && format('--project-list pwRealProjects --projects {0} --playwright reports/pw-list-real.json --playwright-results reports/pw-results.json', steps.list.outputs.projects) || '' }}",
    ),
    count,
  );
  assert.match(count, /tests-passed: \$\{\{ steps\.e2e\.outcome == 'success' && steps\.list\.outcome == 'success' \}\}$/m);
});

test("the action's own actions are pinned by sha (it runs in the job that handles passwords), and its check cannot be waved through", () => {
  const uses = [...ACTION.matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((m) => m[1]);
  assert.equal(uses.length, 2);
  for (const ref of uses) assert.match(ref, /^actions\/cache\/(restore|save)@[0-9a-f]{40}$/);
  assert.doesNotMatch(ACTION, /continue-on-error/);
  assert.ok(script(stepWith("id: check")).split("\n").includes('node scripts/ci/check-test-counts.js "${args[@]}" $MEASURE'));
});

test("no script of the action expands an expression", () => {
  const scripts = actionSteps.map(script).filter(Boolean);
  assert.ok(scripts.length >= 5);
  for (const s of scripts) assert.doesNotMatch(s, /\$\{\{/);
});

// ---- the scripts, run ----

function checkout() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "counts-action-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "scripts/ci"), { recursive: true });
  for (const f of ["lib.js", "pw-projects.js", "test-counts.js", "counts-base.js", "check-test-counts.js", "wait-base-cache.js"]) {
    fs.copyFileSync(path.join(__dirname, f), path.join(dir, "scripts/ci", f));
  }
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ config: { pwProjects: "desktop" } }));
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("commit", "-q", "--allow-empty", "-m", "head");
  return dir;
}

function put(dir, file, value) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), JSON.stringify(value));
}

function bash(dir, text, env) {
  const base = { ...process.env, CI_REPO_ROOT: dir };
  delete base.GITHUB_STEP_SUMMARY;
  delete base.GITHUB_OUTPUT;
  return spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", text], { cwd: dir, encoding: "utf8", env: { ...base, ...env } });
}

const jestReport = (n) => ({ numTotalTests: n, numPendingTests: 0, numTodoTests: 0 });
const counts = (n) => ({ jest: n, skipped: { jest: 0 } });

function check(dir, { saving = "false", passed = "true", matched = "", found = matched ? "true" : "false", measured }) {
  if (measured !== undefined) put(dir, "reports/jest.json", jestReport(measured));
  const sha = execFileSync("git", ["rev-parse", "HEAD^1"], { cwd: dir, encoding: "utf8" }).trim();
  return bash(dir, script(stepWith("id: check")), { SAVING: saving, NAME: "jest", SHA: sha, PASSED: passed, FOUND: found, MATCHED: matched, MEASURE: "--jest reports/jest.json" });
}

const saved = (dir) => JSON.parse(fs.readFileSync(path.join(dir, "reports/test-counts-jest.json"), "utf8"));
const RESTORED = "reports/base-counts/test-counts-jest.json";

test("a pull request run fails closed without a restored entry, even with a counts file lying in its place", () => {
  const dir = checkout();
  put(dir, RESTORED, counts(1));
  const r = check(dir, { measured: 4 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /re-run this job/);
});

test("a pull request run compares with the restored entry and saves nothing", () => {
  const dir = checkout();
  put(dir, RESTORED, counts(5));
  assert.equal(check(dir, { matched: "k", measured: 5 }).status, 0);
  const low = check(dir, { matched: "k", measured: 4 });
  assert.equal(low.status, 1, low.stdout + low.stderr);
  assert.match(low.stdout, /jest: 5 -> 4/);
  assert.equal(fs.existsSync(path.join(dir, "reports/test-counts-jest.json")), false);
});

test("a saving run whose found entry was not restored saves nothing", () => {
  const dir = checkout();
  const r = check(dir, { saving: "true", found: "true", measured: 4 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(fs.existsSync(path.join(dir, "reports/test-counts-jest.json")), false);
});

test("a push run saves the floor, and never one that was lying there before", () => {
  const dir = checkout();
  put(dir, RESTORED, counts(5));
  put(dir, "reports/test-counts-jest.json", counts(1));
  const red = check(dir, { saving: "true", matched: "k", measured: 4 });
  assert.equal(red.status, 1, red.stdout + red.stderr);
  assert.deepEqual(saved(dir), counts(5));
  const carried = check(dir, { saving: "true", passed: "false", matched: "k", measured: 2 });
  assert.equal(carried.status, 0, carried.stdout + carried.stderr);
  assert.deepEqual(saved(dir), counts(5));
  put(dir, "reports/test-counts-jest.json", counts(1));
  put(dir, "reports/jest.json", "not a report");
  fs.rmSync(path.join(dir, RESTORED));
  const first = check(dir, { saving: "true", passed: "false" });
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.equal(fs.existsSync(path.join(dir, "reports/test-counts-jest.json")), false);
});

test("the floor step hands the saved file to the cache from a fresh directory, and says when there is none", () => {
  const dir = checkout();
  const output = path.join(dir, "out");
  const floor = () => {
    fs.writeFileSync(output, "");
    const r = bash(dir, script(stepWith("id: floor")), { NAME: "jest", GITHUB_OUTPUT: output });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return fs.readFileSync(output, "utf8");
  };
  put(dir, RESTORED, counts(9)); // the base's entry must not be saved again under this commit
  assert.equal(floor(), "");
  assert.equal(fs.existsSync(path.join(dir, RESTORED)), false);
  put(dir, "reports/test-counts-jest.json", counts(7));
  assert.equal(floor(), "saved=true\n");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, RESTORED), "utf8")), counts(7));
});

test("the wait step goes on when nothing was found, and fails on exit 2", () => {
  const dir = checkout();
  const text = script(stepWith("wait-base-cache.js"));
  const stubbed = (code) => bash(dir, `node() { return ${code}; }\n${text}`, { NAME: "jest", SHA: "HEAD", LIST_KEY: "" });
  assert.equal(stubbed(0).status, 0);
  assert.equal(stubbed(1).status, 0);
  assert.notEqual(stubbed(2).status, 0);
});

test("the base commit per event, and which runs save", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "counts-base-step-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "master");
  const commit = (m) => {
    git("commit", "-q", "--allow-empty", "-m", m);
    return git("rev-parse", "HEAD");
  };
  const root = commit("root");
  const tip = commit("master tip");
  git("update-ref", "refs/remotes/origin/master", tip);
  git("checkout", "-q", "-b", "stack", root);
  const stacked = commit("a stacked branch");
  commit("on top of it"); // HEAD^1 = stacked, as in a merge ref of a pull request into that branch
  const at = (env) => {
    const output = path.join(dir, "..", `${path.basename(dir)}.out`);
    fs.writeFileSync(output, "");
    const r = bash(dir, script(stepWith("id: base")), { BEFORE: "", BASE_BRANCH: "", REF: "", GITHUB_OUTPUT: output, ...env });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return Object.fromEntries(fs.readFileSync(output, "utf8").trim().split("\n").map((l) => l.split("=")));
  };
  const master = { REF: "refs/heads/master" };
  // a push compares with the previous tip (also right for a rebase merge of several commits), else the first parent
  assert.deepEqual(at({ EVENT: "push", ...master, BEFORE: root }), { sha: root, saving: "true" });
  assert.deepEqual(at({ EVENT: "push", ...master, BEFORE: "0".repeat(40) }), { sha: stacked, saving: "true" });
  assert.deepEqual(at({ EVENT: "workflow_dispatch", ...master }), { sha: stacked, saving: "true" });
  assert.deepEqual(at({ EVENT: "workflow_dispatch", REF: "refs/heads/x" }), { sha: tip, saving: "false" });
  assert.deepEqual(at({ EVENT: "pull_request", BASE_BRANCH: "master" }), { sha: stacked, saving: "false" });
  // no master run ever saved a stacked branch's commit: the newest master commit the run contains
  assert.deepEqual(at({ EVENT: "pull_request", BASE_BRANCH: "stack" }), { sha: root, saving: "false" });
});
