// Structure tests of .github/workflows/release.yml. They read the YAML as text (no YAML parser is a dependency of this
// repo) and pin the properties that keep the signing key where it belongs: a release is dispatched by hand from master
// only, the key is visible to exactly one step of one job that runs nothing but the committed release scripts, the job
// that runs npm has no key and a read-only token, every action is pinned to a commit, no expression is expanded inside
// a script, and the tag is chosen once by a job that runs no npm and never taken from the build job. Docs:
// docs/handoff/RELEASE.md ("What the workflow guarantees").
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const RELEASE = fs.readFileSync(path.join(ROOT, ".github", "workflows", "release.yml"), "utf8");
const CI = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
const REQUIRED = JSON.parse(fs.readFileSync(path.join(ROOT, "ops", "release", "required-checks.json"), "utf8"));

// The text of a job under `jobs:` (two-space indent) up to the next job.
function jobBlock(text, name) {
  const lines = text.split("\n");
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

// Steps of a job: the text from one "- " item at the steps' indent to the next.
function stepsOf(block) {
  const lines = block.split("\n");
  const steps = [];
  let current = null;
  let indent = -1;
  let inSteps = false;
  for (const line of lines) {
    if (/^ {4}steps:\s*$/.test(line)) {
      inSteps = true;
      continue;
    }
    if (!inSteps) continue;
    const m = /^(\s*)- (?:name|id|uses|run|if|shell)\b/.exec(line);
    if (m && (indent === -1 || m[1].length === indent)) {
      indent = m[1].length;
      current = [];
      steps.push(current);
    }
    if (current) current.push(line);
  }
  return steps.map((s) => s.join("\n"));
}

// The script text of every `run:` in a block (single line or block scalar).
function runScripts(block) {
  const lines = block.split("\n");
  const scripts = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const keyIndent = m[1].length + (lines[i].includes("- run:") ? 2 : 0);
    if (m[2] === "|" || m[2] === ">" || m[2] === "|-") {
      const body = [];
      for (let j = i + 1; j < lines.length; j += 1) {
        const indent = /^(\s*)/.exec(lines[j])[1].length;
        if (lines[j].trim() !== "" && indent <= keyIndent) break;
        body.push(lines[j]);
      }
      scripts.push(body.join("\n"));
    } else {
      scripts.push(m[2]);
    }
  }
  return scripts;
}

const GATE = jobBlock(RELEASE, "gate");
const BUILD = jobBlock(RELEASE, "build");
const SIGN = jobBlock(RELEASE, "sign");
const JOBS = { gate: GATE, build: BUILD, sign: SIGN };

// Position of the first step (index) whose text matches; -1 when none.
const stepIndex = (steps, re) => steps.findIndex((s) => re.test(s));

test("the workflow has exactly three jobs: gate, build, sign", () => {
  for (const [name, block] of Object.entries(JOBS)) assert.notEqual(block, "", `job ${name} exists`);
  const afterJobs = RELEASE.split(/^jobs:\n/m)[1];
  assert.deepEqual([...afterJobs.matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)].map((m) => m[1]), ["gate", "build", "sign"]);
});

test("it runs only on workflow_dispatch, with one boolean input dry_run that defaults to true", () => {
  assert.match(RELEASE, /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}dry_run:\n {8}description: .*\n {8}type: boolean\n {8}default: true\n/m);
  assert.doesNotMatch(RELEASE, /pull_request|pull_request_target|workflow_run|workflow_call|^ {2}push:|schedule:|repository_dispatch/m);
  assert.doesNotMatch(RELEASE, /^on:\n(?: {2}.*\n)*? {2}(?!workflow_dispatch)[a-z_]+:/m, "no second trigger");
});

test("a release is dispatched from master only, and the gate's first step refuses anything else", () => {
  const steps = stepsOf(GATE);
  assert.match(steps[0], /name: Releases run from master, by hand/);
  assert.match(steps[0], /EVENT: \$\{\{ github\.event_name \}\}/);
  assert.match(steps[0], /REF: \$\{\{ github\.ref \}\}/);
  assert.match(steps[0], /\[ "\$EVENT" != workflow_dispatch \] \|\| \[ "\$REF" != refs\/heads\/master \]/);
  assert.match(steps[0], /exit 1/);
  const signSteps = stepsOf(SIGN);
  assert.match(signSteps[0], /\[ "\$REF" = refs\/heads\/master \]/, "the signing job checks the ref itself too");
  assert.doesNotMatch(RELEASE, /if: .*github\.ref/, "the ref is not a skipping condition anywhere: a skipped job reads as passing");
});

test("I-1: a re-run of an old run cannot release old code: the gate needs the current master tip and a first attempt", () => {
  const first = stepsOf(GATE)[0];
  assert.match(first, /RUN_ATTEMPT: \$\{\{ github\.run_attempt \}\}/);
  assert.match(first, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(first, /\[ "\$RUN_ATTEMPT" != 1 \]/, "a re-run (attempt 2 or later) is refused");
  assert.match(first, /dispatch a new run/);
  assert.match(first, /gh api "repos\/\$GITHUB_REPOSITORY\/commits\/master" --jq \.sha/, "the current tip of master is read from GitHub");
  assert.match(first, /\[ "\$tip" != "\$GITHUB_SHA" \]/, "the run's commit must be that tip");
  assert.match(first, /not the current tip of master/);
  const refuse = first.indexOf("exit 1");
  assert.ok(first.indexOf("RUN_ATTEMPT\" != 1") < first.indexOf("gh api"), "the attempt check needs no network and comes first");
  assert.ok(refuse > 0);
  // the signing job refuses a re-run too (a re-run of only that job keeps the first attempt's tag)
  const sign0 = stepsOf(SIGN)[0];
  assert.match(sign0, /RUN_ATTEMPT: \$\{\{ github\.run_attempt \}\}/);
  assert.match(sign0, /\[ "\$RUN_ATTEMPT" = 1 \]/);
  assert.match(sign0, /\[ "\$REF" = refs\/heads\/master \]/);
});

test("I-2b: the release build installs with --ignore-scripts (only core-js, core-js-pure and fsevents have install scripts)", () => {
  const installs = runScripts(BUILD).filter((s) => /npm ci/.test(s));
  assert.deepEqual(installs, ["npm ci --legacy-peer-deps --ignore-scripts"]);
});

test("I-2c: the install runs no script, so the release patches Label Studio itself, between install and build", () => {
  const steps = stepsOf(BUILD);
  const patch = stepIndex(steps, /run: node scripts\/patch-label-studio\.js/);
  assert.ok(patch > stepIndex(steps, /npm ci/), "after the install");
  assert.ok(patch < stepIndex(steps, /npx react-scripts build/), "before the build");
});

test("M-6: the release group is keyed on the ref, so a dispatch from another branch never queues behind or ahead of master's; ci.yml's group also holds the event name", () => {
  assert.match(RELEASE, /^concurrency:\n(?: {2}#.*\n)* {2}group: release-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false\n/m);
  assert.match(CI, /^concurrency:\n(?: {2}#.*\n)* {2}group: ci-\$\{\{ github\.event\.pull_request\.number \|\| format\('\{0\}-\{1\}', github\.event_name, github\.sha\) \}\}\n/m);
});

test("M-4d: the mailbox is a plain address (letters, digits and ._%+- before the at sign) in the gate, so no shell metacharacter gets through", () => {
  assert.match(GATE, /\^\[A-Za-z0-9\._%\+-\]\+@\[A-Za-z0-9\.-\]\+\$/);
  assert.doesNotMatch(GATE, /\[\^@\[:space:\]:\]/);
});

test("permissions are least privilege per job; only the signing job can write", () => {
  assert.match(RELEASE, /^permissions:\n {2}contents: read\n/m);
  assert.match(GATE, /^ {4}permissions:\n {6}contents: read\n {6}checks: read\n {6}actions: read\n {4}(?!permissions)/m);
  assert.match(BUILD, /^ {4}permissions:\n {6}contents: read\n {4}(?!permissions)/m);
  assert.match(SIGN, /^ {4}permissions:\n {6}contents: write\n {6}actions: read\n {4}(?!permissions)/m);
  assert.equal((RELEASE.match(/: write\b/g) || []).length, 1, "one write permission in the whole file");
  assert.doesNotMatch(RELEASE, /write-all|id-token|packages:|pull-requests:|statuses:|security-events:|deployments:/);
  for (const name of ["gate", "build", "sign"]) assert.match(JOBS[name], /^ {4}timeout-minutes: \d+$/m, `${name} has a timeout`);
  for (const name of ["gate", "build", "sign"]) assert.match(JOBS[name], /^ {4}runs-on: ubuntu-26\.04$/m, `${name} runs on the pinned image`);
});

test("never cancelled half way", () => {
  assert.match(RELEASE, /^concurrency:\n(?: {2}#.*\n)* {2}group: release-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false\n/m);
});

test("every action is pinned to the full commit sha of an upstream tag, and only three actions are used", () => {
  const PINS = {
    "actions/checkout": ["11d5960a326750d5838078e36cf38b85af677262", "v4.4.0"],
    "actions/setup-node": ["49933ea5288caeca8642d1e84afbd3f7d6820020", "v4.4.0"],
    "actions/upload-artifact": ["ea165f8d65b6e75b540449e92b4886f43607fa02", "v4.6.2"],
  };
  const uses = [...RELEASE.matchAll(/^\s*(?:- )?uses: (\S+) # (\S+)$/gm)];
  assert.equal(uses.length, [...RELEASE.matchAll(/^\s*(?:- )?uses:/gm)].length, "every uses: has a version comment");
  assert.ok(uses.length >= 6);
  for (const [, ref, version] of uses) {
    const [name, sha] = ref.split("@");
    assert.ok(PINS[name], `${name} is an allowed action`);
    assert.equal(sha, PINS[name][0], `${name} is pinned to the verified commit`);
    assert.equal(version, PINS[name][1]);
  }
  assert.doesNotMatch(RELEASE, /uses: \.\//, "no local or reusable workflow");
  assert.doesNotMatch(RELEASE, /uses: docker:/);
});

test("the pins are the ones ci.yml uses for the same actions", () => {
  for (const [, ref] of RELEASE.matchAll(/uses: (\S+@[0-9a-f]{40})/g)) assert.ok(CI.includes(ref), `${ref} is also pinned in ci.yml`);
});

test("every checkout drops the token; the gate and the signing job check out only the release scripts and keys", () => {
  for (const block of Object.values(JOBS)) {
    const checkouts = stepsOf(block).filter((s) => /uses: actions\/checkout@/.test(s));
    assert.equal(checkouts.length, 1);
    assert.match(checkouts[0], /persist-credentials: false/);
  }
  for (const block of [GATE, SIGN]) {
    const co = stepsOf(block).find((s) => /uses: actions\/checkout@/.test(s));
    assert.match(co, /sparse-checkout: \|\n\s+scripts\/release\n\s+ops\/release\n\s+sparse-checkout-cone-mode: false/);
    assert.doesNotMatch(co, /fetch-depth|ref:|repository:|path:/);
  }
});

test("no run script expands an expression: values reach scripts through env only", () => {
  const scripts = runScripts(RELEASE);
  assert.ok(scripts.length >= 12);
  for (const script of scripts) assert.equal(script.includes("${{"), false, `an expression inside a script:\n${script}`);
  assert.doesNotMatch(RELEASE, /github\.event\.(?!repository)|github\.head_ref|github\.actor|inputs\.(?!dry_run)/, "no free-text context value is read at all");
  assert.doesNotMatch(RELEASE, /\$\{\{ *secrets\. *\}\}|secrets: inherit|toJSON\(secrets\)/);
});

test("the signing key is visible to exactly one step: the Sign step of the signing job, as its own env", () => {
  const code = RELEASE.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.equal([...code.matchAll(/RELEASE_SIGNING_KEY/g)].length, 2, "outside comments: the env name and the secret it reads");
  const holders = Object.entries(JOBS).flatMap(([name, block]) => stepsOf(block).filter((s) => s.includes("secrets.RELEASE_SIGNING_KEY")).map((s) => [name, s]));
  assert.equal(holders.length, 1);
  assert.equal(holders[0][0], "sign");
  assert.match(holders[0][1], /name: Sign \(the only step that sees the key\)/);
  assert.match(holders[0][1], /RELEASE_SIGNING_KEY: \$\{\{ secrets\.RELEASE_SIGNING_KEY \}\}/);
  assert.match(holders[0][1], /RELEASE_ALLOWED_SIGNERS: ops\/release\/allowed_signers/);
  assert.match(holders[0][1], /run: scripts\/release\/sign\.sh dist "\$TAG"/);
  // not on the job, not on the workflow
  const jobHead = SIGN.split(/^ {4}steps:/m)[0];
  assert.doesNotMatch(jobHead, /RELEASE_SIGNING_KEY/);
  assert.doesNotMatch(RELEASE.split(/^jobs:/m)[0], /secrets\./);
  assert.doesNotMatch(runScripts(RELEASE).join("\n"), /RELEASE_SIGNING_KEY/, "no script mentions the key");
});

test("only the signing job has the environment, and no other job can reach its secrets", () => {
  assert.match(SIGN, /^ {4}environment: release$/m);
  assert.equal((RELEASE.match(/^\s+environment:/gm) || []).length, 1);
  assert.doesNotMatch(GATE + BUILD, /environment:/);
  const allowed = ["REACT_APP_BASE_URL", "REACT_APP_JOIN_EMAIL", "RELEASE_SIGNING_KEY"];
  for (const m of RELEASE.matchAll(/secrets\.([A-Z_]+)/g)) assert.ok(allowed.includes(m[1]), `${m[1]} is a known secret`);
  assert.doesNotMatch(BUILD, /RELEASE_SIGNING_KEY|GH_TOKEN|github\.token|secrets\.GITHUB_TOKEN/, "the build job has neither the key nor a token in its environment");
});

test("the build job has no key, no token and the plain read-only permission, and builds with the two build values", () => {
  assert.doesNotMatch(BUILD, /secrets\.(?!REACT_APP_BASE_URL|REACT_APP_JOIN_EMAIL)/);
  const steps = stepsOf(BUILD);
  const build = steps.find((s) => /npx react-scripts build/.test(s));
  assert.ok(build);
  for (const needle of ["CI: false", "DISABLE_ESLINT_PLUGIN: true", "GENERATE_SOURCEMAP: false", "PUBLIC_URL: /", "REACT_APP_BASE_URL: ${{ secrets.REACT_APP_BASE_URL }}", "REACT_APP_JOIN_EMAIL: ${{ secrets.REACT_APP_JOIN_EMAIL }}"]) {
    assert.ok(build.includes(needle), `the production build sets ${needle}`);
  }
  const setup = steps.find((s) => /uses: actions\/setup-node@/.test(s));
  assert.doesNotMatch(setup, /cache:/, "no package cache is restored into the release build");
  assert.doesNotMatch(BUILD, /actions\/cache/);
});

test("build steps run in order: install, build, check the bundle, smoke test, pack, upload under a fixed name", () => {
  const steps = stepsOf(BUILD);
  const order = [/npm ci --legacy-peer-deps/, /npx react-scripts build/, /scripts\/release\/check-build\.sh build "\$BASE_URL"/, /playwright test --config e2e-release\/playwright\.config\.js/, /scripts\/release\/package\.sh build "\$TAG" dist/, /uses: actions\/upload-artifact@/].map((re) => stepIndex(steps, re));
  assert.ok(order.every((i) => i >= 0), `every step exists: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, "in that order");
  const up = steps[order[5]];
  assert.match(up, /name: release-unsigned\n\s+path: dist\n/);
  assert.match(up, /if-no-files-found: error/);
});

test("the gate runs no npm, no node and no third-party code, and its steps run in order", () => {
  assert.doesNotMatch(runScripts(GATE).join("\n"), /\b(npm|npx|node|yarn|pip)\b/);
  assert.doesNotMatch(GATE, /setup-node|actions\/cache/);
  const steps = stepsOf(GATE);
  const order = [/name: Releases run from master/, /uses: actions\/checkout@/, /name: The signing public key is committed/, /scripts\/release\/ci-green\.sh "\$GITHUB_SHA" ops\/release\/required-checks\.json/, /name: The build values are set and well formed/, /id: tag/].map((re) => stepIndex(steps, re));
  assert.ok(order.every((i) => i >= 0), `every step exists: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, "master first, tag last");
  assert.match(steps[order[2]], /namespaces="shoonya-frontend-release" ssh-ed25519/);
  const gh = steps[order[3]];
  assert.match(gh, /GH_TOKEN: \$\{\{ github\.token \}\}/);
});

test("the tag is chosen once, in the gate, validated, and the other jobs take the gate's value, never the build job's", () => {
  assert.equal([...RELEASE.matchAll(/date -u/g)].length, 1);
  assert.match(GATE, /date -u \+%Y%m%d-%H%M\)-\$\{GITHUB_SHA::7\}/);
  assert.match(GATE, /\^frontend-\[0-9\]\{8\}-\[0-9\]\{4\}-\[0-9a-f\]\{7\}\$/);
  assert.match(GATE, /outputs:\n {6}tag: \$\{\{ steps\.tag\.outputs\.tag \}\}/);
  assert.doesNotMatch(RELEASE, /needs\.build\.outputs/);
  assert.match(BUILD, /needs: gate\n/);
  assert.match(SIGN, /needs: \[gate, build\]\n/);
  for (const block of [BUILD, SIGN]) assert.match(block, /^ {4}env:\n {6}TAG: \$\{\{ needs\.gate\.outputs\.tag \}\}$/m);
  assert.doesNotMatch(BUILD, /outputs:/, "the build job outputs nothing the signing job could read");
});

test("the signing job runs only repository release scripts: no npm, npx, node, cache, pip or third-party action but the artifact upload", () => {
  const scripts = runScripts(SIGN).join("\n");
  assert.doesNotMatch(scripts, /\b(npm|npx|node|yarn|pnpm|pip|pip3|curl|wget)\b/);
  assert.doesNotMatch(SIGN, /setup-node|actions\/cache|download-artifact|actions\/github-script/);
  const used = [...SIGN.matchAll(/uses: (actions\/[a-z-]+)@/g)].map((m) => m[1]).sort();
  assert.deepEqual(used, ["actions/checkout", "actions/upload-artifact"]);
  for (const line of scripts.split("\n")) {
    const m = /(scripts\/release\/[A-Za-z0-9._-]+)/.exec(line);
    if (m) assert.match(m[1], /^scripts\/release\/(archive\.py|check-build\.sh|sign\.sh|verify\.sh|publish\.sh)$/, `${m[1]} is a release script`);
  }
});

test("the signing job's steps: master, checkout, tag, download, re-check, sign, verify, then upload (dry run) or publish", () => {
  const steps = stepsOf(SIGN);
  const order = [
    /name: Releases run from master/,
    /uses: actions\/checkout@/,
    /name: The tag is the gate's, well formed, and for this commit/,
    /gh run download "\$GITHUB_RUN_ID" --repo "\$GITHUB_REPOSITORY" --name release-unsigned --dir dist/,
    /archive\.py inspect "dist\/\$TAG\.tar\.gz"/,
    /check-build\.sh "\$RUNNER_TEMP\/unpacked" "\$BASE_URL"/,
    /name: Sign/,
    /scripts\/release\/verify\.sh dist ops\/release\/allowed_signers "\$TAG"/,
    /name: Keep the signed files of a dry run/,
    /scripts\/release\/publish\.sh dist "\$TAG" ops\/release\/allowed_signers/,
  ].map((re) => stepIndex(steps, re));
  assert.ok(order.every((i) => i >= 0), `every step exists: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(steps[order[2]], /\$\{TAG##\*-\}" = "\$\{GITHUB_SHA::7\}"/, "the tag's commit is this commit");
  assert.match(steps[order[5]], /BASE_URL: \$\{\{ secrets\.REACT_APP_BASE_URL \}\}/, "the expected API origin comes from the secret");
  assert.match(steps[order[5]], /tar -xzf "dist\/\$TAG\.tar\.gz" -C "\$RUNNER_TEMP\/unpacked" --no-same-owner --no-same-permissions/);
  assert.match(steps[order[7]], /RELEASE_MODE: "1"/, "release-mode verification demands the tag");
  assert.match(steps[order[8]], /if: \$\{\{ inputs\.dry_run \}\}/);
  assert.match(steps[order[8]], /name: release-dry-run/);
  assert.match(steps[order[9]], /if: \$\{\{ !inputs\.dry_run \}\}/);
  assert.equal(steps.filter((s) => /scripts\/release\/sign\.sh/.test(s)).length, 1, "signed once");
  assert.equal(stepIndex(steps, /uses: actions\/upload-artifact@(?![\s\S]*release-dry-run)/), -1, "the only upload is the dry run's");
});

test("the token is given only to the steps that call gh, and the signing step has none", () => {
  const holders = Object.entries(JOBS).flatMap(([name, block]) => stepsOf(block).filter((s) => /github\.token/.test(s)).map((s) => `${name}: ${(/name: (.*)/.exec(s) || [])[1] || (/id: (.*)/.exec(s) || [])[1]}`));
  assert.deepEqual(holders, [
    "gate: Releases run from master, by hand",
    "gate: Every required CI check is green on this commit",
    "sign: Download the unsigned release of this run",
    "sign: Publish (draft, read back, then public)",
  ]);
  for (const block of Object.values(JOBS)) {
    const head = block.split(/^ {4}steps:/m)[0];
    assert.doesNotMatch(head, /GH_TOKEN|github\.token/, "no job-level token");
  }
});

test("the release jobs are not named like a required check, so they can neither satisfy nor break the gate", () => {
  const ciNames = [...CI.matchAll(/^ {4}name: (\S+)$/gm)].map((m) => m[1]);
  assert.ok(REQUIRED.length >= 4);
  for (const name of ["release-gate", "release-build", "release-sign"]) {
    assert.match(RELEASE, new RegExp(`^ {4}name: ${name}$`, "m"));
    assert.ok(!ciNames.includes(name) && !REQUIRED.includes(name), `${name} is not a CI check name`);
  }
  for (const required of REQUIRED) assert.ok(ciNames.includes(required), `${required} is a job of ci.yml`);
});

test("K-55(b): a push to master has its own CI concurrency group, a pull request keeps its number", () => {
  assert.match(CI, /^concurrency:\n(?: {2}#.*\n)* {2}group: ci-\$\{\{ github\.event\.pull_request\.number \|\| format\('\{0\}-\{1\}', github\.event_name, github\.sha\) \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/m);
});
