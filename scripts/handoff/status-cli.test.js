// Tests of the handoff CLI's status commands against a throwaway git repository (CI_REPO_ROOT): the one-time
// conversion, the generated table, the computed NEXT: line, the freeze of the stub, and `convert --ref` for a branch
// that still edits the old table.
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
| D2 | Q two | Def two | 3a-3 | pending |

## Design decisions (2026-12-18)

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | Design one | why | cons |

## Planner decisions

| ID | Date | Decision | Why | Consequences |
|---|---|---|---|---|
| P-1 | 2026-12-18 | First | Because | Then |
`;

const ISSUES = `# Issues

## Issues

| ID | Issue | Where | Handled by | Status |
|---|---|---|---|---|
| K-1 | First issue. | \`a.js\` | 3a-3 | open |
`;

const TABLE = `# Phase 3 status

NEXT: do task x

Updated long ago. One row per task.

## Planning

| Task | Title | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|
| plan | The plan | merged | \`docs-plan\` | #5 | \`04cc5e08\` | | n |

## Stage 3.0: pipeline (\`stage-3.0-pipeline.md\`)

| Task | Title | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |
|---|---|---|---|---|---|---|---|---|
| 3.0-4b1 | Record | plan (#5) | in-review | \`phase3/3.0-4b1-record\` | #42 | | | |
| 3.0-4b2 | Role mocks | 3.0-4b1 | todo | \`phase3/3.0-4b2-role-mocks\` | | | | plan: \`tasks/3.0-4b.md\` |
| 3.0-5b | Real e2e | 3.0-4b2 | todo | \`phase3/3.0-5b-e2e-real\` | | | | |

## Owner decisions (D1 pending)

Intro.

| ID | Default | Asked at | State |
|---|---|---|---|
| D2 | Short two | 3a-3 | pending |
| D1 | Short one | 3d-5 | pending |
`;

const STUB = "# Phase 3 status\n\nGenerated: npm run handoff:index.\n";
const README = "# Status files\n\n<!-- generated-header -->\nUpdated long ago. One row per task.\n<!-- /generated-header -->\n";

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
const read = (dir, file) => fs.readFileSync(path.join(dir, file), "utf8");
const has = (dir, file) => fs.existsSync(path.join(dir, file));

function commit(dir, message) {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", message);
}

function run(dir, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env: { ...process.env, GITHUB_STEP_SUMMARY: "", CI_REPO_ROOT: dir }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stderr: r.stderr };
}

// The table of a repository (the plan row's sha is a commit of that repository).
const oldTable = (dir) => git(dir, "show", "before:docs/handoff/PHASE3-STATUS.md");

// master holds the legacy tables, the old status table and status/README.md; branch `before` marks that commit.
function legacyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-status-"));
  git(dir, "init", "-q");
  git(dir, "symbolic-ref", "HEAD", "refs/heads/master");
  git(dir, "commit", "-q", "--allow-empty", "-m", "seed");
  const seed = git(dir, "rev-parse", "HEAD").trim().slice(0, 8);
  write(dir, "docs/handoff/DECISIONS.md", DECISIONS);
  write(dir, "docs/handoff/KNOWN-ISSUES.md", ISSUES);
  write(dir, "docs/handoff/PHASE3-STATUS.md", TABLE.replace("04cc5e08", seed));
  write(dir, "docs/handoff/status/README.md", README);
  write(dir, ".gitignore", "docs/handoff/generated/\nout/\n");
  commit(dir, "initial");
  git(dir, "branch", "before");
  return dir;
}

// ... and then the conversion: one file per task, the owner summary, the stub; branch `base` marks that commit.
function convertedRepo() {
  const dir = legacyRepo();
  const r = run(dir, "convert", "--status-from", "docs/handoff/PHASE3-STATUS.md");
  assert.equal(r.code, 0, r.out);
  write(dir, "docs/handoff/PHASE3-STATUS.md", STUB);
  commit(dir, "docs: convert\n\nHandoff-legacy-edit: status files");
  git(dir, "branch", "base");
  return dir;
}

function withRepo(make, fn) {
  const dir = make();
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// A merge of `branch` into the current branch, with GitHub's subject.
function mergePr(dir, number, branch, owner = "sourav-dhar") {
  const current = git(dir, "branch", "--show-current").trim();
  git(dir, "switch", "-q", "-c", `tmp-${number}-${owner}`);
  commit(dir, "work");
  git(dir, "switch", "-q", current);
  git(dir, "merge", "-q", "--no-ff", "-m", `Merge pull request #${number} from ${owner}/${branch}`, `tmp-${number}-${owner}`);
  return git(dir, "rev-parse", "HEAD").trim();
}

const tableRows = (text) => text.split("\n").filter((l) => /^\| (plan|3|D)/.test(l));

test("convert --status-from writes one file per row and the owner summary; the generated table is the old one", () => {
  withRepo(legacyRepo, (dir) => {
    const r = run(dir, "convert", "--status-from", "docs/handoff/PHASE3-STATUS.md");
    assert.equal(r.code, 0, r.out);
    for (const task of ["plan", "3.0-4b1", "3.0-4b2", "3.0-5b"]) assert.equal(has(dir, `docs/handoff/status/${task}.md`), true, task);
    const table = oldTable(dir);
    assert.equal(read(dir, "docs/handoff/OWNER-SUMMARY.md"), table.slice(table.indexOf("## Owner decisions")));
    assert.equal(run(dir, "--check").code, 0, run(dir, "--check").out);
    assert.equal(run(dir, "--out", "out").code, 0);
    const out = read(dir, "out/PHASE3-STATUS.md").split("\n");
    const old = table.split("\n");
    assert.equal(out.length, old.length);
    assert.deepEqual(out.filter((l, i) => l !== old[i]), ["NEXT: ready: - | in review: 3.0-4b1 (#42) | in progress: - | blocked: -"]);
  });
});

test("convert --status-from refuses to overwrite, and writes nothing from a table it cannot reproduce", () => {
  withRepo(legacyRepo, (dir) => {
    // a doubled space inside a cell's padding would be lost
    write(dir, "other.md", oldTable(dir).replace("| 3.0-5b | Real e2e |", "| 3.0-5b |  Real e2e |"));
    const r = run(dir, "convert", "--status-from", "other.md");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /round trip differs at line [0-9]+/);
    assert.equal(has(dir, "docs/handoff/status/plan.md"), false);
    assert.equal(has(dir, "docs/handoff/OWNER-SUMMARY.md"), false);
    write(dir, "docs/handoff/status/3.0-5b.md", "mine\n");
    const again = run(dir, "convert", "--status-from", "docs/handoff/PHASE3-STATUS.md");
    assert.equal(again.code, 1);
    assert.match(again.out, /3\.0-5b\.md already exists/);
    assert.equal(has(dir, "docs/handoff/status/plan.md"), false);
    assert.equal(read(dir, "docs/handoff/status/3.0-5b.md"), "mine\n");
  });
});

test("--next computes the line from the status files and the merge commits", () => {
  withRepo(convertedRepo, (dir) => {
    const before = run(dir, "--next");
    assert.equal(before.code, 0, before.out);
    assert.equal(before.stdout.trim(), "NEXT: ready: - | in review: 3.0-4b1 (#42) | in progress: - | blocked: -");
    // the upstream repository's pull request with the same number does not count
    mergePr(dir, 42, "feature-old", "upstream");
    assert.match(run(dir, "--next").stdout, /in review: 3\.0-4b1 \(#42\)/);
    const sha = mergePr(dir, 42, "phase3/3.0-4b1-record");
    assert.equal(run(dir, "--next").stdout.trim(), "NEXT: ready: 3.0-4b2 | in review: - | in progress: - | blocked: -");
    assert.equal(run(dir, "--out", "out").code, 0);
    assert.match(read(dir, "out/PHASE3-STATUS.md"), new RegExp(`\\| 3\\.0-4b1 \\|.*\\| merged \\|.*\\| #42 \\| \`${sha.slice(0, 8)}\` \\|`));
  });
});

test("merged pull requests are read from origin/master when there is one", () => {
  withRepo(convertedRepo, (dir) => {
    const remote = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-remote-"));
    try {
      git(remote, "init", "-q", "--bare");
      git(dir, "remote", "add", "origin", remote);
      git(dir, "switch", "-q", "-c", "work");
      git(dir, "switch", "-q", "master");
      mergePr(dir, 42, "phase3/3.0-4b1-record");
      git(dir, "push", "-q", "origin", "master");
      // the checkout itself does not contain the merge
      git(dir, "switch", "-q", "work");
      assert.match(run(dir, "--next").stdout, /ready: 3\.0-4b2 /);
    } finally {
      fs.rmSync(remote, { recursive: true, force: true });
    }
  });
});

test("--next fails without status files and with an invalid one", () => {
  withRepo(legacyRepo, (dir) => {
    const none = run(dir, "--next");
    assert.equal(none.code, 1, none.out);
    assert.match(none.out, /no status files/);
  });
  withRepo(convertedRepo, (dir) => {
    write(dir, "docs/handoff/status/3.0-5b.md", read(dir, "docs/handoff/status/3.0-5b.md").replace("[3.0-4b2]", "[3.0-99]"));
    const bad = run(dir, "--next");
    assert.equal(bad.code, 1);
    assert.equal(bad.stdout, "");
    assert.match(bad.stderr, /status\/3\.0-5b\.md: depends on 3\.0-99/);
  });
});

const setStatus = (dir, task, from, to) => {
  const file = `docs/handoff/status/${task}.md`;
  const text = read(dir, file);
  assert.ok(text.includes(from), `${file} has no ${from}`);
  write(dir, file, text.replace(from, to));
};

test("a merged claim of an open pull request or of a sha that is not on master fails --check, --out and --next", () => {
  withRepo(convertedRepo, (dir) => {
    setStatus(dir, "3.0-4b2", "state: todo", "state: merged");
    setStatus(dir, "3.0-4b2", "pr:", "pr: 46");
    const open = run(dir, "--check");
    assert.equal(open.code, 1, open.out);
    assert.match(open.out, /3\.0-4b2\.md: state merged is not proven/);
    assert.equal(run(dir, "--next").code, 1);
    assert.equal(run(dir, "--out", "out").code, 1);
    setStatus(dir, "3.0-4b2", "merged:", "merged: deadbeef");
    assert.match(run(dir, "--check").out, /merged deadbeef is not a commit of master/);
    // a commit that exists but is not on master does not count either
    git(dir, "switch", "-q", "-c", "side");
    commit(dir, "side work");
    const side = git(dir, "rev-parse", "HEAD").trim().slice(0, 8);
    git(dir, "switch", "-q", "master");
    write(dir, "docs/handoff/status/3.0-4b2.md", "---\ntask: 3.0-4b2\ntitle: t\nstage: 3.0\norder: 20\ndepends: []\nstate: merged\nmerged: " + side + "\n---\n");
    assert.match(run(dir, "--check").out, /is not a commit of master/);
    const head = git(dir, "rev-parse", "master").trim().slice(0, 8);
    setStatus(dir, "3.0-4b2", side, head);
    assert.equal(run(dir, "--check").code, 0, run(dir, "--check").out);
  });
});

test("only a merge on master's first parent line counts", () => {
  withRepo(convertedRepo, (dir) => {
    git(dir, "switch", "-q", "-c", "side");
    mergePr(dir, 42, "phase3/3.0-4b1-record");
    git(dir, "switch", "-q", "master");
    commit(dir, "master moves");
    git(dir, "merge", "-q", "--no-ff", "-m", "Merge branch side", "side");
    assert.match(run(dir, "--next").stdout, /in review: 3\.0-4b1 \(#42\)/);
  });
});

test("--check fails without any status file", () => {
  withRepo(convertedRepo, (dir) => {
    fs.rmSync(path.join(dir, "docs/handoff/status"), { recursive: true });
    write(dir, "docs/handoff/status/README.md", README);
    const r = run(dir, "--check");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /no status files in docs\/handoff\/status\//);
  });
});

test("--check --against fails on a status file that was deleted or renamed, unless a commit says why", () => {
  for (const remove of [(dir) => fs.rmSync(path.join(dir, "docs/handoff/status/3.0-5b.md")), (dir) => git(dir, "mv", "docs/handoff/status/3.0-5b.md", "docs/handoff/status/.3.0-5b.md")]) {
    withRepo(convertedRepo, (dir) => {
      git(dir, "switch", "-q", "-c", "work");
      remove(dir);
      commit(dir, "docs: drop a task");
      const r = run(dir, "--check", "--against", "base");
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /docs\/handoff\/status\/3\.0-5b\.md was deleted/);
      assert.match(r.out, /Handoff-legacy-edit/);
      commit(dir, "docs: say why\n\nHandoff-legacy-edit: the card was dropped");
      assert.equal(run(dir, "--check", "--against", "base").code, 0, run(dir, "--check", "--against", "base").out);
    });
  }
});

test("a shallow clone is reported", () => {
  withRepo(convertedRepo, (dir) => {
    const shallow = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-shallow-"));
    try {
      git(shallow, "clone", "-q", "--depth", "1", `file://${dir}`, "c");
      const clone = path.join(shallow, "c");
      for (const args of [["--next"], ["--check"], ["--out", "out"]]) {
        assert.match(run(clone, ...args).stderr, /WARN shallow clone.*git fetch --unshallow/, args.join(" "));
      }
      assert.doesNotMatch(run(dir, "--next").stderr, /shallow/);
    } finally {
      fs.rmSync(shallow, { recursive: true, force: true });
    }
  });
});

test("--check validates the status files, the header block and the owner summary", () => {
  const fails = (break_, re) =>
    withRepo(convertedRepo, (dir) => {
      assert.equal(run(dir, "--check").code, 0);
      break_(dir);
      const r = run(dir, "--check");
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, re);
      // and no table is written from what is invalid
      write(dir, "out/PHASE3-STATUS.md", "stale\n");
      assert.equal(run(dir, "--out", "out").code, 1);
      assert.equal(has(dir, "out/PHASE3-STATUS.md"), false);
      assert.match(read(dir, "out/INVALID.txt"), re);
    });
  fails((d) => write(d, "docs/handoff/status/x.md", "---\ntask: x\ntitle: t\nstage: 3a\norder: 1\nstate: done\n---\n"), /status\/x\.md: state "done"/);
  fails((d) => write(d, "docs/handoff/status/README.md", "# no markers\n"), /status\/README\.md.*generated-header/);
  fails((d) => fs.rmSync(path.join(d, "docs/handoff/status/README.md")), /status\/README\.md.*generated-header/);
  fails((d) => fs.rmSync(path.join(d, "docs/handoff/OWNER-SUMMARY.md")), /OWNER-SUMMARY\.md is missing/);
});

test("the stub and the owner summary are frozen", () => {
  for (const [file, hint] of [
    ["docs/handoff/PHASE3-STATUS.md", /docs\/handoff\/status\/<task>\.md/],
    ["docs/handoff/OWNER-SUMMARY.md", /overlay/],
  ]) {
    withRepo(convertedRepo, (dir) => {
      git(dir, "switch", "-q", "-c", "work");
      write(dir, file, `${read(dir, file)}\nedited\n`);
      commit(dir, "docs: edit");
      const r = run(dir, "--check", "--against", "base");
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, new RegExp(`${file.replace(/[./]/g, "\\$&")} is frozen`));
      assert.match(r.out, hint);
      assert.match(r.out, /npm run handoff:convert -- --ref/);
      commit(dir, "docs: reason\n\nHandoff-legacy-edit: deliberate edit");
      assert.equal(run(dir, "--check", "--against", "base").code, 0);
    });
  }
});

test("an answered owner decision is one overlay file, and both generated tables show it", () => {
  withRepo(convertedRepo, (dir) => {
    write(dir, "docs/handoff/decisions/D1.md", "---\nid: D1\noverlay: true\ndate: 2026-12-22\ntask: x\nstatus: decided: yes\n---\n");
    assert.equal(run(dir, "--out", "out").code, 0);
    assert.match(read(dir, "out/PHASE3-STATUS.md"), /^\| D1 \| Short one \| 3d-5 \| decided: yes \|$/m);
    assert.match(read(dir, "out/DECISIONS.md"), /^\| D1 \| Q one \| Def one \| 3d-5 \| decided: yes \|$/m);
  });
});

// A branch cut before the conversion that records its task in the old table: state, PR and notes of its own row, a new
// row, the NEXT line and an owner answer in both tables.
function lateBranch(dir) {
  git(dir, "switch", "-q", "-c", "old", "before");
  const table = oldTable(dir)
    .replace("NEXT: do task x", "NEXT: 3.0-5b")
    .replace(
      "| 3.0-4b2 | Role mocks | 3.0-4b1 | todo | `phase3/3.0-4b2-role-mocks` | | | | plan: `tasks/3.0-4b.md` |",
      "| 3.0-4b2 | Role mocks | 3.0-4b1 | in-review | `phase3/3.0-4b2-role-mocks` | #46 | | | plan: `tasks/3.0-4b.md`; 9 \\| 9 pass |\n| 3.0-4c | Late card | 3.0-4b2 | todo | `phase3/3.0-4c-late` | | | | new |"
    )
    .replace("| D1 | Short one | 3d-5 | pending |", "| D1 | Short one | 3d-5 | decided: B |");
  write(dir, "docs/handoff/PHASE3-STATUS.md", table);
  write(dir, "docs/handoff/DECISIONS.md", DECISIONS.replace("| D1 | Q one | Def one | 3d-5 | pending |", "| D1 | Q one | Def one | 3d-5 | **decided 2026-12-22: B** |"));
  commit(dir, "docs: status on the old branch");
  return table;
}

test("convert --ref moves a late branch's status rows from a new branch cut from master", () => {
  withRepo(convertedRepo, (dir) => {
    const table = lateBranch(dir);
    git(dir, "switch", "-q", "-c", "fresh", "base");
    const r = run(dir, "convert", "--ref", "old", "--task", "3.0-4b2", "--date", "2026-12-22");
    assert.equal(r.code, 0, r.out);
    assert.match(r.stdout, /docs\/handoff\/status\/3\.0-4b2\.md \(updated\)/);
    assert.match(r.stdout, /docs\/handoff\/status\/3\.0-4c\.md \(new\)/);
    assert.match(r.stdout, /docs\/handoff\/decisions\/D1\.md/);
    assert.match(r.out, /WARN .*NEXT: line is computed/);
    assert.match(r.out, /WARN D1 .*status table/);
    assert.equal(run(dir, "--check").code, 0, run(dir, "--check").out);
    assert.equal(run(dir, "--out", "out").code, 0);
    const generated = read(dir, "out/PHASE3-STATUS.md");
    const rows = (text) => tableRows(text).filter((l) => !/^\| D/.test(l));
    assert.deepEqual(rows(generated), rows(table));
    // the full answer of DECISIONS.md is the one that is kept
    assert.match(generated, /^\| D1 \| Short one \| 3d-5 \| \*\*decided 2026-12-22: B\*\* \|$/m);
    assert.equal(read(dir, "docs/handoff/PHASE3-STATUS.md"), STUB);

    // and the documented merge: master's stub and tables win, then the branch is clean
    commit(dir, "docs: converted rows");
    assert.throws(() => git(dir, "merge", "-q", "--no-edit", "old"));
    git(dir, "checkout", "base", "--", "docs/handoff/PHASE3-STATUS.md", "docs/handoff/DECISIONS.md", "docs/handoff/KNOWN-ISSUES.md");
    commit(dir, "merge the old branch");
    const merged = run(dir, "--check", "--against", "base");
    assert.equal(merged.code, 0, merged.out);
  });
});

test("convert --ref takes an owner answer that is only in the status table", () => {
  withRepo(convertedRepo, (dir) => {
    git(dir, "switch", "-q", "-c", "old", "before");
    write(dir, "docs/handoff/PHASE3-STATUS.md", oldTable(dir).replace("| D2 | Short two | 3a-3 | pending |", "| D2 | Changed two | 3b-1 | decided: A |"));
    commit(dir, "docs: answer");
    git(dir, "switch", "-q", "-c", "fresh", "base");
    const r = run(dir, "convert", "--ref", "old", "--task", "3.0-4b2");
    assert.equal(r.code, 0, r.out);
    const overlay = read(dir, "docs/handoff/decisions/D2.md");
    assert.match(overlay, /^overlay: true$/m);
    assert.match(overlay, /^status: decided: A$/m);
    assert.match(overlay, /^asked_at: 3b-1$/m);
    assert.match(overlay, /Changed two/);
    assert.equal(run(dir, "--check").code, 0, run(dir, "--check").out);
  });
});

test("convert --ref keeps what master changed in the same cell, and warns", () => {
  withRepo(convertedRepo, (dir) => {
    git(dir, "switch", "-q", "-c", "old", "before");
    write(dir, "docs/handoff/PHASE3-STATUS.md", oldTable(dir).replace("| 3.0-4b1 | todo | `phase3/3.0-4b2-role-mocks` | | |", "| 3.0-4b1 | in-progress | `phase3/3.0-4b2-role-mocks` | #46 | |"));
    commit(dir, "docs: row");
    git(dir, "switch", "-q", "-c", "fresh", "base");
    // ... master also changes the title, which the branch left alone: that is no conflict
    write(dir, "docs/handoff/status/3.0-4b2.md", read(dir, "docs/handoff/status/3.0-4b2.md").replace("state: todo", "state: blocked").replace("title: Role mocks", "title: Role mocks, renamed"));
    commit(dir, "docs: master blocks it");
    const r = run(dir, "convert", "--ref", "old");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /WARN 3\.0-4b2 State: changed here and on the branch/);
    const file = read(dir, "docs/handoff/status/3.0-4b2.md");
    assert.match(file, /^state: blocked$/m);
    assert.match(file, /^pr: 46$/m);
    assert.match(file, /^title: Role mocks, renamed$/m);
    assert.doesNotMatch(r.out, /WARN 3\.0-4b2 Title/);
    // a second run changes nothing, and does not report the pull request number it already took over
    commit(dir, "docs: converted");
    const again = run(dir, "convert", "--ref", "old");
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /0 file\(s\) written/);
    assert.doesNotMatch(again.out, /WARN 3\.0-4b2 PR/);
  });
});

test("convert --ref refuses a new row whose status file master already has with other content", () => {
  withRepo(convertedRepo, (dir) => {
    lateBranch(dir);
    git(dir, "switch", "-q", "-c", "fresh", "base");
    write(dir, "docs/handoff/status/3.0-4c.md", "---\ntask: 3.0-4c\ntitle: Someone else's card\nstage: 3.0\norder: 90\ndepends: []\nstate: todo\n---\n");
    commit(dir, "docs: master has its own 3.0-4c");
    const r = run(dir, "convert", "--ref", "old", "--task", "3.0-4b2");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /3\.0-4c\.md already exists with other content/);
    assert.match(read(dir, "docs/handoff/status/3.0-4b2.md"), /^state: todo$/m, "nothing was written");
  });
});

test("convert --ref writes nothing when a status row cannot be kept", () => {
  withRepo(convertedRepo, (dir) => {
    git(dir, "switch", "-q", "-c", "old", "before");
    write(dir, "docs/handoff/PHASE3-STATUS.md", oldTable(dir).replace("| plan (#5) | in-review |", "| plan (#5) | done |").replace("| 3.0-4b2 | todo |", "| 3.0-4b2 | in-review |"));
    commit(dir, "docs: rows");
    git(dir, "switch", "-q", "-c", "fresh", "base");
    const original = read(dir, "docs/handoff/status/3.0-5b.md");
    const r = run(dir, "convert", "--ref", "old");
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /3\.0-4b1.*State cell "done"/);
    assert.equal(read(dir, "docs/handoff/status/3.0-5b.md"), original);
    assert.match(read(dir, "docs/handoff/status/3.0-4b2.md"), /^state: todo$/m);
  });
});
