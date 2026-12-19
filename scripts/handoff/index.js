#!/usr/bin/env node
// The handoff CLI: decisions and issues as one file each (docs/handoff/decisions, docs/handoff/issues), the frozen
// legacy tables, and the generated tables. Node built-ins only (CI may run it before `npm ci`).
//
//   node scripts/handoff/index.js --out <dir>              write <dir>/DECISIONS.md and <dir>/KNOWN-ISSUES.md
//   node scripts/handoff/index.js --check [--against <ref>] validate the entries; no tracked generated files; with
//                                                            --against, the frozen tables are unchanged unless a
//                                                            commit of <ref>..HEAD has `Handoff-legacy-edit: <reason>`
//   node scripts/handoff/index.js --next                   the NEXT: line
//   node scripts/handoff/index.js new <decision|owner|design|issue|overlay> --task <task> [--id <legacy id>] [--date d]
//   node scripts/handoff/index.js convert --ref <ref> [--task <task>] [--date d]
//
// Exit codes: 0 ok, 1 findings or a refused action, 2 usage.
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, git, refExists, trailerValues, commitBodies, appendSummary } = require("../ci/lib");
const E = require("./entries");

const DIR = "docs/handoff";
const FILES = {
  decisions: `${DIR}/DECISIONS.md`,
  issues: `${DIR}/KNOWN-ISSUES.md`,
  decisionsDir: `${DIR}/decisions`,
  issuesDir: `${DIR}/issues`,
  generated: `${DIR}/generated`,
  status: `${DIR}/PHASE3-STATUS.md`,
};
// Tables that no longer change by editing: new entries are files. 3.0-10b adds PHASE3-STATUS.md.
const FROZEN = [FILES.decisions, FILES.issues];
const TRAILER = "Handoff-legacy-edit";

const USAGE = `usage:
  node scripts/handoff/index.js --out <dir>
  node scripts/handoff/index.js --check [--against <ref>]
  node scripts/handoff/index.js --next
  node scripts/handoff/index.js new <decision|owner|design|issue|overlay> --task <task> [--id <legacy id>] [--date YYYY-MM-DD]
  node scripts/handoff/index.js convert --ref <ref> [--task <task>] [--date YYYY-MM-DD]`;

const abs = (rel) => path.join(ROOT, rel);
const read = (rel) => fs.readFileSync(abs(rel), "utf8");
const today = () => new Date().toISOString().slice(0, 10);

class Usage extends Error {}

function load() {
  const decisionsMd = read(FILES.decisions);
  const issuesMd = read(FILES.issues);
  const legacy = {
    D: E.parseLegacyRows(decisionsMd, "D"),
    P: E.parseLegacyRows(decisionsMd, "P"),
    K: E.parseLegacyRows(issuesMd, "K"),
  };
  const decisions = E.loadEntries(abs(FILES.decisionsDir));
  const issues = E.loadEntries(abs(FILES.issuesDir));
  return { decisionsMd, issuesMd, legacy, decisions, issues, findings: E.validate({ legacy, decisions, issues }) };
}

// A flag's value from an argument list; removes both from the list.
function takeOption(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) throw new Usage(`${name} needs a value`);
  args.splice(i, 2);
  return value;
}

function noMoreArgs(args) {
  if (args.length) throw new Usage(`unexpected argument ${args[0]}`);
}

// ------------------------------------------------------------------------------------------------------------------
// --out

function cmdOut(outDir) {
  const all = load();
  const dir = path.resolve(ROOT, outDir);
  if (all.findings.length) {
    // never leave tables from an earlier run to be read as current: remove them and say why
    for (const name of ["DECISIONS.md", "KNOWN-ISSUES.md"]) fs.rmSync(path.join(dir, name), { force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "INVALID.txt"), `The decision and issue entries are invalid, so no tables were written:\n\n${all.findings.join("\n")}\n`);
    for (const f of all.findings) console.log(f);
    console.log(`handoff index: not written, ${all.findings.length} finding(s)`);
    return 1;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(path.join(dir, "INVALID.txt"), { force: true });
  fs.writeFileSync(path.join(dir, "DECISIONS.md"), E.renderDecisions({ legacyMarkdown: all.decisionsMd, decisions: all.decisions }));
  fs.writeFileSync(path.join(dir, "KNOWN-ISSUES.md"), E.renderIssues({ legacyMarkdown: all.issuesMd, issues: all.issues }));
  console.log(`handoff index: ${all.decisions.length} decisions, ${all.issues.length} issues -> ${outDir}`);
  return 0;
}

// ------------------------------------------------------------------------------------------------------------------
// --check

// Files the branch changed since the merge base with `ref`, renames counted as a delete and an add: renaming a frozen
// table must not hide it.
function changedSince(ref) {
  return git(["diff", "--name-only", "--no-renames", `${ref}...HEAD`]).split("\n").filter(Boolean);
}

function frozenFindings(ref) {
  if (!refExists(ref)) return [`cannot read the base ref '${ref}' (does it exist? CI needs fetch-depth: 0)`];
  const changed = changedSince(ref).filter((f) => FROZEN.includes(f));
  if (changed.length === 0) return [];
  // a reason is at least 10 characters (like the Gate-change trailer): "x" is no reason
  if (trailerValues(commitBodies(ref), TRAILER).some((v) => v.length >= 10)) return [];
  return changed.map(
    (f) =>
      `${f} is frozen: add docs/handoff/decisions|issues/<id>.md (npm run handoff:new) or an overlay; to move rows from an older branch run npm run handoff:convert -- --ref <branch>; a deliberate edit of the table needs a commit line "${TRAILER}: <reason of at least 10 characters>"`
  );
}

function trackedGenerated() {
  try {
    return git(["ls-files", "--", FILES.generated]).split("\n").filter(Boolean);
  } catch (err) {
    return null;
  }
}

function cmdCheck(against) {
  const found = [];
  try {
    found.push(...load().findings);
  } catch (err) {
    // a deleted or renamed legacy table is also reported by the freeze check below
    found.push(`cannot read the legacy tables or entries: ${err.message.split("\n")[0]}`);
  }
  const tracked = trackedGenerated();
  if (tracked === null) found.push("cannot list the tracked files (git ls-files failed)");
  else for (const f of tracked) found.push(`${f} is tracked: generated files are never committed (git rm --cached ${f})`);
  if (against !== undefined) found.push(...frozenFindings(against));
  const last = found.length ? `handoff check: FAIL (${found.length})` : "handoff check: OK";
  for (const f of found) console.log(f);
  console.log(last);
  appendSummary(`### Handoff entries\n\n${[...found.map((f) => `- ${f}`), `\`${last}\``].join("\n")}`);
  return found.length ? 1 : 0;
}

// ------------------------------------------------------------------------------------------------------------------
// --next

function cmdNext() {
  let text;
  try {
    text = read(FILES.status);
  } catch (err) {
    console.error(`${FILES.status} not found`);
    return 1;
  }
  const line = text.split("\n").find((l) => l.startsWith("NEXT:"));
  if (!line) {
    console.error(`no NEXT: line in ${FILES.status}`);
    return 1;
  }
  console.log(line);
  return 0;
}

// ------------------------------------------------------------------------------------------------------------------
// new

const KINDS = {
  decision: { dir: FILES.decisionsDir, prefix: "P" },
  design: { dir: FILES.decisionsDir, prefix: "P" },
  owner: { dir: FILES.decisionsDir, prefix: "D" },
  issue: { dir: FILES.issuesDir, prefix: "K" },
};

function takeTaskAndDate(args) {
  const task = takeOption(args, "--task");
  const date = takeOption(args, "--date") || today();
  if (!task) throw new Usage("--task <task> is required");
  if (!E.TASK_RE.test(task)) throw new Usage(`task ${JSON.stringify(task)} must be lower-case letters, digits, dots and hyphens (for example 3a-4.1)`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Usage(`date ${JSON.stringify(date)} must be YYYY-MM-DD`);
  return { task, date };
}

function existingIds(dir) {
  const ids = [];
  for (const e of E.loadEntries(abs(dir))) {
    ids.push(e.file.replace(/\.md$/, ""));
    if (e.meta && e.meta.id) ids.push(e.meta.id);
  }
  return ids;
}

function writeNew(rel, text) {
  fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
  fs.writeFileSync(abs(rel), text, { flag: "wx" });
}

function cmdNew(args) {
  const kind = args.shift();
  if (!kind || kind.startsWith("--")) throw new Usage("new needs a kind: decision, owner, design, issue or overlay");
  const id = takeOption(args, "--id");
  const { task, date } = takeTaskAndDate(args);
  noMoreArgs(args);
  if (kind === "overlay") {
    if (!id) throw new Usage("new overlay needs --id <legacy id>, for example K-4 or D1");
    const all = load();
    const prefix = id[0];
    const known = (all.legacy[prefix] || []).some((r) => r.id === id);
    if (!known || !["D", "P", "K"].includes(prefix)) {
      console.error(`overlay id ${id} is not in ${prefix === "K" ? "KNOWN-ISSUES.md" : "DECISIONS.md"}`);
      return 1;
    }
    const rel = `${prefix === "K" ? FILES.issuesDir : FILES.decisionsDir}/${id}.md`;
    try {
      writeNew(rel, E.templateFor("overlay", { id, task, date }));
    } catch (err) {
      console.error(`${rel} already exists: edit it instead`);
      return 1;
    }
    console.log(rel);
    return 0;
  }
  const spec = KINDS[kind];
  if (!spec) throw new Usage(`unknown kind ${kind}: use decision, owner, design, issue or overlay`);
  if (id) throw new Usage("--id is only for overlay");
  // The number is the next one of this task, counted from the files that exist (also files that do not parse).
  const newId = E.nextId(spec.prefix, task, existingIds(spec.dir));
  const rel = `${spec.dir}/${newId}.md`;
  writeNew(rel, E.templateFor(kind, { id: newId, task, date }));
  console.log(rel);
  return 0;
}

// ------------------------------------------------------------------------------------------------------------------
// convert

function show(ref, rel) {
  try {
    return git(["show", `${ref}:${rel}`]);
  } catch (err) {
    return null;
  }
}

const sameCells = (a, b) => a.length === b.length && a.every((c, i) => c === b[i]);

function titleOf(text) {
  const t = text.replace(/\\\|/g, "|").replace(/[*`\[\]]/g, "").replace(/\s+/g, " ").trim();
  if (t.length <= 70) return t || "converted row";
  return `${t.slice(0, 70).replace(/\s+\S*$/, "")}...`;
}

function head(fields) {
  return `---\n${fields.map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n`;
}

function parseDateCell(cell) {
  const m = /^(\d{4}-\d{2}-\d{2})(?: \(([^)]+)\))?$/.exec(cell);
  return m ? { date: m[1], task: m[2] || null } : null;
}

// Rows of a table's section that the legacy parser does not read (the design table has no ids).
function designRows(markdown) {
  const lines = markdown.split("\n");
  const h = lines.findIndex((l) => /^\| Date \| Decision \|/.test(l));
  if (h === -1) return [];
  const rows = [];
  for (let i = h + 2; i < lines.length && lines[i].startsWith("|"); i++) rows.push(lines[i]);
  return rows;
}

function trapSection(markdown) {
  const i = markdown.indexOf("## Design trap list");
  return i === -1 ? "" : markdown.slice(i);
}

function cmdConvert(args) {
  const ref = takeOption(args, "--ref");
  const taskOpt = takeOption(args, "--task");
  const dateOpt = takeOption(args, "--date");
  noMoreArgs(args);
  if (!ref) throw new Usage("convert needs --ref <branch or commit>");
  if (taskOpt !== undefined && !E.TASK_RE.test(taskOpt)) throw new Usage(`task ${JSON.stringify(taskOpt)} is not a task id`);
  const date = dateOpt || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Usage("--date must be YYYY-MM-DD");
  if (!refExists(ref)) {
    console.error(`cannot read '${ref}' (does it exist? try git fetch origin)`);
    return 1;
  }
  let base = "HEAD";
  try {
    base = git(["merge-base", ref, "HEAD"]).trim();
  } catch (err) {
    console.error(`WARN no merge base with ${ref}: comparing with the working tree's tables`);
  }
  // A ref that HEAD already contains has no changes of its own to compare: its tables ARE the base, every row looks
  // unchanged and nothing would be converted (the flow "merge master, take master's tables, convert" loses the rows).
  if (base === git(["rev-parse", "--verify", `${ref}^{commit}`]).trim()) {
    console.error(`${ref} is already in HEAD, so its rows cannot be told apart from the tables here: run convert from a new branch cut from origin/master (git switch -c <new-branch> origin/master), then npm run handoff:convert -- --ref ${ref} --task <task-id>`);
    return 1;
  }

  const here = load();
  const plan = []; // { rel, text, what }
  const errors = [];
  const warns = [];
  const usedIds = { P: existingIds(FILES.decisionsDir), D: existingIds(FILES.decisionsDir), K: existingIds(FILES.issuesDir) };
  const needTask = (what) => {
    if (taskOpt) return taskOpt;
    errors.push(`${what}: the row names no task, pass --task <task>`);
    return null;
  };

  const tables = [
    { rel: FILES.decisions, prefixes: ["D", "P"], dir: FILES.decisionsDir },
    { rel: FILES.issues, prefixes: ["K"], dir: FILES.issuesDir },
  ];
  for (const t of tables) {
    const branchMd = show(ref, t.rel);
    if (branchMd === null) continue;
    const baseMd = show(base, t.rel) || "";
    const hereMd = read(t.rel);
    for (const prefix of t.prefixes) {
      const mine = new Map(E.parseLegacyRows(hereMd, prefix).map((r) => [r.id, r]));
      const before = new Map(E.parseLegacyRows(baseMd, prefix).map((r) => [r.id, r]));
      for (const row of E.parseLegacyRows(branchMd, prefix)) {
        const was = before.get(row.id);
        if (was && sameCells(was.cells, row.cells)) continue; // unchanged on the branch
        const now = mine.get(row.id);
        const c = row.cells;
        if (!was) {
          if (now) {
            if (!sameCells(now.cells, c)) errors.push(`${row.id} already exists in ${t.rel} here with other content: renumber the branch's row by hand (npm run handoff:new)`);
            continue; // the same row is already here
          }
          try {
            E.parseId(row.id);
          } catch (err) {
            errors.push(`${row.id}: ${err.message}`);
            continue;
          }
          const rel = `${t.dir}/${row.id}.md`;
          if (fs.existsSync(abs(rel))) {
            errors.push(`${rel} already exists`);
            continue;
          }
          if (prefix === "P") {
            if (c.length !== 5) {
              errors.push(`${row.id}: expected 5 cells, found ${c.length}`);
              continue;
            }
            const d = parseDateCell(c[1]);
            if (!d) {
              errors.push(`${row.id}: the date cell ${JSON.stringify(c[1])} is not "YYYY-MM-DD" or "YYYY-MM-DD (<task>)"`);
              continue;
            }
            const task = d.task || needTask(row.id);
            if (!task) continue;
            plan.push({
              rel,
              what: "new",
              text:
                head([["id", row.id], ["kind", "planner"], ["title", titleOf(c[2])], ["date", d.date], ["task", task], ["status", "decided"]]) +
                `## Decision\n${c[2]}\n\n## Why\n${c[3]}\n\n## Consequences\n${c[4]}\n`,
            });
          } else if (prefix === "D") {
            if (c.length !== 5) {
              errors.push(`${row.id}: expected 5 cells, found ${c.length}`);
              continue;
            }
            const task = needTask(row.id);
            if (!task) continue;
            plan.push({
              rel,
              what: "new",
              text:
                head([["id", row.id], ["kind", "owner"], ["title", titleOf(c[1])], ["date", date], ["task", task], ["status", c[4]], ["asked_at", c[3]]]) +
                `## Question\n${c[1]}\n\n## Default\n${c[2]}\n`,
            });
          } else {
            if (c.length !== 5) {
              errors.push(`${row.id}: expected 5 cells, found ${c.length}`);
              continue;
            }
            const task = needTask(row.id);
            if (!task) continue;
            plan.push({
              rel,
              what: "new",
              text:
                head([["id", row.id], ["title", titleOf(c[1])], ["date", date], ["task", task], ["where", c[2]], ["handled_by", c[3]], ["status", c[4]]]) +
                `## Issue\n${c[1]}\n`,
            });
          }
          continue;
        }
        // a row that exists on the base and changed on the branch: an overlay of the cells that changed, unless master
        // changed the same cell too
        if (!now) {
          warns.push(`${row.id} is not in ${t.rel} here any more: its change is not converted`);
          continue;
        }
        const rel = `${t.dir}/${row.id}.md`;
        if (fs.existsSync(abs(rel))) {
          errors.push(`${rel} already exists`);
          continue;
        }
        const fields = [];
        const notes = [];
        const columns = prefix === "D" ? ["id", "question", "default", "asked_at", "status"] : prefix === "K" ? ["id", "issue", "where", "handled_by", "status"] : ["id", "date", "decision", "why", "consequences"];
        const settable = prefix === "D" ? ["asked_at", "status"] : prefix === "K" ? ["where", "handled_by", "status"] : [];
        for (let i = 1; i < Math.max(c.length, was.cells.length); i++) {
          if ((c[i] || "") === (was.cells[i] || "")) continue;
          if ((now.cells[i] || "") !== (was.cells[i] || "")) {
            warns.push(`${row.id} ${columns[i]}: changed here and on the branch, the branch's change is not converted`);
            continue;
          }
          if (settable.includes(columns[i])) fields.push([columns[i], c[i] || ""]);
          else notes.push(`${columns[i]} changed on the branch to: ${c[i] || "(empty)"}`);
        }
        if (fields.length === 0 && notes.length === 0) continue;
        const task = needTask(row.id);
        if (!task) continue;
        plan.push({
          rel,
          what: "overlay",
          text: head([["id", row.id], ["overlay", "true"], ["date", date], ["task", task], ...fields]) + (notes.length ? `## Note\n${notes.join("; ")}\n` : ""),
        });
      }
    }
    if (t.rel === FILES.decisions) {
      const seenHere = new Set(designRows(hereMd));
      const seenBase = new Set(designRows(baseMd));
      for (const line of designRows(branchMd)) {
        if (seenBase.has(line) || seenHere.has(line)) continue;
        const c = E.rowCells(line).map((x) => x.text);
        const d = c.length === 4 ? parseDateCell(c[0]) : null;
        if (!d) {
          errors.push(`design row ${JSON.stringify(line.slice(0, 50))}: not "date | decision | why | consequences"`);
          continue;
        }
        const task = d.task || needTask(`design row ${d.date}`);
        if (!task) continue;
        const id = E.nextId("P", task, usedIds.P);
        usedIds.P.push(id);
        plan.push({
          rel: `${FILES.decisionsDir}/${id}.md`,
          what: "new (design row, now with an id)",
          text: head([["id", id], ["kind", "design"], ["title", titleOf(c[1])], ["date", d.date], ["task", task], ["status", "decided"]]) + `## Decision\n${c[1]}\n\n## Why\n${c[2]}\n\n## Consequences\n${c[3]}\n`,
        });
      }
    }
    if (t.rel === FILES.issues && trapSection(branchMd) !== trapSection(baseMd) && trapSection(branchMd) !== trapSection(hereMd)) {
      warns.push("the design trap list differs on the branch: its rows are not converted; record a trap as a K entry (npm run handoff:new issue)");
    }
  }

  for (const w of warns) console.log(`WARN ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(`handoff convert: nothing written, ${errors.length} problem(s)`);
    return 1;
  }
  for (const p of plan) {
    writeNew(p.rel, p.text);
    console.log(`${p.rel} (${p.what})`);
  }
  console.log(`handoff convert: ${plan.length} file(s) written; run npm run handoff:check and review them (titles are taken from the row text)`);
  return 0;
}

// ------------------------------------------------------------------------------------------------------------------

function main(argv) {
  const args = [...argv];
  if (args.length === 0) throw new Usage("no command");
  if (args[0] === "new") return cmdNew(args.slice(1));
  if (args[0] === "convert") return cmdConvert(args.slice(1));
  const out = takeOption(args, "--out");
  if (out !== undefined) {
    noMoreArgs(args);
    return cmdOut(out);
  }
  const against = takeOption(args, "--against");
  const ci = args.indexOf("--check");
  if (ci !== -1) {
    args.splice(ci, 1);
    noMoreArgs(args);
    return cmdCheck(against);
  }
  if (against !== undefined) throw new Usage("--against goes with --check");
  const ni = args.indexOf("--next");
  if (ni !== -1) {
    args.splice(ni, 1);
    noMoreArgs(args);
    return cmdNext();
  }
  throw new Usage(`unknown argument ${args[0]}`);
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    if (err instanceof Usage) {
      console.error(`${err.message}\n${USAGE}`);
      process.exitCode = 2;
    } else {
      console.error(err && err.stack ? err.stack : String(err));
      process.exitCode = 1;
    }
  }
}

module.exports = { main, FROZEN, TRAILER };
