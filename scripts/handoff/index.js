#!/usr/bin/env node
// The handoff CLI: decisions, issues and task status as one file each (docs/handoff/decisions, issues, status), the
// frozen legacy tables, and the generated tables. Node built-ins only (CI may run it before `npm ci`).
//
//   node scripts/handoff/index.js --out <dir>              write <dir>/DECISIONS.md, KNOWN-ISSUES.md, PHASE3-STATUS.md
//   node scripts/handoff/index.js --check [--against <ref>] validate the files; no tracked generated files; with
//                                                            --against, the frozen tables are unchanged unless a
//                                                            commit of <ref>..HEAD has `Handoff-legacy-edit: <reason>`
//   node scripts/handoff/index.js --next                   the NEXT: line, computed from the status files
//   node scripts/handoff/index.js new <decision|owner|design|issue|overlay> --task <task> [--id <legacy id>] [--date d]
//   node scripts/handoff/index.js convert --ref <ref> [--task <task>] [--date d]
//   node scripts/handoff/index.js convert --status-from <file>   one status file per row of a legacy status table
//
// Exit codes: 0 ok, 1 findings or a refused action, 2 usage.
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, git, refExists, trailerValues, commitBodies, appendSummary } = require("../ci/lib");
const E = require("./entries");
const S = require("./status");

const DIR = "docs/handoff";
const FILES = {
  decisions: `${DIR}/DECISIONS.md`,
  issues: `${DIR}/KNOWN-ISSUES.md`,
  decisionsDir: `${DIR}/decisions`,
  issuesDir: `${DIR}/issues`,
  generated: `${DIR}/generated`,
  status: `${DIR}/PHASE3-STATUS.md`,
  statusDir: `${DIR}/status`,
  statusReadme: `${DIR}/status/README.md`,
  ownerSummary: `${DIR}/OWNER-SUMMARY.md`,
};
// Tables that no longer change by editing: new entries are files.
const FROZEN = [FILES.decisions, FILES.issues, FILES.status, FILES.ownerSummary];
const GENERATED = ["DECISIONS.md", "KNOWN-ISSUES.md", "PHASE3-STATUS.md"];
const TRAILER = "Handoff-legacy-edit";

const USAGE = `usage:
  node scripts/handoff/index.js --out <dir>
  node scripts/handoff/index.js --check [--against <ref>]
  node scripts/handoff/index.js --next
  node scripts/handoff/index.js new <decision|owner|design|issue|overlay> --task <task> [--id <legacy id>] [--date YYYY-MM-DD]
  node scripts/handoff/index.js convert --ref <ref> [--task <task>] [--date YYYY-MM-DD]
  node scripts/handoff/index.js convert --status-from <file>`;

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
  const status = loadStatus();
  return { decisionsMd, issuesMd, legacy, decisions, issues, ...status, findings: [...E.validate({ legacy, decisions, issues }), ...status.statusFindings] };
}

const readOptional = (rel) => (fs.existsSync(abs(rel)) ? read(rel) : null);

// The status files and what the generated table needs besides them: the header block and the frozen owner summary.
function loadStatus() {
  const entries = S.loadStatus(abs(FILES.statusDir));
  if (entries.length === 0) return { status: [], header: null, summary: null, statusFindings: [] };
  const header = S.readHeader(readOptional(FILES.statusReadme) || "");
  const summary = readOptional(FILES.ownerSummary);
  const statusFindings = S.validateStatus(entries, mergeProof());
  if (header === null) statusFindings.push("status/README.md: no <!-- generated-header --> ... <!-- /generated-header --> block (the generated table prints it)");
  if (summary === null) statusFindings.push(`${FILES.ownerSummary} is missing (the generated table's owner decisions)`);
  return { status: entries, header, summary, statusFindings };
}

// What proves that a task is merged: the pull request merges on the first-parent line of origin/master (of HEAD when
// there is no remote), and whether a commit is part of it. Without them nothing is shown as merged.
let proof = null;
function mergeProof() {
  if (proof) return proof;
  const ref = refExists("origin/master") ? "origin/master" : "HEAD";
  let merged = new Map();
  try {
    if (git(["rev-parse", "--is-shallow-repository"]).trim() === "true") {
      console.error("WARN shallow clone: merged pull requests and merged shas may not be found (git fetch --unshallow)");
    }
    merged = S.mergedPrs(git(["log", ref, "--first-parent", "--merges", "--format=%H%x09%s"]));
  } catch (err) {
    console.error(`WARN cannot read the merge commits of ${ref}: merged tasks are not derived`);
  }
  const onMaster = (sha) => {
    try {
      git(["merge-base", "--is-ancestor", sha, ref]);
      return true;
    } catch (err) {
      return false;
    }
  };
  proof = { merged, onMaster };
  return proof;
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
    for (const name of GENERATED) fs.rmSync(path.join(dir, name), { force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "INVALID.txt"), `The decision, issue or status files are invalid, so no tables were written:\n\n${all.findings.join("\n")}\n`);
    for (const f of all.findings) console.log(f);
    console.log(`handoff index: not written, ${all.findings.length} finding(s)`);
    return 1;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(path.join(dir, "INVALID.txt"), { force: true });
  fs.writeFileSync(path.join(dir, "DECISIONS.md"), E.renderDecisions({ legacyMarkdown: all.decisionsMd, decisions: all.decisions }));
  fs.writeFileSync(path.join(dir, "KNOWN-ISSUES.md"), E.renderIssues({ legacyMarkdown: all.issuesMd, issues: all.issues }));
  console.log(`handoff index: ${all.decisions.length} decisions, ${all.issues.length} issues -> ${outDir}`);
  fs.rmSync(path.join(dir, "PHASE3-STATUS.md"), { force: true });
  if (all.status.length) {
    const ownerSection = S.renderOwner({ summary: all.summary, legacyD: all.legacy.D, decisions: all.decisions });
    fs.writeFileSync(path.join(dir, "PHASE3-STATUS.md"), S.renderStatus({ header: all.header, entries: all.status, merged: mergeProof().merged, ownerSection }));
    console.log(`handoff index: ${all.status.length} task status files -> ${outDir}/PHASE3-STATUS.md`);
  }
  return 0;
}

// ------------------------------------------------------------------------------------------------------------------
// --check

// Files the branch changed since the merge base with `ref`, renames counted as a delete and an add: renaming a frozen
// table must not hide it.
function changedSince(ref) {
  return git(["diff", "--name-only", "--no-renames", `${ref}...HEAD`]).split("\n").filter(Boolean);
}

// Status files the branch removed since the merge base with `ref` (a rename removes the old name).
function deletedStatusFiles(ref) {
  return git(["diff", "--name-only", "--no-renames", "--diff-filter=D", `${ref}...HEAD`, "--", `${FILES.statusDir}/`])
    .split("\n")
    .filter((f) => f && f !== FILES.statusReadme && !path.basename(f).startsWith("."));
}

function frozenFindings(ref) {
  if (!refExists(ref)) return [`cannot read the base ref '${ref}' (does it exist? CI needs fetch-depth: 0)`];
  const changed = changedSince(ref).filter((f) => FROZEN.includes(f));
  const deleted = deletedStatusFiles(ref);
  if (changed.length === 0 && deleted.length === 0) return [];
  // a reason is at least 10 characters (like the Gate-change trailer): "x" is no reason
  if (trailerValues(commitBodies(ref), TRAILER).some((v) => v.length >= 10)) return [];
  const instead = {
    [FILES.status]: "the table is generated; edit your task's docs/handoff/status/<task>.md",
    [FILES.ownerSummary]: "answer or change an owner decision with an overlay (npm run handoff:new -- overlay --id D<n> --task <task>)",
  };
  return [
    ...changed.map(
      (f) =>
        `${f} is frozen: ${instead[f] || "add docs/handoff/decisions|issues/<id>.md (npm run handoff:new) or an overlay"}; to move rows from an older branch run npm run handoff:convert -- --ref <branch>; a deliberate edit of the table needs a commit line "${TRAILER}: <reason of at least 10 characters>"`
    ),
    ...deleted.map(
      (f) => `${f} was deleted or renamed: a task keeps its status file. If the task was really dropped or renamed, a commit needs a line "${TRAILER}: <reason of at least 10 characters>"`
    ),
  ];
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
    const all = load();
    found.push(...all.findings);
    if (all.status.length === 0) found.push(`no status files in ${FILES.statusDir}/ (one file per task)`);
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
  const { status } = loadStatus();
  if (status.length === 0) {
    console.error(`no status files in ${FILES.statusDir}/`);
    return 1;
  }
  const found = S.validateStatus(status, mergeProof());
  if (found.length) {
    for (const f of found) console.error(f);
    return 1;
  }
  console.log(S.nextLine(status, mergeProof().merged));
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

// The first line where two texts differ (1-based), for the message of a refused conversion.
function firstDifference(a, b) {
  const x = a.split("\n");
  const y = b.split("\n");
  let i = 0;
  while (i < Math.max(x.length, y.length) && x[i] === y[i]) i++;
  return `line ${i + 1}: ${JSON.stringify((x[i] || "").slice(0, 80))}`;
}

// The one-time conversion: one status file per row of the legacy table, plus its owner section as the frozen summary.
// Nothing is written unless the table rendered from those files is the old file byte for byte.
function cmdConvertStatus(file) {
  const text = fs.readFileSync(path.resolve(ROOT, file), "utf8");
  const fail = (problems) => {
    for (const p of problems) console.error(p);
    console.error(`handoff convert: nothing written, ${problems.length} problem(s)`);
    return 1;
  };
  const parts = S.legacyParts(text);
  if (parts.next === null || parts.ownerSection === null) return fail([`${file} is not the legacy status table (title, NEXT: line, header, stage tables, owner decisions)`]);
  let files;
  try {
    files = S.statusFromLegacy(text).map((e) => ({ rel: `${FILES.statusDir}/${e.task}.md`, name: `${e.task}.md`, text: S.serializeStatus(e) }));
  } catch (err) {
    return fail([err.message]);
  }
  if (files.length === 0) return fail([`${file} has no stage table`]);
  const back = files.map((f) => ({ file: f.name, ...S.parseStatus(f.text, f.name) }));
  const invalid = S.validateStatus(back, mergeProof());
  if (invalid.length) return fail(invalid);
  const rendered = S.renderStatus({ header: parts.header, next: parts.next, entries: back, merged: new Map(), ownerSection: parts.ownerSection });
  if (rendered !== text) return fail([`the round trip differs at ${firstDifference(text, rendered)}`]);
  const taken = files.filter((f) => fs.existsSync(abs(f.rel))).map((f) => `${f.rel} already exists`);
  const summary = readOptional(FILES.ownerSummary);
  if (summary !== null && summary !== parts.ownerSection) taken.push(`${FILES.ownerSummary} already exists with other content`);
  if (taken.length) return fail(taken);
  for (const f of files) writeNew(f.rel, f.text);
  if (summary === null) writeNew(FILES.ownerSummary, parts.ownerSection);
  console.log(`handoff convert: ${files.length} status files and ${FILES.ownerSummary} written; the generated table equals ${file} byte for byte`);
  return 0;
}

// An overlay file from the fields and notes collected for it.
const overlayText = ({ id, date, task, fields, notes }) =>
  head([["id", id], ["overlay", "true"], ["date", date], ["task", task], ...fields]) + (notes.length ? `## Note\n${notes.join("; ")}\n` : "");

// Rows of the old status table that the branch changed: a new task gets a status file, a changed cell changes the
// task's file unless master changed the same field. Owner rows become overlays of their D decision.
function convertStatus({ branchMd, baseMd, here, date, plan, overlays, errors, warns, needTask }) {
  const branchRows = S.legacyRows(branchMd);
  if (branchRows.length === 0) {
    warns.push(`${FILES.status} differs on the branch but has no tables: nothing is converted from it`);
    return;
  }
  const branch = S.legacyParts(branchMd);
  const before = S.legacyParts(baseMd);
  if (branch.next !== before.next) warns.push("the NEXT: line is computed now: the branch's line is not converted");
  const prose = (md) => md.split("\n").filter((l) => !l.startsWith("|") && !l.startsWith("NEXT:")).join("\n");
  if (baseMd && prose(branchMd) !== prose(baseMd)) warns.push(`text outside the tables of ${FILES.status} differs on the branch: not converted`);

  const was = new Map(S.legacyRows(baseMd).map((r) => [r.task, r]));
  const current = new Map(here.status.filter((e) => !e.error).map((e) => [e.task, e]));
  const ids = branchRows.map((r) => r.task);
  const stages = [...new Set(branchRows.map((r) => r.stage))];
  for (const task of was.keys()) if (!ids.includes(task)) warns.push(`${task}: its row was removed on the branch, the status file stays`);

  let previous = null; // { stage, order } of the row above, for the place of a new task
  for (const row of branchRows) {
    const cols = S.stageOf(row.stage).cols;
    const old = was.get(row.task);
    const mine = current.get(row.task);
    const above = previous && previous.stage === row.stage ? previous.order : 0;
    previous = { stage: row.stage, order: mine ? mine.order : above + 1 };
    if (old && cols.every((k) => (old.cells[k] || "") === row.cells[k])) continue; // unchanged on the branch
    const rel = `${FILES.statusDir}/${row.task}.md`;
    const shown = (e, k) => E.escapeCell(S.cell(k, e, { state: e.state, merged: e.merged }));
    try {
      if (!old) {
        if (mine) {
          if (cols.some((k) => shown(mine, k) !== row.cells[k])) errors.push(`${rel} already exists with other content: edit it by hand`);
          continue;
        }
        if (!E.TASK_RE.test(row.task)) throw new Error(`${JSON.stringify(row.task)} is not a task id`);
        const e = S.entryFromRow(row, { order: above + 1, ids, stages });
        plan.push({ rel, what: "new", text: S.serializeStatus(e) });
        continue;
      }
      if (!mine) {
        warns.push(`${row.task} has no status file here any more: its change is not converted`);
        continue;
      }
      if (old.stage !== row.stage) {
        warns.push(`${row.task}: moved to another stage on the branch: not converted, edit ${rel}`);
        continue;
      }
      if (row.count !== cols.length) throw new Error(`task ${row.task} (line ${row.line}): expected ${cols.length} cells, found ${row.count}`);
      let e = mine;
      for (const k of cols) {
        if (k === "task" || row.cells[k] === (old.cells[k] || "") || shown(mine, k) === row.cells[k]) continue;
        if (shown(mine, k) !== (old.cells[k] || "")) {
          warns.push(`${row.task} ${S.LABELS[k]}: changed here and on the branch, the branch's change is not converted`);
          continue;
        }
        e = { ...e, ...S.fieldsOfCell(row, k, ids, stages) };
      }
      if (e !== mine) plan.push({ rel, what: "updated", overwrite: true, text: S.serializeStatus(e) });
    } catch (err) {
      errors.push(err.message);
    }
  }

  const ownerRows = (parts) => new Map(E.parseLegacyRows(parts.ownerSection || "", "D").map((r) => [r.id, r]));
  const oldOwner = ownerRows(before);
  for (const [id, row] of ownerRows(branch)) {
    const old = oldOwner.get(id);
    if (old && sameCells(old.cells, row.cells)) continue;
    const rel = `${FILES.decisionsDir}/${id}.md`;
    if (!old) {
      if (!plan.some((p) => p.rel === rel)) warns.push(`${id}: a new owner row in the status table is not converted: record it with npm run handoff:new -- owner`);
      continue;
    }
    const changed = (i) => (row.cells[i] || "") !== (old.cells[i] || "");
    const fields = [];
    if (changed(3)) fields.push(["status", row.cells[3] || ""]);
    if (changed(2)) fields.push(["asked_at", row.cells[2] || ""]);
    const notes = changed(1) ? [`default changed on the branch to: ${row.cells[1] || "(empty)"}`] : [];
    let overlay = overlays.get(rel);
    if (!overlay) {
      if (fs.existsSync(abs(rel))) {
        errors.push(`${rel} already exists`);
        continue;
      }
      const task = needTask(id);
      if (!task) continue;
      overlay = { id, date, task, fields: [], notes: [] };
      overlays.set(rel, overlay);
    }
    for (const [key, value] of fields) {
      const set = overlay.fields.find((f) => f[0] === key);
      if (!set) overlay.fields.push([key, value]);
      else if (set[1] !== value) warns.push(`${id} ${key}: the status table has another text; the DECISIONS.md value is kept`);
    }
    overlay.notes.push(...notes);
  }
}

function cmdConvert(args) {
  const statusFrom = takeOption(args, "--status-from");
  if (statusFrom !== undefined) {
    noMoreArgs(args);
    return cmdConvertStatus(statusFrom);
  }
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
  const plan = []; // { rel, text, what, overwrite? }
  const overlays = new Map(); // rel -> { id, date, task, fields, notes }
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
        overlays.set(rel, { id: row.id, date, task, fields, notes });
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

  const branchStatus = show(ref, FILES.status);
  const baseStatus = show(base, FILES.status) || "";
  if (branchStatus !== null && branchStatus !== baseStatus) {
    convertStatus({ branchMd: branchStatus, baseMd: baseStatus, here, date, plan, overlays, errors, warns, needTask });
  }
  for (const [rel, overlay] of overlays) plan.push({ rel, what: "overlay", text: overlayText(overlay) });

  for (const w of warns) console.log(`WARN ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(`handoff convert: nothing written, ${errors.length} problem(s)`);
    return 1;
  }
  for (const p of plan) {
    if (p.overwrite) fs.writeFileSync(abs(p.rel), p.text);
    else writeNew(p.rel, p.text);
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
