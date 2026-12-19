// Tests of the handoff entries library: frontmatter, IDs, legacy tables, overlays, validation and rendering.
// Pure functions on inline fixtures, no git. Run with `npm run test:scripts`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  parseFrontmatter,
  parseId,
  parseLegacyRows,
  escapeCell,
  rowCells,
  loadEntries,
  validate,
  renderDecisions,
  renderIssues,
  nextId,
  templateFor,
} = require("./entries");

const LEGACY_DECISIONS = `# Decisions

Intro paragraph with a pipe | in prose.

## Owner decisions

| ID | Question | Default (recommended, applied until answered) | Asked at | Status |
|---|---|---|---|---|
| D1 | Q one | Def one | 3d-5 | pending |
| D2 (Q2) | Q two | Def two | 3a-3 | pending |

## Design decisions (2026-12-18)

| Date | Decision | Why | Consequences |
|---|---|---|---|
| 2026-12-18 | Design one | why | cons |

## Planner decisions

Some text.

| ID | Date | Decision | Why | Consequences |
|---|---|---|---|---|
| P-1 | 2026-12-18 | First \\| escaped | Because | Then |
| P-2 | 2026-12-19 (3a-2b.1) | Second | Because | Then |

Closing words.
`;

const LEGACY_ISSUES = `# Issues

## Issues

| ID | Issue | Where | Handled by | Status |
|---|---|---|---|---|
| K-1 | First issue. | \`a.js\` | 3a-3 | open |
| K-4 | Fourth issue. | \`b.js\` | 3d-5 | open |

## Design trap list (binding; each has an owner)

| Trap | Handled by |
|---|---|
| A trap | 3a-2 |
`;

function legacyRows() {
  return {
    D: parseLegacyRows(LEGACY_DECISIONS, "D"),
    P: parseLegacyRows(LEGACY_DECISIONS, "P"),
    K: parseLegacyRows(LEGACY_ISSUES, "K"),
  };
}

function entry(file, text) {
  return { file, ...parseFrontmatter(text, file) };
}

const PLANNER = (over = {}) => {
  const f = { id: "P-3a-4.1-1", kind: "planner", title: "A title", date: "2026-12-20", task: "3a-4.1", status: "decided", ...over };
  const head = Object.entries(f).map(([k, v]) => `${k}: ${v}`).join("\n");
  return `---\n${head}\n---\n## Decision\nWe decide.\n\n## Why\nBecause.\n\n## Consequences\nThen this.\n`;
};
const ISSUE = (over = {}) => {
  const f = { id: "K-3a-4.1-1", title: "T", date: "2026-12-20", task: "3a-4.1", severity: "low", where: "`x.js`", handled_by: "3a-5", status: "open", ...over };
  const head = Object.entries(f).map(([k, v]) => `${k}: ${v}`).join("\n");
  return `---\n${head}\n---\n## Issue\nSomething is wrong.\n`;
};
const OVERLAY = (id, fields = {}, note = "") => {
  const f = { id, overlay: "true", date: "2026-12-20", task: "3a-4.1", ...fields };
  const head = Object.entries(f).map(([k, v]) => `${k}: ${v}`).join("\n");
  return `---\n${head}\n---\n${note ? `## Note\n${note}\n` : ""}`;
};

function findings(decisions = [], issues = [], ceiling) {
  return validate({ legacy: legacyRows(), decisions, issues, ceiling });
}

// --- frontmatter ------------------------------------------------------------------------------------------------

test("parseFrontmatter reads fields and sections", () => {
  const { meta, sections } = parseFrontmatter(PLANNER(), "P-3a-4.1-1.md");
  assert.equal(meta.id, "P-3a-4.1-1");
  assert.equal(meta.kind, "planner");
  assert.equal(sections.Why, "Because.");
  assert.equal(sections.Consequences, "Then this.");
  assert.deepEqual(Object.keys(sections), ["Decision", "Why", "Consequences"]);
});

test("parseFrontmatter reads lists and empty values, and CRLF files", () => {
  const text = "---\r\nid: P-x-1\r\ntags: [a, b ,c]\r\nsuperseded_by:\r\n---\r\n## Decision\r\nText\r\n";
  const { meta, sections } = parseFrontmatter(text, "f.md");
  assert.deepEqual(meta.tags, ["a", "b", "c"]);
  assert.equal(meta.superseded_by, "");
  assert.equal(sections.Decision, "Text");
});

test("parseFrontmatter rejects a duplicate key", () => {
  assert.throws(() => parseFrontmatter("---\nid: P-x-1\nid: P-x-2\n---\n", "dup.md"), /dup\.md.*duplicate/);
});

test("parseFrontmatter rejects a missing fence and a line without a colon", () => {
  assert.throws(() => parseFrontmatter("id: P-x-1\n", "a.md"), /a\.md.*---/);
  assert.throws(() => parseFrontmatter("---\nid: P-x-1\n", "b.md"), /b\.md.*closing/);
  assert.throws(() => parseFrontmatter("---\nid P-x-1\n---\n", "c.md"), /c\.md.*key: value/);
  assert.throws(() => parseFrontmatter("---\nId: P-x-1\n---\n", "d.md"), /d\.md.*key: value/);
});

test("parseFrontmatter does not read a heading inside a code fence as a section", () => {
  const text = "---\nid: P-x-1\n---\n## Decision\nBefore\n```\n## Not a section\n```\nAfter\n";
  const { sections } = parseFrontmatter(text, "f.md");
  assert.deepEqual(Object.keys(sections), ["Decision"]);
  assert.match(sections.Decision, /## Not a section/);
});

test("parseFrontmatter rejects a duplicate section", () => {
  assert.throws(() => parseFrontmatter("---\nid: P-x-1\n---\n## Why\na\n## Why\nb\n", "s.md"), /s\.md.*duplicate section/);
});

// --- ids --------------------------------------------------------------------------------------------------------

test("parseId accepts task-scoped ids", () => {
  assert.deepEqual(parseId("P-3.0-4b1-12"), { prefix: "P", scope: "3.0-4b1", n: 12 });
  assert.equal(parseId("K-plan-handoff-1").scope, "plan-handoff");
  assert.equal(parseId("D-3b-6-1").prefix, "D");
  assert.equal(parseId("P-3a-4.1-1").scope, "3a-4.1");
});

test("parseId accepts legacy numbers up to the ceiling and nothing above", () => {
  assert.deepEqual(parseId("P-143"), { prefix: "P", scope: null, n: 143 });
  assert.equal(parseId("P-199").n, 199);
  assert.equal(parseId("K-149").n, 149);
  assert.equal(parseId("D19").n, 19);
  for (const bad of ["P-200", "K-150", "D20", "P-3a", "X-1", "P-0", "P-01", "D-19", "p-3a-1", "P-3a-0", "P-3a-1 ", "P-/x-1", "P-3a-1\n", ""]) {
    assert.throws(() => parseId(bad), Error, `should reject ${JSON.stringify(bad)}`);
  }
});

test("parseId takes the ceiling as an argument", () => {
  assert.throws(() => parseId("P-120", { D: 19, P: 119, K: 149 }), /ceiling/);
  assert.equal(parseId("P-119", { D: 19, P: 119, K: 149 }).n, 119);
});

test("nextId counts within the task only", () => {
  assert.equal(nextId("P", "3a-4.1", ["P-3a-4.1-1", "P-3a-4.1-3", "P-3a-4.2-9", "P-143"]), "P-3a-4.1-4");
  assert.equal(nextId("P", "3a-4.1", ["P-3a-4.2-9", "K-3a-4.1-7", "P-143"]), "P-3a-4.1-1");
  assert.equal(nextId("P", "3a-4.1", ["P-3a-4.1-9", "P-3a-4.1-10"]), "P-3a-4.1-11");
  assert.equal(nextId("K", "x", []), "K-x-1");
});

// --- legacy tables ----------------------------------------------------------------------------------------------

test("parseLegacyRows finds every row and keeps escaped pipes", () => {
  const rows = parseLegacyRows(LEGACY_DECISIONS, "P");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, "P-1");
  assert.equal(rows[0].cells.length, 5);
  assert.equal(rows[0].cells[2], "First \\| escaped");
  assert.equal(rows[1].cells[1], "2026-12-19 (3a-2b.1)");
  assert.equal(rows[0].line, LEGACY_DECISIONS.split("\n").findIndex((l) => l.startsWith("| P-1 ")) + 1);
});

test("parseLegacyRows reads D ids with a suffix and ignores other tables", () => {
  const rows = parseLegacyRows(LEGACY_DECISIONS, "D");
  assert.deepEqual(rows.map((r) => r.id), ["D1", "D2"]);
  assert.deepEqual(parseLegacyRows(LEGACY_ISSUES, "K").map((r) => r.id), ["K-1", "K-4"]);
  assert.deepEqual(parseLegacyRows(LEGACY_ISSUES, "P"), []);
});

// --- escaping and rendering -------------------------------------------------------------------------------------

test("escapeCell escapes pipes, joins lines and trims", () => {
  assert.equal(escapeCell("a | b\nc"), "a \\| b c");
  assert.equal(escapeCell("  x  "), "x");
  assert.equal(escapeCell("a\n\n\nb"), "a b");
  assert.equal(escapeCell("already \\| escaped"), "already \\| escaped");
});

test("escapeCell output never breaks a table row, for hostile input", () => {
  const hostile = [
    "a | b",
    "a || b",
    "|",
    "\\|",
    "\\\\|",
    "a\\\n| fake | row |",
    "line1\r\nline2",
    "x\u2028| y |\u2029z",
    "x\u0085y\vz\fw",
    "| P-9 | 2026-01-01 | forged | row | here |",
    "`code | with pipe`",
    "tail backslash\\",
    "a \\\\| b",
    "a \\\\\\| b",
    "x\x1cy\x1dz\x1ew",
  ];
  for (const text of hostile) {
    const cell = escapeCell(text);
    assert.ok(!/[\r\n\u2028\u2029\u0085\v\f\x1c\x1d\x1e]/.test(cell), `line break survives in ${JSON.stringify(cell)}`);
    // every pipe is preceded by an odd number of backslashes, so it is escaped however a reader counts them
    for (let i = 0; i < cell.length; i++) {
      if (cell[i] !== "|") continue;
      let k = 0;
      while (cell[i - 1 - k] === "\\") k++;
      assert.equal(k % 2, 1, `pipe is not escaped in ${JSON.stringify(cell)}`);
    }
    assert.equal(rowCells(`| ${cell} |`).length, 1, `a cell of ${JSON.stringify(cell)} splits its row`);
  }
});

function rowCount(md) {
  return md.split("\n").filter((l) => l.startsWith("|")).length;
}

test("render escapes pipes and joins lines", () => {
  const e = entry("P-3a-4.1-1.md", PLANNER().replace("We decide.", "a | b\nc"));
  const before = rowCount(LEGACY_DECISIONS);
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [e] });
  assert.equal(rowCount(out), before + 1);
  assert.match(out, /^\| P-3a-4\.1-1 \| 2026-12-20 \(3a-4\.1\) \| a \\\| b c \| Because\. \| Then this\. \|$/m);
});

test("a hostile entry cannot add a row, a heading or a second line", () => {
  const text = PLANNER().replace(
    "We decide.",
    "x |\n| P-999 | 2026-01-01 | forged | forged | forged |\n\n## Planner decisions\n| P-998 | a | b | c | d |"
  );
  const e = entry("P-3a-4.1-1.md", text);
  const before = rowCount(LEGACY_DECISIONS);
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [e] });
  assert.equal(rowCount(out), before + 1);
  assert.equal(out.split("\n").filter((l) => /^\| P-99[89] /.test(l)).length, 0);
  assert.equal(out.split("\n").length, LEGACY_DECISIONS.split("\n").length + 1);
});

test("with no entries the legacy file comes back byte for byte", () => {
  assert.equal(renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [] }), LEGACY_DECISIONS);
  assert.equal(renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [] }), LEGACY_ISSUES);
});

test("new rows sort by date then id, after the last legacy row of their table", () => {
  const a = entry("P-t-2.md", PLANNER({ id: "P-t-2", task: "t", date: "2026-12-21" }));
  const b = entry("P-t-1.md", PLANNER({ id: "P-t-1", task: "t", date: "2026-12-21" }));
  const c = entry("P-u-1.md", PLANNER({ id: "P-u-1", task: "u", date: "2026-12-20" }));
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [a, b, c] }).split("\n");
  const ids = out.filter((l) => /^\| P-/.test(l)).map((l) => l.split(" | ")[0].slice(2));
  assert.deepEqual(ids, ["P-1", "P-2", "P-u-1", "P-t-1", "P-t-2"]);
  const last = out.findIndex((l) => l.startsWith("| P-t-2 "));
  assert.equal(out[last + 1], "");
  assert.equal(out[last + 2], "Closing words.");
});

test("ids sort by their number, not as text", () => {
  const ids = ["P-t-10", "P-t-2", "P-t-1"];
  const es = ids.map((id) => entry(`${id}.md`, PLANNER({ id, task: "t" })));
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: es }).split("\n");
  assert.deepEqual(out.filter((l) => /^\| P-t-/.test(l)).map((l) => l.split(" ")[1]), ["P-t-1", "P-t-2", "P-t-10"]);
});

test("owner decisions and design decisions go to their own tables", () => {
  const owner = entry(
    "D-t-1.md",
    "---\nid: D-t-1\nkind: owner\ntitle: T\ndate: 2026-12-20\ntask: t\nstatus: pending\nasked_at: 3b-6\n---\n## Question\nQ?\n## Default\nDef.\n"
  );
  const design = entry("P-t-1.md", PLANNER({ id: "P-t-1", kind: "design", task: "t" }));
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [owner, design] }).split("\n");
  const i2 = out.findIndex((l) => l.startsWith("| D2 "));
  assert.equal(out[i2 + 1], "| D-t-1 | Q? | Def. | 3b-6 | pending |");
  const id = out.findIndex((l) => l.startsWith("| 2026-12-18 | Design one"));
  assert.equal(out[id + 1], "| P-t-1 2026-12-20 (t) | We decide. | Because. | Then this. |");
});

test("new issues are appended to the issues table, the trap list stays", () => {
  const e = entry("K-3a-4.1-1.md", ISSUE());
  const out = renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [e] }).split("\n");
  const k4 = out.findIndex((l) => l.startsWith("| K-4 "));
  assert.equal(out[k4 + 1], "| K-3a-4.1-1 | Something is wrong. | `x.js` | 3a-5 | open |");
  assert.equal(out[k4 + 2], "");
  assert.ok(out.includes("| A trap | 3a-2 |"));
});

test("a table the file lacks is an error, not silence", () => {
  assert.throws(() => renderDecisions({ legacyMarkdown: "# nothing\n", decisions: [entry("P-t-1.md", PLANNER({ id: "P-t-1", task: "t" }))] }), /Planner decisions table/);
  assert.throws(() => renderIssues({ legacyMarkdown: "# nothing\n", issues: [entry("K-t-1.md", ISSUE({ id: "K-t-1", task: "t" }))] }), /Issues table/);
});

// --- overlays ---------------------------------------------------------------------------------------------------

test("overlay replaces the cells it names", () => {
  const o = entry("K-4.md", OVERLAY("K-4", { status: "resolved in 3d-5 (#57)" }));
  const out = renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [o] });
  const a = LEGACY_ISSUES.split("\n");
  const b = out.split("\n");
  assert.equal(a.length, b.length);
  const changed = a.map((l, i) => (l === b[i] ? null : i)).filter((i) => i !== null);
  assert.equal(changed.length, 1);
  assert.equal(b[changed[0]], "| K-4 | Fourth issue. | `b.js` | 3d-5 | resolved in 3d-5 (#57) |");
});

test("overlay can set handled_by and where, and a note is appended to the last cell", () => {
  const o = entry("K-1.md", OVERLAY("K-1", { handled_by: "3b-2", where: "`c.js`" }, "Seen again in 3b-2 | twice."));
  const out = renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [o] });
  assert.match(out, /^\| K-1 \| First issue\. \| `c\.js` \| 3b-2 \| open \(note: Seen again in 3b-2 \\\| twice\.\) \|$/m);
});

test("superseded_by prefixes the decision cell", () => {
  const o = entry("P-1.md", OVERLAY("P-1", { superseded_by: "P-3a-4.1-1" }));
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [o] });
  assert.match(out, /^\| P-1 \| 2026-12-18 \| \*\*superseded by P-3a-4\.1-1\.\*\* First \\\| escaped \| Because \| Then \|$/m);
  const d = entry("D1.md", OVERLAY("D1", { status: "decided 2026-12-20: yes", asked_at: "3a-4" }));
  assert.match(renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [d] }), /^\| D1 \| Q one \| Def one \| 3a-4 \| decided 2026-12-20: yes \|$/m);
});

test("an overlay of a row that is not in the table cannot render", () => {
  const o = entry("K-400.md", OVERLAY("K-400", { status: "open" }));
  assert.throws(() => renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [o] }), /K-400/);
});

test("a note goes to the last cell of a legacy row that has fewer cells than its header", () => {
  const md = LEGACY_DECISIONS.replace("| P-2 | 2026-12-19 (3a-2b.1) | Second | Because | Then |", "| P-2 | 2026-12-19 (3a-2b.1) | Second | Because |");
  const o = entry("P-2.md", OVERLAY("P-2", { superseded_by: "P-1" }, "Late note."));
  assert.match(renderDecisions({ legacyMarkdown: md, decisions: [o] }), /^\| P-2 \| 2026-12-19 \(3a-2b\.1\) \| \*\*superseded by P-1\.\*\* Second \| Because \(note: Late note\.\) \|$/m);
});

test("an overlay with an empty cell on the row replaces it", () => {
  const md = LEGACY_ISSUES.replace("| K-1 | First issue. | `a.js` | 3a-3 | open |", "| K-1 | First issue. | `a.js` |  | open |");
  const o = entry("K-1.md", OVERLAY("K-1", { handled_by: "3b-2" }));
  assert.match(renderIssues({ legacyMarkdown: md, issues: [o] }), /^\| K-1 \| First issue\. \| `a\.js` \| 3b-2 \| open \|$/m);
});

// --- validation: one test per rule -----------------------------------------------------------------------------

test("a valid set of entries has no findings", () => {
  const d = [
    entry("P-3a-4.1-1.md", PLANNER()),
    entry("P-3a-4.1-2.md", PLANNER({ id: "P-3a-4.1-2" })),
    entry("P-150.md", PLANNER({ id: "P-150", task: "old" })),
    entry("K-4.md", OVERLAY("K-4", { status: "pinned" })),
  ].slice(0, 3);
  const i = [entry("K-3a-4.1-1.md", ISSUE()), entry("K-4.md", OVERLAY("K-4", { status: "resolved in 3d-5 (#57)" }))];
  assert.deepEqual(findings(d, i), []);
});

test("overlay of an unknown legacy id fails", () => {
  const out = findings([], [entry("K-400.md", OVERLAY("K-400", { status: "open" }))]);
  assert.equal(out.length, 1);
  assert.match(out[0], /K-400/);
  assert.match(out[0], /not in KNOWN-ISSUES\.md/);
  const scoped = findings([entry("P-3a-4.1-1.md", OVERLAY("P-3a-4.1-1", { superseded_by: "P-1" }))]);
  assert.equal(scoped.length, 1);
  assert.match(scoped[0], /not in DECISIONS\.md/);
  assert.match(findings([entry("P-9.md", OVERLAY("P-9", { superseded_by: "P-1" }))])[0], /P-9.*not in DECISIONS\.md/);
});

test("overlays may only set the fields their table has", () => {
  assert.match(findings([entry("P-1.md", OVERLAY("P-1", { status: "x" }))])[0], /P-1\.md.*status/);
  assert.match(findings([], [entry("K-1.md", OVERLAY("K-1", { asked_at: "x" }))])[0], /K-1\.md.*asked_at/);
  assert.match(findings([], [entry("K-1.md", OVERLAY("K-1", { status: "done" }))])[0], /K-1\.md.*status/);
});

test("duplicate ids fail", () => {
  const dup = findings([entry("P-3a-4.1-1.md", PLANNER()), entry("P-3a-4.1-2.md", PLANNER())]);
  assert.ok(dup.some((f) => /duplicate id P-3a-4\.1-1/.test(f)), dup.join("\n"));
  const legacy = findings([entry("P-1.md", PLANNER({ id: "P-1", task: "x" }))]);
  assert.equal(legacy.length, 1);
  assert.match(legacy[0], /P-1 is already a row of DECISIONS\.md/);
});

test("file name must equal id", () => {
  const out = findings([entry("P-3a-4.1-2.md", PLANNER())]);
  assert.equal(out.length, 1);
  assert.match(out[0], /P-3a-4\.1-2\.md.*P-3a-4\.1-1\.md/);
});

test("task must match the id's scope", () => {
  const out = findings([entry("P-3a-4.1-1.md", PLANNER({ task: "3a-4.2" }))]);
  assert.equal(out.length, 1);
  assert.match(out[0], /task 3a-4\.2.*3a-4\.1/);
});

test("a numeric id above the ceiling fails, below it passes", () => {
  const above = findings([entry("P-200.md", PLANNER({ id: "P-200", task: "x" }))]);
  assert.equal(above.length, 1);
  assert.match(above[0], /ceiling/);
  assert.deepEqual(findings([entry("P-199.md", PLANNER({ id: "P-199", task: "x" }))]), []);
  assert.deepEqual(findings([entry("P-120.md", PLANNER({ id: "P-120", task: "x" }))], [], { D: 19, P: 199, K: 149 }), []);
  assert.match(findings([entry("P-120.md", PLANNER({ id: "P-120", task: "x" }))], [], { D: 19, P: 100, K: 149 })[0], /ceiling/);
});

test("a decision in issues/ or an issue in decisions/ fails", () => {
  assert.match(findings([], [entry("P-3a-4.1-1.md", PLANNER())])[0], /issues\/.*K/);
  assert.match(findings([entry("K-3a-4.1-1.md", ISSUE())])[0], /decisions\/.*D or P/);
});

test("required fields, unknown fields and unknown sections fail", () => {
  const noTitle = PLANNER().replace("title: A title\n", "");
  assert.match(findings([entry("P-3a-4.1-1.md", noTitle)])[0], /missing title/);
  const extra = PLANNER().replace("status: decided", "status: decided\nowner: me");
  assert.match(findings([entry("P-3a-4.1-1.md", extra)])[0], /unknown field owner/);
  const noWhy = PLANNER().replace("## Why\nBecause.\n\n", "");
  assert.match(findings([entry("P-3a-4.1-1.md", noWhy)])[0], /section Why/);
  const extraSection = `${PLANNER()}## Other\nx\n`;
  assert.match(findings([entry("P-3a-4.1-1.md", extraSection)])[0], /unknown section Other/);
  const emptyWhy = PLANNER().replace("Because.", "   ");
  assert.match(findings([entry("P-3a-4.1-1.md", emptyWhy)])[0], /section Why is empty/);
});

test("dates and tasks are checked", () => {
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ date: "2026-13-40" }))])[0], /date/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ date: "20 Dec 2026" }))])[0], /date/);
  const t = findings([entry("P-3a-4.1-1.md", PLANNER({ task: "3a 4.1" }))]);
  assert.ok(t.some((f) => /task/.test(f)), t.join("\n"));
});

test("kind and status rules for decisions", () => {
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ kind: "owner" }))])[0], /kind owner.*D/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ kind: "wish" }))])[0], /kind/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ status: "maybe" }))])[0], /status/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ status: "superseded" }))])[0], /superseded_by/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ superseded_by: "P-1" }))])[0], /status/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ status: "superseded", superseded_by: "P-77" }))])[0], /P-77/);
  assert.deepEqual(findings([entry("P-3a-4.1-1.md", PLANNER({ status: "superseded", superseded_by: "P-1" }))]), []);
});

test("issue severity and status rules", () => {
  assert.match(findings([], [entry("K-3a-4.1-1.md", ISSUE({ severity: "huge" }))])[0], /severity/);
  assert.match(findings([], [entry("K-3a-4.1-1.md", ISSUE({ status: "fixed" }))])[0], /status/);
  assert.deepEqual(findings([], [entry("K-3a-4.1-1.md", ISSUE({ status: "resolved in 3a-5 (PR #57)" }))]), []);
  assert.deepEqual(findings([], [entry("K-3a-4.1-1.md", ISSUE({ status: "pinned" }))]), []);
});

test("an owner decision needs asked_at and a status", () => {
  const owner = (over = {}) => {
    const f = { id: "D-t-1", kind: "owner", title: "T", date: "2026-12-20", task: "t", status: "pending", asked_at: "3b-6", ...over };
    const head = Object.entries(f).map(([k, v]) => `${k}: ${v}`).join("\n");
    return `---\n${head}\n---\n## Question\nQ?\n## Default\nDef.\n`;
  };
  assert.deepEqual(findings([entry("D-t-1.md", owner())]), []);
  assert.match(findings([entry("D-t-1.md", owner({ asked_at: "" }))])[0], /asked_at/);
  assert.match(findings([entry("D-t-1.md", owner({ kind: "planner" }))])[0], /kind/);
});

test("an unfilled template placeholder fails", () => {
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ title: "<fill in>" }))])[0], /<fill in>/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER().replace("We decide.", "<fill in>"))])[0], /<fill in>/);
});

test("a file that does not parse is a finding naming the file", () => {
  const out = findings([{ file: "P-3a-4.1-1.md", error: "P-3a-4.1-1.md: frontmatter must start with ---" }]);
  assert.equal(out.length, 1);
  assert.match(out[0], /decisions\/P-3a-4\.1-1\.md/);
});

test("an overlay must say overlay: true and may only have a Note section", () => {
  const no = findings([], [entry("K-1.md", OVERLAY("K-1", { status: "open" }).replace("overlay: true", "overlay: yes"))]);
  assert.equal(no.length, 1);
  assert.match(no[0], /overlay must be "true"/);
  const sec = findings([], [entry("K-1.md", `${OVERLAY("K-1", { status: "open" })}## Issue\nx\n`)]);
  assert.equal(sec.length, 1);
  assert.match(sec[0], /unknown section Issue/);
});

test("a bad task is a finding of its own, also for a numeric id", () => {
  const out = findings([entry("P-150.md", PLANNER({ id: "P-150", task: "Bad Task" }))]);
  assert.equal(out.length, 1);
  assert.match(out[0], /task "Bad Task"/);
});

test("a task-scoped issue needs a severity, a numeric one does not", () => {
  const noSeverity = ISSUE().replace("severity: low\n", "");
  const out = findings([], [entry("K-3a-4.1-1.md", noSeverity)]);
  assert.equal(out.length, 1);
  assert.match(out[0], /missing severity/);
  assert.deepEqual(findings([], [entry("K-120.md", noSeverity.replace("id: K-3a-4.1-1", "id: K-120"))]), []);
});

test("an entry that did not parse adds no row to the tables", () => {
  const good = entry("P-t-1.md", PLANNER({ id: "P-t-1", task: "t" }));
  const bad = { file: "P-t-2.md", meta: {}, sections: {}, error: "P-t-2.md: broken" };
  const out = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [good, bad] });
  assert.equal(rowCount(out), rowCount(LEGACY_DECISIONS) + 1);
  assert.equal(out.includes("undefined"), false);
  const outK = renderIssues({ legacyMarkdown: LEGACY_ISSUES, issues: [{ file: "K-t-1.md", meta: {}, sections: {}, error: "x" }] });
  assert.equal(outK, LEGACY_ISSUES);
});

test("escapeCell flattens the separators that Python's splitlines also splits on", () => {
  assert.equal(escapeCell("a\x1cb\x1dc\x1ed"), "a b c d");
});

test("a backslash before a pipe cannot unescape it: generator and reader agree", () => {
  assert.equal(escapeCell("a \\\\| b"), "a \\\\\\| b");
  assert.equal(escapeCell("a \\| b"), "a \\| b");
  assert.equal(escapeCell("a | b"), "a \\| b");
  // an odd run escapes the pipe, an even run does not
  assert.deepEqual(rowCells("| a \\| b | c |").map((c) => c.text), ["a \\| b", "c"]);
  assert.deepEqual(rowCells("| a \\\\| b | c |").map((c) => c.text), ["a \\\\", "b", "c"]);
  const e = entry("P-3a-4.1-1.md", PLANNER().replace("We decide.", "x \\\\| y"));
  const row = renderDecisions({ legacyMarkdown: LEGACY_DECISIONS, decisions: [e] }).split("\n").find((l) => l.startsWith("| P-3a-4.1-1 "));
  assert.equal(rowCells(row).length, 5);
});

test("a list where a single value belongs is a finding", () => {
  const out = findings([entry("P-3a-4.1-1.md", PLANNER({ id: "[P-3a-4.1-1]" }))]);
  assert.ok(out.length >= 1);
  assert.match(out[0], /id.*single value/);
  assert.match(findings([entry("P-3a-4.1-1.md", PLANNER({ title: "[a, b]" }))])[0], /title.*single value/);
});

test("a section called __proto__ is reported, not dropped", () => {
  const { sections } = parseFrontmatter(`${PLANNER()}## __proto__\nsneaky\n`, "f.md");
  assert.ok(Object.keys(sections).includes("__proto__"));
  assert.match(findings([entry("P-3a-4.1-1.md", `${PLANNER()}## __proto__\nsneaky\n`)])[0], /unknown section __proto__/);
  assert.throws(() => parseFrontmatter("---\n__proto__: x\n---\n", "g.md"), /g\.md/);
});

// --- loading ----------------------------------------------------------------------------------------------------

test("loadEntries reads .md files in file name order and reports bad files instead of throwing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entries-"));
  try {
    fs.writeFileSync(path.join(dir, "README.md"), "# not an entry\n");
    fs.writeFileSync(path.join(dir, "P-b-1.md"), PLANNER({ id: "P-b-1", task: "b" }));
    fs.writeFileSync(path.join(dir, "P-a-1.md"), PLANNER({ id: "P-a-1", task: "a" }));
    fs.writeFileSync(path.join(dir, "bad.md"), "no frontmatter\n");
    fs.writeFileSync(path.join(dir, "notes.txt"), "stray\n");
    fs.mkdirSync(path.join(dir, "sub"));
    const list = loadEntries(dir);
    assert.deepEqual(list.map((e) => e.file), ["P-a-1.md", "P-b-1.md", "bad.md", "notes.txt", "sub"]);
    assert.equal(list[0].meta.id, "P-a-1");
    assert.match(list[2].error, /bad\.md/);
    assert.match(list[3].error, /\.md/);
    assert.match(list[4].error, /directory/);
    assert.deepEqual(loadEntries(path.join(dir, "missing")), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- templates --------------------------------------------------------------------------------------------------

test("every template parses and fails validation until it is filled in", () => {
  const kinds = [
    ["decision", "P-t-1", "decisions"],
    ["design", "P-t-1", "decisions"],
    ["owner", "D-t-1", "decisions"],
    ["issue", "K-t-1", "issues"],
  ];
  for (const [kind, id, dir] of kinds) {
    const text = templateFor(kind, { id, task: "t", date: "2026-12-20" });
    const e = entry(`${id}.md`, text);
    assert.equal(e.meta.id, id);
    const out = dir === "decisions" ? findings([e]) : findings([], [e]);
    assert.ok(out.length > 0 && out.every((f) => /<fill in>/.test(f)), `${kind}: ${out.join("\n")}`);
    const filled = dir === "decisions" ? findings([entry(`${id}.md`, text.replace(/<fill in>/g, "text").replace("asked_at: text", "asked_at: 3b"))]) : findings([], [entry(`${id}.md`, text.replace(/<fill in>/g, "text").replace("severity: text", "severity: low").replace("status: text", "status: open"))]);
    assert.deepEqual(filled, [], `${kind}: ${filled.join("\n")}`);
  }
  const ov = entry("K-4.md", templateFor("overlay", { id: "K-4", task: "t", date: "2026-12-20" }));
  assert.equal(ov.meta.overlay, "true");
});
