// Tests of the handoff CLI (scripts/handoff/index.js) against a throwaway git repository (CI_REPO_ROOT).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");

const CLI = path.join(__dirname, "index.js");

const DECISIONS = `# Decisions

## Owner decisions

| ID | Question | Default (recommended, applied until answered) | Asked at | Status |
|---|---|---|---|---|
| D1 | Q one | Def one | 3d-5 | pending |

## Design decisions (2026-12-18)

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | Design one | why | cons |

## Planner decisions

| ID | Date | Decision | Why | Consequences |
|---|---|---|---|---|
| P-1 | 2026-12-18 | First | Because | Then |
| P-2 | 2026-12-19 (3a-2b.1) | Second \\| pipe | Because | Then |
`;

const ISSUES = `# Issues

## Issues

| ID | Issue | Where | Handled by | Status |
|---|---|---|---|---|
| K-1 | First issue. | \`a.js\` | 3a-3 | open |
| K-2 | Second issue. | \`b.js\` | 3d-5 | open |

## Design trap list (binding; each has an owner)

| Trap | Handled by |
|---|---|
| A trap | 3a-2 |
`;

function git(dir, ...args) {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], {
    cwd: dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function write(dir, file, text) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

function commit(dir, message, files) {
  git(dir, "add", "--", ...files);
  git(dir, "commit", "-q", "-m", message);
}

// A repository on master with the legacy tables, a status file, and a branch `base` at that commit.
function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-cli-"));
  git(dir, "init", "-q");
  git(dir, "symbolic-ref", "HEAD", "refs/heads/master");
  write(dir, "docs/handoff/DECISIONS.md", DECISIONS);
  write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES);
  write(dir, "docs/handoff/PHASE3-STATUS.md", "# Status\n\nNEXT: do task x\n");
  // --check needs at least one task status file, with what the generated table prints around it
  write(dir, "docs/handoff/status/README.md", "<!-- generated-header -->\nHeader.\n<!-- /generated-header -->\n");
  write(dir, "docs/handoff/status/x.md", "---\ntask: x\ntitle: t\nstage: 3a\norder: 10\ndepends: []\nstate: todo\n---\n");
  write(dir, "docs/handoff/OWNER-SUMMARY.md", "## Owner decisions\n\n| ID | Default | Asked at | State |\n|---|---|---|---|\n");
  write(dir, ".gitignore", "docs/handoff/generated/\n");
  commit(dir, "initial", ["docs", ".gitignore"]);
  git(dir, "branch", "base");
  return dir;
}

function run(dir, ...args) {
  return runEnv(dir, {}, ...args);
}

function runEnv(dir, env, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env: { ...process.env, GITHUB_STEP_SUMMARY: "", ...env, CI_REPO_ROOT: dir }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stderr: r.stderr };
}

const planner = (id, task, extra = "") =>
  `---\nid: ${id}\nkind: planner\ntitle: T\ndate: 2026-12-20\ntask: ${task}\nstatus: decided\n${extra}---\n## Decision\nWe decide.\n## Why\nBecause.\n## Consequences\nThen.\n`;

function withRepo(fn) {
  const dir = makeRepo();
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("--out writes both tables and leaves the legacy files alone", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/decisions/P-t1-1.md", planner("P-t1-1", "t1"));
    const r = run(dir, "--out", "docs/handoff/generated");
    assert.equal(r.code, 0, r.out);
    assert.match(r.stdout, /^handoff index: 1 decisions, 0 issues -> docs\/handoff\/generated$/m);
    const gen = fs.readFileSync(path.join(dir, "docs/handoff/generated/DECISIONS.md"), "utf8");
    assert.equal(gen.split("\n").filter((l) => /^\| P-/.test(l)).length, 3);
    assert.equal(fs.readFileSync(path.join(dir, "docs/handoff/DECISIONS.md"), "utf8"), DECISIONS);
    assert.equal(fs.readFileSync(path.join(dir, "docs/handoff/generated/KNOWN-ISSUES.md"), "utf8"), ISSUES);
    assert.equal(git(dir, "status", "--porcelain").includes("generated"), false, "the generated folder is ignored");
  });
});

test("--out with no entries reproduces the legacy files byte for byte", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "--out", "out").code, 0);
    assert.equal(fs.readFileSync(path.join(dir, "out/DECISIONS.md"), "utf8"), DECISIONS);
    assert.equal(fs.readFileSync(path.join(dir, "out/KNOWN-ISSUES.md"), "utf8"), ISSUES);
  });
});

test("--out writes no table when an entry is invalid", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/decisions/P-x-1.md", planner("P-x-2", "x"));
    const r = run(dir, "--out", "out");
    assert.equal(r.code, 1);
    assert.match(r.out, /P-x-1\.md/);
    assert.equal(fs.existsSync(path.join(dir, "out/DECISIONS.md")), false);
    assert.equal(fs.existsSync(path.join(dir, "out/INVALID.txt")), true);
  });
});

test("--check passes on valid entries and fails with the finding on an invalid one", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/decisions/P-t1-1.md", planner("P-t1-1", "t1"));
    const ok = run(dir, "--check");
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.stdout, /^handoff check: OK$/m);
    write(dir, "docs/handoff/issues/K-400.md", "---\nid: K-400\noverlay: true\ndate: 2026-12-20\ntask: x\nstatus: open\n---\n");
    const bad = run(dir, "--check");
    assert.equal(bad.code, 1);
    assert.match(bad.out, /K-400.*not in KNOWN-ISSUES\.md/);
    assert.match(bad.stdout, /^handoff check: FAIL \(1\)$/m);
  });
});

test("--check writes its result to the job summary", () => {
  withRepo((dir) => {
    const summary = path.join(dir, "summary.md");
    assert.equal(runEnv(dir, { GITHUB_STEP_SUMMARY: summary }, "--check").code, 0);
    assert.match(fs.readFileSync(summary, "utf8"), /handoff check: OK/);
    write(dir, "docs/handoff/issues/K-400.md", "---\nid: K-400\noverlay: true\ndate: 2026-12-20\ntask: x\nstatus: open\n---\n");
    assert.equal(runEnv(dir, { GITHUB_STEP_SUMMARY: summary }, "--check").code, 1);
    assert.match(fs.readFileSync(summary, "utf8"), /K-400.*not in KNOWN-ISSUES\.md/);
  });
});

test("editing a frozen table without the trailer fails", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-3 | 2026-12-20 | New | Why | Then |\n`);
    commit(dir, "docs: add a row", ["docs/handoff/DECISIONS.md"]);
    const r = run(dir, "--check", "--against", "base");
    assert.equal(r.code, 1);
    assert.match(r.out, /DECISIONS\.md is frozen/);
    assert.match(r.out, /npm run handoff:new/);
    assert.match(r.out, /npm run handoff:convert -- --ref/);
    const k = (() => {
      write(dir, "docs/handoff/KNOWN-ISSUES.md", `${ISSUES}\nmore\n`);
      commit(dir, "docs: edit issues", ["docs/handoff/KNOWN-ISSUES.md"]);
      return run(dir, "--check", "--against", "base");
    })();
    assert.match(k.out, /KNOWN-ISSUES\.md is frozen/);
  });
});

test("the Handoff-legacy-edit trailer allows it; a blank one does not", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nPointer line.\n`);
    git(dir, "add", "docs/handoff/DECISIONS.md");
    git(dir, "commit", "-q", "-m", "docs: pointer\n\nHandoff-legacy-edit:   ");
    assert.equal(run(dir, "--check", "--against", "base").code, 1);
    write(dir, "docs/handoff/decisions/P-t1-1.md", planner("P-t1-1", "t1"));
    git(dir, "add", "docs/handoff/decisions/P-t1-1.md");
    git(dir, "commit", "-q", "-m", "docs: entry\n\nHandoff-legacy-edit: header pointer");
    const r = run(dir, "--check", "--against", "base");
    assert.equal(r.code, 0, r.out);
  });
});

test("a trailer on a commit that is already in the base does not count", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "master");
    write(dir, "docs/handoff/KNOWN-ISSUES.md", `${ISSUES}\nold edit\n`);
    git(dir, "add", "docs/handoff/KNOWN-ISSUES.md");
    git(dir, "commit", "-q", "-m", "docs: old\n\nHandoff-legacy-edit: earlier PR");
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nsneaky\n`);
    commit(dir, "docs: sneaky", ["docs/handoff/DECISIONS.md"]);
    const r = run(dir, "--check", "--against", "master");
    assert.equal(r.code, 1);
    assert.match(r.out, /DECISIONS\.md is frozen/);
  });
});

test("deleting or renaming a frozen table is a change too", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    git(dir, "mv", "docs/handoff/DECISIONS.md", "docs/handoff/DECISIONS-old.md");
    git(dir, "commit", "-q", "-m", "docs: rename");
    const r = run(dir, "--check", "--against", "base");
    assert.equal(r.code, 1);
    assert.match(r.out, /DECISIONS\.md is frozen/);
  });
});

test("--check --against an unreadable ref fails closed", () => {
  withRepo((dir) => {
    const r = run(dir, "--check", "--against", "no-such-ref");
    assert.equal(r.code, 1);
    assert.match(r.out, /no-such-ref/);
  });
});

test("--check without --against does not look at the freeze", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nlocal edit\n`);
    commit(dir, "docs: edit", ["docs/handoff/DECISIONS.md"]);
    assert.equal(run(dir, "--check").code, 0);
  });
});

test("tracked generated files fail", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "--out", "docs/handoff/generated").code, 0);
    git(dir, "add", "-f", "docs/handoff/generated/DECISIONS.md");
    const r = run(dir, "--check");
    assert.equal(r.code, 1);
    assert.match(r.out, /docs\/handoff\/generated\/DECISIONS\.md is tracked/);
  });
});

test("new picks the next number of the task and never overwrites", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/decisions/P-t1-1.md", planner("P-t1-1", "t1"));
    const a = run(dir, "new", "decision", "--task", "t1");
    assert.equal(a.code, 0, a.out);
    assert.equal(a.stdout.trim(), "docs/handoff/decisions/P-t1-2.md");
    const b = run(dir, "new", "decision", "--task", "t1");
    assert.equal(b.stdout.trim(), "docs/handoff/decisions/P-t1-3.md");
    const other = run(dir, "new", "decision", "--task", "t2");
    assert.equal(other.stdout.trim(), "docs/handoff/decisions/P-t2-1.md");
    const text = fs.readFileSync(path.join(dir, "docs/handoff/decisions/P-t1-2.md"), "utf8");
    assert.match(text, /^id: P-t1-2$/m);
    assert.match(text, /^task: t1$/m);
    assert.match(text, /^date: \d{4}-\d{2}-\d{2}$/m);
    // a file that does not parse still takes its number, and is never overwritten
    fs.writeFileSync(path.join(dir, "docs/handoff/decisions/P-t1-4.md"), "mine\n");
    const c = run(dir, "new", "decision", "--task", "t1");
    assert.equal(c.stdout.trim(), "docs/handoff/decisions/P-t1-5.md");
    assert.equal(fs.readFileSync(path.join(dir, "docs/handoff/decisions/P-t1-4.md"), "utf8"), "mine\n");
  });
});

test("new makes each kind in its own folder, and the unfinished template fails the check", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "new", "owner", "--task", "t1").stdout.trim(), "docs/handoff/decisions/D-t1-1.md");
    assert.equal(run(dir, "new", "design", "--task", "t1").stdout.trim(), "docs/handoff/decisions/P-t1-1.md");
    assert.equal(run(dir, "new", "issue", "--task", "t1").stdout.trim(), "docs/handoff/issues/K-t1-1.md");
    assert.equal(run(dir, "new", "overlay", "--task", "t1", "--id", "K-2").stdout.trim(), "docs/handoff/issues/K-2.md");
    assert.equal(run(dir, "new", "overlay", "--task", "t1", "--id", "D1").stdout.trim(), "docs/handoff/decisions/D1.md");
    assert.equal(run(dir, "new", "overlay", "--task", "t1", "--id", "P-2").stdout.trim(), "docs/handoff/decisions/P-2.md");
    const r = run(dir, "--check");
    assert.equal(r.code, 1);
    assert.match(r.out, /unfinished template/);
  });
});

test("new refuses a bad task, an unknown legacy id, an unknown kind and a missing task", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "new", "decision", "--task", "Bad Task").code, 2);
    assert.equal(run(dir, "new", "decision").code, 2);
    assert.equal(run(dir, "new", "wish", "--task", "t1").code, 2);
    const o = run(dir, "new", "overlay", "--task", "t1", "--id", "K-400");
    assert.equal(o.code, 1);
    assert.match(o.out, /K-400.*not in KNOWN-ISSUES\.md/);
    assert.equal(run(dir, "new", "overlay", "--task", "t1").code, 2);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/issues")), false);
  });
});

test("an overlay renders into the generated table and changes nothing else", () => {
  withRepo((dir) => {
    write(dir, "docs/handoff/issues/K-2.md", "---\nid: K-2\noverlay: true\ndate: 2026-12-20\ntask: t1\nstatus: resolved in t1 (#9)\n---\n");
    assert.equal(run(dir, "--out", "out").code, 0);
    const a = ISSUES.split("\n");
    const b = fs.readFileSync(path.join(dir, "out/KNOWN-ISSUES.md"), "utf8").split("\n");
    assert.equal(a.length, b.length);
    assert.deepEqual(b.filter((l, i) => l !== a[i]), ["| K-2 | Second issue. | `b.js` | 3d-5 | resolved in t1 (#9) |"]);
  });
});

test("convert moves a branch's new and changed rows into files", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "branch");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-150 | 2026-12-20 (t9) | Branch decision \\| piped | Because | Then |\n`);
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-2 | Second issue. | `b.js` | 3d-5 | open |", "| K-2 | Second issue. | `b.js` | 3d-5 | resolved in t9 (#7) |\n| K-149 | Brand new. | `c.js` | 3d-6 | open |"));
    commit(dir, "docs: rows on the branch", ["docs/handoff"]);
    const branchD = fs.readFileSync(path.join(dir, "docs/handoff/DECISIONS.md"), "utf8");
    const branchK = fs.readFileSync(path.join(dir, "docs/handoff/KNOWN-ISSUES.md"), "utf8");
    git(dir, "checkout", "-q", "base");
    const r = run(dir, "convert", "--ref", "branch", "--task", "t9", "--date", "2026-12-21");
    assert.equal(r.code, 0, r.out);
    assert.match(r.stdout, /docs\/handoff\/decisions\/P-150\.md/);
    assert.match(r.stdout, /docs\/handoff\/issues\/K-2\.md/);
    assert.match(r.stdout, /docs\/handoff\/issues\/K-149\.md/);
    const k2 = fs.readFileSync(path.join(dir, "docs/handoff/issues/K-2.md"), "utf8");
    assert.match(k2, /^overlay: true$/m);
    assert.match(k2, /^status: resolved in t9 \(#7\)$/m);
    assert.equal(fs.readFileSync(path.join(dir, "docs/handoff/DECISIONS.md"), "utf8"), DECISIONS, "the frozen tables are not touched");
    const check = run(dir, "--check");
    assert.equal(check.code, 0, check.out);
    assert.equal(run(dir, "--out", "out").code, 0);
    const genD = fs.readFileSync(path.join(dir, "out/DECISIONS.md"), "utf8");
    const genK = fs.readFileSync(path.join(dir, "out/KNOWN-ISSUES.md"), "utf8");
    assert.equal(genD, branchD);
    assert.equal(genK.split("\n").filter((l) => /^\| K-/.test(l)).sort().join("\n"), branchK.split("\n").filter((l) => /^\| K-/.test(l)).sort().join("\n"));
    // a second run neither overwrites nor duplicates
    const again = run(dir, "convert", "--ref", "branch", "--task", "t9", "--date", "2026-12-21");
    assert.equal(again.code, 1);
    assert.match(again.out, /already exists/);
  });
});

test("convert does not turn master's newer rows into overlays", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "branch");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-150 | 2026-12-20 (t9) | Branch | Because | Then |\n`);
    commit(dir, "docs: branch row", ["docs/handoff/DECISIONS.md"]);
    git(dir, "checkout", "-q", "master");
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-1 | First issue. | `a.js` | 3a-3 | open |", "| K-1 | First issue. | `a.js` | 3a-3 | resolved in x (#1) |"));
    commit(dir, "docs: master resolves K-1", ["docs/handoff/KNOWN-ISSUES.md"]);
    const r = run(dir, "convert", "--ref", "branch", "--task", "t9");
    assert.equal(r.code, 0, r.out);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/issues/K-1.md")), false);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/decisions/P-150.md")), true);
  });
});

test("convert refuses a row id that master already has with other content, and an id above the ceiling", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "branch");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-3 | 2026-12-20 (t9) | Branch three | Because | Then |\n| P-250 | 2026-12-20 (t9) | Too high | Because | Then |\n`);
    commit(dir, "docs: rows", ["docs/handoff/DECISIONS.md"]);
    git(dir, "checkout", "-q", "master");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-3 | 2026-12-20 (t8) | Master three | Because | Then |\n`);
    commit(dir, "docs: master P-3", ["docs/handoff/DECISIONS.md"]);
    const r = run(dir, "convert", "--ref", "branch", "--task", "t9");
    assert.equal(r.code, 1);
    assert.match(r.out, /P-3 already exists/);
    assert.match(r.out, /P-250.*ceiling/);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/decisions/P-3.md")), false);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/decisions/P-250.md")), false);
  });
});

test("convert needs a task when the row does not name one", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "branch");
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-2 |", "| K-149 | New. | `c.js` | 3d-6 | open |\n| K-2 |"));
    commit(dir, "docs: row", ["docs/handoff/KNOWN-ISSUES.md"]);
    git(dir, "checkout", "-q", "base");
    const r = run(dir, "convert", "--ref", "branch");
    assert.equal(r.code, 1);
    assert.match(r.out, /--task/);
  });
});

test("a blank Handoff-legacy-edit line kept verbatim is no reason", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nPointer line.\n`);
    git(dir, "add", "docs/handoff/DECISIONS.md");
    git(dir, "commit", "-q", "--cleanup=verbatim", "-m", "docs: pointer\n\nHandoff-legacy-edit:   \n\nCo-Authored-By: t <t@example.invalid>");
    assert.match(git(dir, "log", "-1", "--format=%B"), /Handoff-legacy-edit: {3}/);
    const r = run(dir, "--check", "--against", "base");
    assert.equal(r.code, 1);
    assert.match(r.out, /DECISIONS\.md is frozen/);
  });
});

test("the freeze looks at what the branch changed, not at what master changed since", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/decisions/P-t1-1.md", planner("P-t1-1", "t1"));
    commit(dir, "docs: entry", ["docs/handoff/decisions"]);
    git(dir, "checkout", "-q", "master");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nmaster edit\n`);
    git(dir, "add", "docs/handoff/DECISIONS.md");
    git(dir, "commit", "-q", "-m", "docs: master edit\n\nHandoff-legacy-edit: master");
    git(dir, "checkout", "-q", "work");
    const r = run(dir, "--check", "--against", "master");
    assert.equal(r.code, 0, r.out);
  });
});

test("--check fails closed when git cannot list the tracked files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-nogit-"));
  try {
    write(dir, "docs/handoff/DECISIONS.md", DECISIONS);
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES);
    const r = run(dir, "--check");
    assert.equal(r.code, 1);
    assert.match(r.out, /cannot list the tracked files/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("new overlay refuses to overwrite an overlay that exists", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "new", "overlay", "--task", "t1", "--id", "K-2").code, 0);
    fs.appendFileSync(path.join(dir, "docs/handoff/issues/K-2.md"), "edited\n");
    const again = run(dir, "new", "overlay", "--task", "t1", "--id", "K-2");
    assert.equal(again.code, 1);
    assert.match(again.out, /already exists/);
    assert.match(fs.readFileSync(path.join(dir, "docs/handoff/issues/K-2.md"), "utf8"), /edited/);
  });
});

test("convert leaves a cell alone that master changed too", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "branch");
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-2 | Second issue. | `b.js` | 3d-5 | open |", "| K-2 | Second issue. | `b.js` | 3d-5 | pinned |"));
    commit(dir, "docs: branch pins K-2", ["docs/handoff/KNOWN-ISSUES.md"]);
    git(dir, "checkout", "-q", "master");
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-2 | Second issue. | `b.js` | 3d-5 | open |", "| K-2 | Second issue. | `b.js` | 3d-5 | resolved in x (#1) |"));
    commit(dir, "docs: master resolves K-2", ["docs/handoff/KNOWN-ISSUES.md"]);
    const r = run(dir, "convert", "--ref", "branch", "--task", "t9");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /WARN K-2 status: changed here and on the branch/);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/issues/K-2.md")), false);
  });
});

test("convert refuses a ref that is already in HEAD (merge master, take its tables, convert)", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "old");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-150 | 2026-12-20 (t9) | Old branch | Because | Then |\n`);
    write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES.replace("| K-2 | Second issue. | `b.js` | 3d-5 | open |", "| K-2 | Second issue. | `b.js` | 3d-5 | pinned |"));
    commit(dir, "docs: rows on the old branch", ["docs/handoff"]);
    const tip = git(dir, "rev-parse", "HEAD").trim();
    git(dir, "checkout", "-q", "master");
    write(dir, "README.md", "master moved\n");
    commit(dir, "docs: master moves", ["README.md"]);
    git(dir, "checkout", "-q", "old");
    git(dir, "merge", "-q", "--no-edit", "master");
    git(dir, "checkout", "master", "--", "docs/handoff/DECISIONS.md", "docs/handoff/KNOWN-ISSUES.md");
    const r = run(dir, "convert", "--ref", tip, "--task", "t9");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /already in HEAD/);
    assert.match(r.out, /new branch cut from origin\/master/);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/decisions/P-150.md")), false);
    assert.equal(run(dir, "convert", "--ref", "HEAD", "--task", "t9").code, 1);
  });
});

test("convert from a new branch cut from master moves the old branch's rows", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "old");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}| P-150 | 2026-12-20 (t9) | Old branch | Because | Then |\n`);
    commit(dir, "docs: row on the old branch", ["docs/handoff/DECISIONS.md"]);
    git(dir, "checkout", "-q", "master");
    write(dir, "README.md", "master moved\n");
    commit(dir, "docs: master moves", ["README.md"]);
    git(dir, "switch", "-q", "-c", "fresh");
    const r = run(dir, "convert", "--ref", "old", "--task", "t9");
    assert.equal(r.code, 0, r.out);
    assert.equal(fs.existsSync(path.join(dir, "docs/handoff/decisions/P-150.md")), true);
  });
});

test("--out removes the old tables and says why when the entries are invalid", () => {
  withRepo((dir) => {
    assert.equal(run(dir, "--out", "gen").code, 0);
    assert.equal(fs.existsSync(path.join(dir, "gen/DECISIONS.md")), true);
    write(dir, "docs/handoff/decisions/P-x-1.md", planner("P-x-2", "x"));
    const r = run(dir, "--out", "gen");
    assert.equal(r.code, 1);
    assert.equal(fs.existsSync(path.join(dir, "gen/DECISIONS.md")), false, "a stale table must not stay");
    assert.equal(fs.existsSync(path.join(dir, "gen/KNOWN-ISSUES.md")), false);
    assert.match(fs.readFileSync(path.join(dir, "gen/INVALID.txt"), "utf8"), /P-x-1\.md/);
    fs.rmSync(path.join(dir, "docs/handoff/decisions/P-x-1.md"));
    assert.equal(run(dir, "--out", "gen").code, 0);
    assert.equal(fs.existsSync(path.join(dir, "gen/INVALID.txt")), false);
    assert.equal(fs.existsSync(path.join(dir, "gen/DECISIONS.md")), true);
  });
});

test("a Handoff-legacy-edit reason needs 10 characters", () => {
  withRepo((dir) => {
    git(dir, "checkout", "-q", "-b", "work");
    write(dir, "docs/handoff/DECISIONS.md", `${DECISIONS}\nPointer line.\n`);
    git(dir, "add", "docs/handoff/DECISIONS.md");
    git(dir, "commit", "-q", "-m", "docs: pointer\n\nHandoff-legacy-edit: short");
    const r = run(dir, "--check", "--against", "base");
    assert.equal(r.code, 1);
    assert.match(r.out, /at least 10 characters/);
    git(dir, "commit", "-q", "--allow-empty", "-m", "docs: reason\n\nHandoff-legacy-edit: ten chars!");
    assert.equal(run(dir, "--check", "--against", "base").code, 0);
  });
});

test("--next no longer reads the NEXT: line of the old table", () => {
  withRepo((dir) => {
    fs.rmSync(path.join(dir, "docs/handoff/status/x.md"));
    const r = run(dir, "--next");
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, "");
  });
});

test("no arguments or an unknown one print the usage and exit 2", () => {
  withRepo((dir) => {
    assert.equal(run(dir).code, 2);
    assert.equal(run(dir, "--bogus").code, 2);
    assert.match(run(dir).out, /usage/i);
  });
});
