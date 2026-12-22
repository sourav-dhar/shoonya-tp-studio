// Tests of the status library: status files, derived merge state, the NEXT: line, rendering and the one-time
// conversion of the legacy table. Pure functions (plus loadStatus, which reads a directory). `npm run test:scripts`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const S = require("./status");

// docs/handoff/PHASE3-STATUS.md as it was when 3.0-10b converted it (public text, kept for the round trip).
const OLD = fs.readFileSync(path.join(__dirname, "fixtures", "phase3-status-before-3.0-10b.md"), "utf8");

const entry = (over = {}) => ({
  task: "3a-1.1",
  title: "T",
  stage: "3a",
  order: 10,
  inv: "3a-1",
  depends: [],
  depends_note: "",
  state: "todo",
  branch: "phase3/3a-1.1-x",
  pr: null,
  merged: "",
  released: "",
  repo: "frontend",
  notes: "",
  ...over,
});

const file = (lines, body = "") => `---\n${lines.join("\n")}\n---\n${body}`;
const FULL = file(
  [
    "task: 3a-2b.2",
    "title: Operate values, `html.atlas-sheet` | exception",
    "stage: 3a",
    "order: 50",
    "inv: 3a-2",
    "depends: [3a-1.2, 3a-2b.1]",
    "depends_note: 3a-1.2, 3a-2b.1 merged",
    "state: in-review",
    "branch: phase3/3a-2b.2-operate-values",
    "pr: 47",
    "merged:",
    "released:",
    "repo: frontend",
  ],
  "plan: `tasks/3a-2b.md`; `--update-all` allowed\n"
);

// A log line as `git log --merges --format=%H%x09%s` prints it.
const merge = (sha, n, branch, owner = "sourav-dhar") => `${sha}\tMerge pull request #${n} from ${owner}/${branch}`;

test("parseStatus reads every field", () => {
  const e = S.parseStatus(FULL, "3a-2b.2.md");
  assert.equal(e.task, "3a-2b.2");
  assert.equal(e.title, "Operate values, `html.atlas-sheet` | exception");
  assert.equal(e.stage, "3a");
  assert.equal(e.order, 50);
  assert.equal(e.inv, "3a-2");
  assert.deepEqual(e.depends, ["3a-1.2", "3a-2b.1"]);
  assert.equal(e.depends_note, "3a-1.2, 3a-2b.1 merged");
  assert.equal(e.state, "in-review");
  assert.equal(e.branch, "phase3/3a-2b.2-operate-values");
  assert.equal(e.pr, 47);
  assert.equal(e.merged, "");
  assert.equal(e.released, "");
  assert.equal(e.repo, "frontend");
  assert.equal(e.notes, "plan: `tasks/3a-2b.md`; `--update-all` allowed");
});

test("serializeStatus and parseStatus are inverses", () => {
  const e = S.parseStatus(FULL, "3a-2b.2.md");
  assert.deepEqual(S.parseStatus(S.serializeStatus(e), "3a-2b.2.md"), e);
  const bare = entry({ depends: ["3a-1.2"], depends_note: "" });
  assert.deepEqual(S.parseStatus(S.serializeStatus(bare), "3a-1.1.md"), bare);
});

test("mergedPrs reads the pull request number, the branch and an 8 character sha", () => {
  const log = [
    merge("abc1234def567890", 40, "phase3/x"),
    "1111111111111111\tMerge origin/master into phase3/x",
    merge("2222222222222222", 40, "phase3/y"),
  ].join("\n");
  const map = S.mergedPrs(log);
  assert.deepEqual(map.get(40), [
    { sha: "abc1234d", branch: "phase3/x" },
    { sha: "22222222", branch: "phase3/y" },
  ]);
  assert.equal(map.size, 1);
});

test("only this fork's pull request merges count: not the upstream repository's, not a revert", () => {
  const log = [
    merge("2222222222222222", 40, "phase3/x", "AI4Bharat"),
    merge("3333333333333333", 40, "phase3/x", "sourav-dhar-other"),
    '4444444444444444\tRevert "Merge pull request #40 from sourav-dhar/phase3/x"',
    '5555555555555555\tReapply "Merge pull request #40 from sourav-dhar/phase3/x"',
  ].join("\n");
  assert.equal(S.mergedPrs(log).size, 0);
});

test("a merged PR overrides the file's state, and a dependant todo task becomes ready", () => {
  const a = entry({ task: "3a-1.1", state: "in-review", pr: 40, branch: "phase3/x", order: 10 });
  const b = entry({ task: "3a-1.2", depends: ["3a-1.1"], order: 20 });
  const merged = S.mergedPrs(merge("abc1234def567890", 40, "phase3/x"));
  assert.deepEqual(S.effective(a, merged), { state: "merged", merged: "abc1234d" });
  assert.equal(S.nextLine([a, b], merged), "NEXT: ready: 3a-1.2 | in review: - | in progress: - | blocked: -");
  assert.equal(S.nextLine([a, b], new Map()), "NEXT: ready: - | in review: 3a-1.1 (#40) | in progress: - | blocked: -");
});

test("a pull request number alone never marks a task merged: the branch must match", () => {
  const merged = S.mergedPrs(merge("85ba27bd00000000", 16, "feature-sn-217"));
  const a = entry({ state: "in-review", pr: 16, branch: "phase3/3.0-1-ci-hardening" });
  assert.deepEqual(S.effective(a, merged), { state: "in-review", merged: "" });
});

test("a released task stays released and takes the derived sha only when it has none", () => {
  const merged = S.mergedPrs(merge("abc1234def567890", 40, "phase3/x"));
  const a = entry({ state: "released", pr: 40, branch: "phase3/x" });
  assert.deepEqual(S.effective(a, merged), { state: "released", merged: "abc1234d" });
  assert.deepEqual(S.effective({ ...a, merged: "0badc0de" }, merged), { state: "released", merged: "0badc0de" });
});

test("backend entries are not derived", () => {
  const merged = S.mergedPrs(merge("abc1234def567890", 3, "phase3/x"));
  const a = entry({ state: "in-review", pr: 3, branch: "phase3/x", repo: "backend" });
  assert.deepEqual(S.effective(a, merged), { state: "in-review", merged: "" });
});

test("nextLine groups and orders by stage, then order", () => {
  const list = [
    entry({ task: "3d-5", stage: "3d", order: 10, state: "blocked" }),
    entry({ task: "3a-2b.2", stage: "3a", order: 20, depends: ["3a-2b.1"] }),
    entry({ task: "3.0-7b", stage: "3.0", order: 70, state: "in-review", pr: 41 }),
    entry({ task: "3a-2b.1", stage: "3a", order: 10, state: "merged", merged: "abc12345" }),
    entry({ task: "3a-9", stage: "3a", order: 30, depends: ["3d-5"] }),
  ];
  assert.equal(S.nextLine(list, new Map()), "NEXT: ready: 3a-2b.2 | in review: 3.0-7b (#41) | in progress: - | blocked: 3d-5");
  const more = [
    ...list,
    entry({ task: "3.0-1", stage: "3.0", order: 80, state: "planning" }),
    entry({ task: "plan-x", stage: "planning", order: 10, state: "in-progress" }),
    entry({ task: "3.0-0", stage: "3.0", order: 5 }),
    // the stage comes first: a high order in an earlier stage is still before a later stage
    entry({ task: "3.0-99", stage: "3.0", order: 99 }),
  ];
  assert.equal(S.nextLine(more, new Map()), "NEXT: ready: 3.0-0, 3.0-99, 3a-2b.2 | in review: 3.0-7b (#41) | in progress: plan-x, 3.0-1 | blocked: 3d-5");
});

test("a task is ready only when every dependency is merged or released; a stage name means all of its tasks", () => {
  const a = entry({ task: "3a-1.1", order: 10, state: "merged", merged: "abc12345" });
  const b = entry({ task: "3a-1.2", order: 20, state: "released" });
  const c = entry({ task: "3b-1", stage: "3b", order: 10, depends: ["3a"] });
  assert.match(S.nextLine([a, b, c], new Map()), /^NEXT: ready: 3b-1 \|/);
  const open = entry({ task: "3a-2a", order: 30, state: "in-progress" });
  assert.match(S.nextLine([a, b, c, open], new Map()), /^NEXT: ready: - \|/);
  // a dependency that is not a task and a stage without any task are never met
  assert.match(S.nextLine([entry({ depends: ["3c"] })], new Map()), /^NEXT: ready: - \|/);
  assert.match(S.nextLine([entry({ depends: ["3a-9"] })], new Map()), /^NEXT: ready: - \|/);
});

test("a blocked task stays blocked even when its pull request is merged", () => {
  const merged = S.mergedPrs(merge("abc1234def567890", 40, "phase3/x"));
  const a = entry({ task: "3a-1.1", state: "blocked", pr: 40, branch: "phase3/x", order: 10 });
  const b = entry({ task: "3a-1.2", depends: ["3a-1.1"], order: 20 });
  assert.deepEqual(S.effective(a, merged), { state: "blocked", merged: "" });
  assert.equal(S.nextLine([a, b], merged), "NEXT: ready: - | in review: - | in progress: - | blocked: 3a-1.1");
});

const findings = (over, proof) => S.validateStatus([{ file: "3a-1.1.md", ...entry(over) }], proof).join("\n");

test("a merged or released claim must be proven: a derived merge, or a sha that is on master", () => {
  const proof = { merged: S.mergedPrs(merge("abc1234def567890", 40, "phase3/x")), onMaster: (sha) => sha === "0a1b2c3d" };
  const bad = (over, re) => assert.match(findings(over, proof), re, JSON.stringify(over));
  const good = (over) => assert.equal(findings(over, proof), "", JSON.stringify(over));
  // an open pull request, a branch that does not exist, a sha that does not exist
  bad({ state: "merged", pr: 46, branch: "phase3/open" }, /state merged is not proven/);
  bad({ state: "merged", pr: null, branch: "phase3/nonexistent" }, /state merged is not proven/);
  bad({ state: "merged", pr: null, merged: "deadbeef" }, /merged deadbeef is not a commit of master/);
  bad({ state: "released", pr: 46, branch: "phase3/open" }, /state released is not proven/);
  bad({ state: "released", pr: null }, /state released is not proven/);
  bad({ state: "merged", pr: 40, branch: "phase3/x", merged: "deadbeef" }, /merged deadbeef is not a commit of master/);
  bad({ state: "todo", merged: "deadbeef" }, /merged deadbeef is not a commit of master/);
  good({ state: "merged", pr: 40, branch: "phase3/x" });
  good({ state: "released", pr: 40, branch: "phase3/x" });
  good({ state: "merged", merged: "0a1b2c3d" });
  good({ state: "released", merged: "0a1b2c3d" });
  // the backend repository cannot be looked at from here: it needs the sha
  bad({ repo: "backend", state: "merged" }, /needs the merged sha/);
  bad({ repo: "backend", state: "released" }, /needs the merged sha/);
  good({ repo: "backend", state: "released", merged: "deadbeef" });
  // without anything to prove it with, a claim fails
  assert.match(findings({ state: "merged", merged: "0a1b2c3d" }), /not a commit of master/);
});

test("two frontend tasks cannot name the same pull request", () => {
  const two = (over) => S.validateStatus([
    { file: "3a-1.1.md", ...entry({ pr: 40 }) },
    { file: "3a-1.2.md", ...entry({ task: "3a-1.2", pr: 40, ...over }) },
  ]).join("\n");
  assert.match(two({}), /status\/3a-1\.2\.md: pr #40 is also in status\/3a-1\.1\.md/);
  assert.equal(two({ repo: "backend" }), "");
});

test("a dependency on the own stage, or a cycle, is a finding", () => {
  const set = (...list) => S.validateStatus(list.map((e) => ({ file: `${e.task}.md`, ...e }))).join("\n");
  assert.match(set(entry({ depends: ["3a"] })), /depends on its own stage 3a/);
  assert.match(
    set(entry({ depends: ["3a-1.2"] }), entry({ task: "3a-1.2", depends: ["3a-1.3"] }), entry({ task: "3a-1.3", depends: ["3a-1.1"] })),
    /dependency cycle: 3a-1\.1 -> 3a-1\.2 -> 3a-1\.3 -> 3a-1\.1/
  );
  // through stage names
  assert.match(set(entry({ depends: ["3b"] }), entry({ task: "3b-1", stage: "3b", depends: ["3a"] })), /dependency cycle: 3a-1\.1 -> 3b-1 -> 3a-1\.1/);
  // a diamond is not a cycle
  assert.equal(set(entry({ depends: ["3a-1.2", "3a-1.3"] }), entry({ task: "3a-1.2", depends: ["3a-1.4"] }), entry({ task: "3a-1.3", depends: ["3a-1.4"] }), entry({ task: "3a-1.4" })), "");
});

test("a status file needs its depends line, as a list", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "status-"));
  try {
    const base = ["title: t", "stage: 3a", "order: 1", "state: todo"];
    fs.writeFileSync(path.join(dir, "a.md"), file(["task: a", ...base]));
    fs.writeFileSync(path.join(dir, "b.md"), file(["task: b", ...base, "depends:"]));
    fs.writeFileSync(path.join(dir, "c.md"), file(["task: c", ...base, "depends: []"]));
    const found = S.validateStatus(S.loadStatus(dir));
    assert.equal(found.length, 2, found.join("\n"));
    assert.match(found[0], /status\/a\.md: missing depends line/);
    assert.match(found[1], /status\/b\.md: depends must be a list/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("dotfiles in the status and entry folders are not entries", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "status-"));
  try {
    fs.writeFileSync(path.join(dir, ".DS_Store"), "x");
    fs.writeFileSync(path.join(dir, ".c.md.swp"), "x");
    assert.deepEqual(S.loadStatus(dir), []);
    assert.deepEqual(require("./entries").loadEntries(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("validateStatus accepts a good set", () => {
  assert.deepEqual(S.validateStatus([{ file: "3a-1.1.md", ...entry() }]), []);
});

test("validateStatus names the file of each problem", () => {
  const check = (over, re, name = "3a-1.1.md") => {
    const found = S.validateStatus([{ file: name, ...entry(over) }]);
    assert.equal(found.length >= 1, true, `no finding for ${JSON.stringify(over)}`);
    assert.match(found.join("\n"), re);
    assert.equal(found[0].startsWith(`status/${name}: `), true, found[0]);
  };
  check({ state: "done" }, /state "done"/);
  check({ stage: "4a" }, /stage "4a"/);
  check({ order: 0 }, /order/);
  check({ order: NaN }, /order/);
  check({ pr: NaN }, /pr must be/);
  check({ pr: 5, branch: "" }, /a pr needs the branch/);
  check({ branch: "a b" }, /branch/);
  check({ merged: "#41" }, /merged "#41"/);
  check({ repo: "mobile" }, /repo "mobile"/);
  check({ title: "" }, /title is empty/);
  check({ title: "<fill in>" }, /fill in/);
  check({ depends: ["3a-9"] }, /depends on 3a-9/);
  check({ depends: ["3a-1.1"] }, /itself/);
  check({ state: "merged", pr: null, merged: "" }, /state merged is not proven/);
  check({ state: "merged", repo: "backend", pr: 3, merged: "" }, /state merged needs the merged sha/);
  check({ task: "3A" }, /task "3A"/, "3A.md");
  check({}, /file name must equal the task \(3a-1\.1\.md\)/, "other.md");
});

test("an unknown state or a duplicate task fails", () => {
  const found = S.validateStatus([
    { file: "3a-1.1.md", ...entry() },
    { file: "x.md", ...entry() },
  ]);
  assert.match(found.join("\n"), /duplicate task 3a-1\.1 \(also status\/3a-1\.1\.md\)/);
});

test("loadStatus reports a file that does not parse, an unknown field and a list where a value belongs", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "status-"));
  try {
    fs.writeFileSync(path.join(dir, "README.md"), "# not an entry\n");
    fs.writeFileSync(path.join(dir, "a.md"), "no frontmatter\n");
    fs.writeFileSync(path.join(dir, "b.md"), file(["task: b", "title: [x]", "stage: 3a", "order: 1", "state: todo", "owner: me", "depends: x"]));
    fs.writeFileSync(path.join(dir, "note.txt"), "x\n");
    const loaded = S.loadStatus(dir);
    assert.deepEqual(loaded.map((e) => e.file), ["a.md", "b.md", "note.txt"]);
    const found = S.validateStatus(loaded).join("\n");
    assert.match(found, /status\/a\.md: the file must start with a --- line/);
    assert.match(found, /status\/b\.md: unknown field owner/);
    assert.match(found, /status\/b\.md: title must be a single value/);
    assert.match(found, /status\/b\.md: depends must be a list/);
    assert.match(found, /status\/note\.txt: not a status file/);
    assert.deepEqual(S.loadStatus(path.join(dir, "missing")), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("statusFromLegacy reads every row of the old table", () => {
  const entries = S.statusFromLegacy(OLD);
  const rows = OLD.slice(0, OLD.indexOf("## Owner decisions")).split("\n").filter((l) => /^\| (plan|3)/.test(l));
  assert.equal(entries.length, rows.length);
  const by = Object.fromEntries(entries.map((e) => [e.task, e]));
  assert.equal(by.plan.stage, "planning");
  assert.equal(by.plan.pr, 5);
  assert.equal(by.plan.merged, "04cc5e08");
  assert.equal(by["3.0-8a"].repo, "backend");
  assert.equal(by["3.0-8a"].branch, "phase3/3.0-8a-frontend-puller");
  assert.equal(by["3a-1.1"].inv, "3a-1");
  assert.deepEqual(by["3.0-1a"].depends, ["plan"]);
  assert.deepEqual(by["3.0-4b1"].depends, ["3.0-4a", "3.0-2b", "3.0-3b2"]);
  assert.deepEqual(by["3a-1.1"].depends, ["3.0-3b"]);
  // a card that was split means all of its parts, a stage name stays a stage name
  assert.deepEqual(by["3.0-8a"].depends, ["3.0-7a", "3.0-7b"]);
  assert.deepEqual(by["3d-5"].depends, ["3a-3.1", "3a-3.2", "3a-3b.1", "3a-3b.2", "3d-1"]);
  assert.deepEqual(by["3b-1"].depends, ["3a"]);
  assert.deepEqual(by["3d-8"].depends, ["3a-5.1", "3a-5.2"]);
  // a range
  assert.equal(by["3.0-9"].depends[0], "3.0-1a");
  assert.equal(by["3.0-9"].depends.at(-1), "3.0-8b");
  assert.equal(by["3.0-9"].depends.includes("3.0-10a"), false);
  assert.equal(by["3.0-9"].depends.length, entries.filter((e) => e.stage === "3.0").findIndex((e) => e.task === "3.0-9"));
  // "plan `tasks/...`" names a document, not the task `plan`
  assert.deepEqual(by["3.0-10a"].depends, []);
  assert.deepEqual(S.validateStatus(entries.map((e) => ({ file: `${e.task}.md`, ...e })), { onMaster: () => true }), []);
});

test("statusFromLegacy round-trips byte for byte through status files", () => {
  const parts = S.legacyParts(OLD);
  const entries = S.statusFromLegacy(OLD).map((e) => S.parseStatus(S.serializeStatus(e), `${e.task}.md`));
  // shuffled: the table order comes from stage and order, not from the file list
  const out = S.renderStatus({ header: parts.header, next: parts.next, ownerSection: parts.ownerSection, entries: [...entries].reverse(), merged: new Map() });
  assert.equal(out, OLD);
});

test("the derived merge changes only the state and sha cells, and only for merged pull requests", () => {
  const parts = S.legacyParts(OLD);
  const entries = S.statusFromLegacy(OLD);
  const merged = S.mergedPrs(merge("7777777700000000", 37, "phase3/3a-1.2-shell-pins"));
  const out = S.renderStatus({ header: parts.header, entries, merged, ownerSection: parts.ownerSection });
  const before = OLD.split("\n");
  const after = out.split("\n");
  assert.equal(after.length, before.length);
  const changed = before.map((l, i) => i).filter((i) => before[i] !== after[i]);
  assert.equal(changed.length, 2, "the NEXT line and one row");
  assert.match(after[changed[0]], /^NEXT: ready: /);
  assert.equal(after[changed[1]], before[changed[1]].replace("| in-review |", "| merged |").replace("| #37 | |", "| #37 | `77777777` |"));
});

test("statusFromLegacy refuses a cell it cannot keep", () => {
  const bad = (from, to, re) => assert.throws(() => S.statusFromLegacy(OLD.replace(from, to)), re);
  bad("| #5 | `04cc5e08` |", "| 5 | `04cc5e08` |", /plan.*PR cell/s);
  bad("| #5 | `04cc5e08` |", "| #5 | 04cc5e08 |", /plan.*Merged sha cell/s);
  bad("| merged | `docs-phase3-plan` |", "| done | `docs-phase3-plan` |", /plan.*State/s);
  bad("| merged | `docs-phase3-plan` |", "| merged | docs-phase3-plan |", /plan.*Branch cell/s);
  bad("| 3.0-3b merged |", "| 3.0-99 merged |", /3a-1\.1.*3\.0-99/s);
  bad("| 3b-1 | Project list, filters, bookmarks | 3b-1 |", "| 3b-1 | Project list | filters | 3b-1 |", /3b-1.*cells/s);
});

const SUMMARY = `## Owner decisions

Intro.

| ID | Default | Asked at | State |
|---|---|---|---|
| D8 | Protect | start | **decided** |
| D14 (review Q2) | Pin | before 3.0-2a | pending |
`;
const overlay = (meta, note) => ({ file: `${meta.id}.md`, meta: { overlay: "true", date: "2026-12-20", task: "x", ...meta }, sections: note ? { Note: note } : {} });
const owner = (id, date = "2026-12-20") => ({ file: `${id}.md`, meta: { id, kind: "owner", date, task: "x", status: "pending", asked_at: "3b-1" }, sections: { Question: "Q?", Default: "Do a | b." } });
const D_ROWS = [
  { id: "D8", cells: ["D8", "q", "def", "at", "st"] },
  { id: "D20", cells: ["D20", "q", "Def twenty", "3c-1", "pending"] },
];

test("the owner table is the frozen summary, verbatim, when there is nothing to apply", () => {
  assert.equal(S.renderOwner({ summary: SUMMARY, legacyD: [], decisions: [] }), SUMMARY);
});

test("overlays and new owner decisions change the owner table", () => {
  const out = S.renderOwner({
    summary: SUMMARY,
    legacyD: D_ROWS,
    decisions: [
      owner("D-x-2", "2026-12-22"),
      owner("D-x-1", "2026-12-21"),
      overlay({ id: "D14", status: "decided: A", asked_at: "3a-1", superseded_by: "D-x-1" }, "see it"),
      overlay({ id: "D20", status: "decided" }),
    ],
  });
  const rows = out.split("\n").filter((l) => /^\| D/.test(l));
  assert.deepEqual(rows, [
    "| D8 | Protect | start | **decided** |",
    "| D14 (review Q2) | **superseded by D-x-1.** Pin | 3a-1 | decided: A (note: see it) |",
    "| D20 | Def twenty | 3c-1 | decided |",
    "| D-x-1 | Do a \\| b. | 3b-1 | pending |",
    "| D-x-2 | Do a \\| b. | 3b-1 | pending |",
  ]);
});

test("renderStatus escapes pipes and newlines, and prints only the stages that have tasks", () => {
  const out = S.renderStatus({
    header: "H",
    next: "NEXT: x",
    entries: [entry({ title: "a | b", notes: "one\ntwo", repo: "backend", depends: ["3a-1.2"] })],
    merged: new Map(),
    ownerSection: "## Owner decisions\n",
  });
  assert.equal(
    out,
    "# Phase 3 status\n\nNEXT: x\n\nH\n\n## Stage 3a: shell, profile, shared pieces (`stage-3a.md`)\n\n" +
      "| Task | Title | Inv. | Depends on | State | Branch | PR | Merged sha | Released tag | Notes |\n|---|---|---|---|---|---|---|---|---|---|\n" +
      "| 3a-1.1 | a \\| b | 3a-1 | 3a-1.2 | todo | `phase3/3a-1.1-x` (backend) | | | | one two |\n\n" +
      "Parallel waves and the conflict map: `tasks/3a-overview.md`. The 11 cards ship as 21 PRs (P-102); a part longer than about 60 agent minutes splits at its task boundary.\n\n" +
      "## Owner decisions\n"
  );
});

test("readHeader takes the marked block of status/README.md", () => {
  assert.equal(S.readHeader("# x\n\n<!-- generated-header -->\nline one\nline two\n<!-- /generated-header -->\nmore\n"), "line one\nline two");
  assert.equal(S.readHeader("# x\n"), null);
  assert.equal(S.readHeader("<!-- /generated-header -->\n<!-- generated-header -->\n"), null);
});
