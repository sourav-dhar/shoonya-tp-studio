#!/usr/bin/env node
// Characterization check (P1): the Jest tests of the branch's `test(<id>): pin ...` commits must pass on the base's
// unchanged code. The pinned test files, their snapshots and the test helpers changed on the branch are copied into a
// temporary worktree of the base commit and run there.
//   node scripts/ci/check-characterization.js --base <ref>
// Exit 0 pass, 1 a violation or a failing pin, 2 usage error or unreadable input.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const lib = require("./lib");
const { pinPlan, pinnedRunOk, rewrittenPins, judgeRewrites, PIN_SUBJECT, JEST_TEST } = require("./characterization");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] !== "--base") throw new Error(`unknown argument ${argv[i]}`);
    if (i + 1 >= argv.length) throw new Error("--base needs a value");
    out.base = argv[(i += 1)];
  }
  return out;
}

function branchCommits(base) {
  const out = lib.git(["log", "--no-merges", "--reverse", "--format=%H%x09%s", `${base}..HEAD`]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      const sha = line.slice(0, tab);
      const subject = line.slice(tab + 1);
      const files = lib
        .git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--no-renames", sha])
        .split("\n")
        .filter(Boolean);
      return { sha, subject, files };
    });
}

function showFile(sha, file) {
  try {
    return lib.git(["show", `${sha}:${file}`]);
  } catch (_) {
    return null; // absent at that commit (deleted or never there)
  }
}

function summaryTable(commits) {
  const rows = commits
    .filter((c) => PIN_SUBJECT.test(c.subject))
    .map((c) => {
      const jest = c.files.filter((f) => JEST_TEST.test(f));
      const other = c.files.filter((f) => !JEST_TEST.test(f));
      return `| ${c.sha.slice(0, 7)} ${c.subject} | ${jest.join(", ") || "-"} | ${other.join(", ") || "-"} |`;
    });
  return ["### Characterization", "", "| Pin commit | Jest files | Other allowed files |", "|---|---|---|", ...rows].join("\n");
}

function runPinned(baseSha, plan) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "characterization-"));
  const wt = path.join(dir, "wt");
  let added = false;
  try {
    lib.git(["worktree", "add", "--detach", wt, baseSha]);
    added = true;
    for (const { path: file, sha } of plan.copy) {
      const content = showFile(sha, file);
      if (content === null) continue;
      fs.mkdirSync(path.dirname(path.join(wt, file)), { recursive: true });
      fs.writeFileSync(path.join(wt, file), content);
    }
    fs.symlinkSync(path.join(lib.ROOT, "node_modules"), path.join(wt, "node_modules"));
    const outFile = path.join(dir, "jest.json");
    const r = spawnSync(
      "npx",
      ["react-scripts", "test", "--watchAll=false", "--ci", "--runTestsByPath", ...plan.jest, "--json", `--outputFile=${outFile}`],
      { cwd: wt, env: { ...process.env, CI: "true" }, stdio: "inherit" },
    );
    if (r.status !== 0) return false;
    if (!fs.existsSync(outFile)) return false;
    const report = JSON.parse(fs.readFileSync(outFile, "utf8"));
    const verdict = pinnedRunOk(report, plan.jest.length);
    if (!verdict.ok) console.log(`characterization: ${verdict.reason}`);
    return verdict.ok;
  } finally {
    if (added) {
      try {
        lib.git(["worktree", "remove", "--force", wt]);
      } catch (_) {
        /* pruned below */
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
    try {
      lib.git(["worktree", "prune"]);
    } catch (_) {
      /* nothing to prune */
    }
  }
}

function main() {
  const { base } = parseArgs(process.argv.slice(2));
  if (!base) {
    console.error("usage: check-characterization.js --base <ref>");
    return 2;
  }
  let baseSha;
  try {
    baseSha = lib.git(["rev-parse", "--verify", `${base}^{commit}`]).trim();
  } catch (_) {
    console.error(`cannot read the base ref '${base}' (does it exist? CI needs fetch-depth: 0)`);
    return 2;
  }

  const commits = branchCommits(base);
  const plan = pinPlan(commits, lib.changedFiles(base));
  if (!plan.pins) {
    console.log("characterization: no pin commits");
    return 0;
  }
  lib.appendSummary(summaryTable(commits));
  if (plan.violations.length) {
    for (const v of plan.violations) console.log(v);
    console.log(`characterization: FAIL (${plan.violations.length} pin commits change other files)`);
    return 1;
  }
  if (!plan.jest.length) {
    console.log("characterization: OK (pin commits hold no Jest test; e2e pins are checked by the reviewer)");
    return 0;
  }
  const rewrites = judgeRewrites(
    rewrittenPins(plan.copy, showFile),
    lib.trailerValues(lib.commitBodies(base), "Characterization-change"),
  );
  for (const w of rewrites.warnings) console.log(`::warning::${w}`);
  if (rewrites.failures.length) {
    for (const f of rewrites.failures) console.log(f);
    console.log("(a pinned test changed by a later commit needs a Characterization-change: <reason> trailer in a commit of this branch)");
    console.log(`characterization: FAIL (${rewrites.failures.length} pinned files changed after their pin commit)`);
    return 1;
  }
  if (!fs.existsSync(path.join(lib.ROOT, "node_modules"))) {
    console.error("node_modules is missing: run npm ci --legacy-peer-deps first");
    return 2;
  }
  const short = baseSha.slice(0, 7);
  if (!runPinned(baseSha, plan)) {
    console.log(`characterization: FAIL (pinned tests fail on ${short}: they must pass on the unchanged code)`);
    return 1;
  }
  console.log(`characterization: OK (${plan.jest.length} pinned test files pass on ${short})`);
  return 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
