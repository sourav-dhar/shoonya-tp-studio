// Structure and behaviour tests of the e2e-real CI job (.github/workflows/ci.yml). The YAML is read as text (no YAML
// parser is a dependency of this repo); the scripts of the two steps that handle passwords are also run with stubs.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const WORKFLOW = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
const REQUIRED = JSON.parse(fs.readFileSync(path.join(ROOT, "ops", "release", "required-checks.json"), "utf8"));

// The text of a job under `jobs:` (two-space indent) up to the next job.
function jobBlock(name) {
  const lines = WORKFLOW.split("\n");
  const start = lines.findIndex((l) => l === `  ${name}:`);
  if (start === -1) return "";
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^ {2}[A-Za-z0-9_-]+:/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

// The steps of a job: the text from one "      - " item to the next.
function stepsOf(block) {
  const steps = [];
  for (const line of block.split("\n")) {
    if (/^ {6}- /.test(line)) steps.push([line]);
    else if (steps.length) steps[steps.length - 1].push(line);
  }
  return steps.map((s) => s.join("\n"));
}

// The script of a step's `run:` (single line or block scalar), dedented; "" when it has none.
function scriptOf(step) {
  const lines = step.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)(- )?run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const keyIndent = m[1].length + (m[2] ? 2 : 0);
    if (m[3] !== "|") return m[3];
    const body = [];
    for (let j = i + 1; j < lines.length; j += 1) {
      const indent = /^(\s*)/.exec(lines[j])[1].length;
      if (lines[j].trim() !== "" && indent <= keyIndent) break;
      body.push(lines[j].slice(keyIndent + 2));
    }
    return body.join("\n");
  }
  return "";
}

const commandsOf = (script) => script.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

const JOB = jobBlock("e2e-real");
const STEPS = stepsOf(JOB);
const stepWith = (re) => STEPS.find((s) => re.test(commandsOf(scriptOf(s))));
const START = () => stepWith(/scripts\/preview\.sh up/);
const PLAYWRIGHT = () => STEPS.find((s) => /id: e2e\n/.test(s));
const REDACT = () => STEPS.find((s) => /id: redact\n/.test(s));
const UPLOAD = () => STEPS.find((s) => s.includes("upload-artifact"));

test("e2e-real is a required job that cannot be skipped by another job's failure", () => {
  assert.notEqual(JOB, "", "ci.yml has an e2e-real job");
  assert.match(JOB, /^ {4}name: e2e-real$/m);
  assert.match(JOB, /^ {4}runs-on: ubuntu-26\.04$/m);
  assert.match(JOB, /^ {4}timeout-minutes: \d+$/m);
  assert.doesNotMatch(JOB, /^ {4}(needs|if|permissions|continue-on-error):/m);
  assert.doesNotMatch(JOB, /continue-on-error/);
  assert.ok(REQUIRED.includes("e2e-real"), "ops/release/required-checks.json names e2e-real");
});

test("every action of the job is a first-party action at a full sha, and no script expands an expression", () => {
  const uses = [...JOB.matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((m) => m[1]);
  assert.ok(uses.length >= 6);
  for (const ref of uses) {
    if (ref.startsWith("./")) continue;
    assert.match(ref, /^actions\/[a-z-]+(\/[a-z-]+)?@[0-9a-f]{40}$/, ref);
  }
  for (const step of STEPS) assert.equal(scriptOf(step).includes("${{"), false, step);
  assert.match(JOB, /uses: \.\/\.github\/actions\/core-images\n\s+with: \{ core-ref: "\$\{\{ inputs\.core_ref \}\}" \}/);
});

test("the steps that can generate or print a password open the mask descriptor before anything runs (K-94)", () => {
  for (const [step, command] of [[START(), "scripts/preview.sh up"], [PLAYWRIGHT(), "npx playwright test"]]) {
    assert.ok(step, command);
    const script = commandsOf(scriptOf(step));
    const open = script.indexOf("exec 3>&1");
    const exported = script.indexOf("export ACCOUNTS_MASK_FD=3");
    assert.ok(open !== -1 && open < exported && exported < script.indexOf(command), `exec 3>&1, export, then ${command}`);
    assert.doesNotMatch(script, /ACCOUNTS_MASK_FD=(?!3\b)/, "never empty and never another descriptor");
    assert.match(step, /\n\s+shell: bash\n/, "pipefail and exec");
  }
  assert.equal(STEPS.filter((s) => /preview\.sh (up|seed)|accounts-file\.js ensure/.test(commandsOf(scriptOf(s)))).length, 2);
  const start = commandsOf(scriptOf(START()));
  assert.doesNotMatch(start, /npm run (test:seed-real|preview)|npm [^\n]*preview\.sh/, "preview.sh is not run through npm");
});

test("preview.sh's output, which lists the logins, goes to the masked job log only, never to a file", () => {
  const line = commandsOf(scriptOf(START())).split("\n").find((l) => l.includes("scripts/preview.sh up"));
  assert.match(line, /^\s*scripts\/preview\.sh up --ci-env --no-frontend \|\| preview=\$\?$/);
});

// Runs the start step's script in a sandbox whose preview.sh and npm are stubs.
function runStart({ preview = 0, build = 0 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "start-step-"));
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.mkdirSync(path.join(dir, "bin"));
  fs.writeFileSync(path.join(dir, "scripts", "preview.sh"), `#!/bin/sh\necho "::add-mask::from-fd-$ACCOUNTS_MASK_FD" >&3\necho "preview $*"\nexit ${preview}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "bin", "npm"), `#!/bin/sh\nsleep 0.3\necho "built into $BUILD_PATH"\nif { true >&3; } 2>/dev/null; then echo "build got the mask descriptor"; fi\nexit ${build}\n`, { mode: 0o755 });
  const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", scriptOf(START())], { cwd: dir, encoding: "utf8", env: { PATH: `${dir}/bin:${process.env.PATH}` } });
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

test("the start step: masks reach the job log, both halves run to the end, and either failure fails the step", () => {
  const ok = runStart({});
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /^::add-mask::from-fd-3$/m);
  assert.match(ok.stdout, /preview up --ci-env --no-frontend/);
  assert.match(ok.stdout, /built into build-real/, "the build is waited for and its log printed");
  assert.doesNotMatch(ok.stdout, /build got the mask descriptor/);
  for (const failure of [{ preview: 6 }, { build: 1 }]) {
    const r = runStart(failure);
    assert.notEqual(r.status, 0, JSON.stringify(failure));
    assert.match(r.stdout, /built into build-real/, "the build's log is printed also then");
  }
});

test("the Playwright step runs the named real projects, and its flaky and count steps follow", () => {
  // Whole lines: a trailing `|| true` would turn a failed run green.
  assert.match(commandsOf(scriptOf(PLAYWRIGHT())), /^E2E_REAL=1 npx playwright test \$PW_FLAGS$/m);
  assert.match(commandsOf(scriptOf(PLAYWRIGHT())), /PW_FLAGS=\$\(node scripts\/ci\/pw-projects\.js flags real\)\n/);
  const flaky = stepWith(/flaky-report\.js/);
  assert.match(flaky, /if: \$\{\{ !cancelled\(\) && steps\.e2e\.outcome != 'skipped' \}\}/);
  assert.match(flaky, /FLAKY_FAIL: "\$\{\{ github\.event_name == 'pull_request' && '--fail' \|\| '' \}\}"/);
  assert.equal(scriptOf(flaky), 'node scripts/ci/flaky-report.js reports/pw-results.json --base "$BASE_REF" $FLAKY_FAIL');
  // The counting itself is .github/actions/test-counts (3.0-10c); its wiring here is in test-counts-workflow.test.js.
  const counts = STEPS.filter((s) => s.includes("uses: ./.github/actions/test-counts"));
  assert.equal(counts.length, 1);
  assert.ok(STEPS.indexOf(counts[0]) > STEPS.indexOf(PLAYWRIGHT()), "after the run");
  assert.match(counts[0], /^ {10}name: pw-real$/m);
  assert.match(commandsOf(scriptOf(stepWith(/playwright test --list/))), /^E2E_REAL=1 npx playwright test --list [^|;&\n]* > reports\/pw-list-real\.json$/m);
});

test("only redacted and scanned files are uploaded, on failure, never the state directory or the HTML report", () => {
  const upload = UPLOAD();
  assert.match(upload, /if: \$\{\{ failure\(\) && steps\.redact\.outcome == 'success' \}\}/);
  const paths = upload.slice(upload.indexOf("path:")).split("\n").slice(1).map((l) => l.trim()).filter((l) => l && !/^(retention-days|if-no-files-found|name):/.test(l));
  assert.deepEqual(paths, ["test-results/", "reports/pw-results.json", "reports/backend-logs.txt", "reports/seed.log"]);
  assert.ok(STEPS.indexOf(REDACT()) < STEPS.indexOf(upload), "redact comes first");
  assert.match(REDACT(), /\n\s+if: failure\(\)\n/);
  assert.equal(STEPS.filter((s) => s.includes("upload-artifact")).length, 1);
  // Both are whole lines: a scan that cannot fail the step would let an unredacted file be uploaded.
  for (const command of ["redact", "scan"]) {
    assert.match(commandsOf(scriptOf(REDACT())), new RegExp(`^\\s*node scripts/seed/accounts-file\\.js ${command} ops/preview/\\.state/accounts\\.local\\.json "\\$\\{files\\[@\\]\\}"$`, "m"));
  }
});

const PASSWORD = "pv-abcdefghijklmnopqrstuvwx";

// Runs the redact step's script in a copy of the accounts tool, with a failing docker stub.
function runRedact({ state = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "redact-step-"));
  for (const sub of ["scripts/seed", "bin", "ops/preview/.state", "reports", "test-results/a b"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "scripts", "seed", "accounts-file.js"), path.join(dir, "scripts", "seed", "accounts-file.js"));
  if (state) fs.writeFileSync(path.join(dir, "ops/preview/.state/accounts.local.json"), JSON.stringify({ accounts: { a: { password: PASSWORD } } }));
  fs.writeFileSync(path.join(dir, "ops/preview/.state/seed.log"), `seed ${PASSWORD}\n`);
  fs.writeFileSync(path.join(dir, "reports/pw-results.json"), `{"error":"fill(\\"${PASSWORD}\\")"}`);
  fs.writeFileSync(path.join(dir, "test-results/a b/error-context.md"), `- textbox: ${PASSWORD}\n`);
  fs.writeFileSync(path.join(dir, "test-results/a b/trace.zip"), `zip ${PASSWORD}`);
  fs.writeFileSync(path.join(dir, "bin", "docker"), `#!/bin/sh\necho "log ${PASSWORD}"\n`, { mode: 0o755 });
  const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", scriptOf(REDACT())], { cwd: dir, encoding: "utf8", env: { PATH: `${dir}/bin:${process.env.PATH}` } });
  const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
  return { r, read, dir };
}

test("the redact step clears every text file it uploads and leaves the zipped traces (P-70)", () => {
  const { r, read, dir } = runRedact();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const file of ["reports/backend-logs.txt", "reports/seed.log", "reports/pw-results.json", "test-results/a b/error-context.md"]) {
    assert.equal(read(file).includes(PASSWORD), false, file);
    assert.match(read(file), /\*\*\*/, file);
  }
  assert.match(read("test-results/a b/trace.zip"), /pv-/);
  assert.equal((r.stdout + r.stderr).includes(PASSWORD), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the redact step succeeds with a warning when no password was ever generated", () => {
  const { r, dir } = runRedact({ state: false });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /no accounts file yet/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("unit parses the real list too", () => {
  assert.match(jobBlock("unit"), /E2E_REAL=1 npx playwright test --list --reporter=json > reports\/pw-list-real\.json/);
});
