// Task status as one Markdown file each (docs/handoff/status/<task>.md). The table that PHASE3-STATUS.md held is
// generated from the files; a task is shown `merged` when the merge commit of its pull request is on master, and the
// `NEXT:` line is computed. Pure functions (plus loadStatus, which reads a directory); CommonJS, Node built-ins only.
// The CLI is scripts/handoff/index.js. Format: docs/handoff/status/README.md.
const fs = require("node:fs");
const path = require("node:path");
const E = require("./entries");

const STATES = ["todo", "planning", "in-progress", "in-review", "merged", "released", "blocked"];
const DONE = ["merged", "released"];
const SHA_LENGTH = 8;
// The owner of this fork: its pull request merges read "Merge pull request #<n> from <owner>/<branch>". The history also
// holds the upstream repository's merges, with the same numbers.
const MERGE_OWNER = "sourav-dhar";

// The sections of the generated table, in order. `cols` are the field keys of a stage's columns.
const WIDE = ["task", "title", "inv", "depends", "state", "branch", "pr", "merged", "released", "notes"];
const NARROW = WIDE.filter((c) => c !== "inv");
const STAGES = [
  { id: "planning", heading: "## Planning", cols: NARROW.filter((c) => c !== "depends") },
  { id: "3.0", heading: "## Stage 3.0: pipeline (`stage-3.0-pipeline.md`)", cols: NARROW },
  {
    id: "3a",
    heading: "## Stage 3a: shell, profile, shared pieces (`stage-3a.md`)",
    cols: WIDE,
    footer: "Parallel waves and the conflict map: `tasks/3a-overview.md`. The 11 cards ship as 21 PRs (P-102); a part longer than about 60 agent minutes splits at its task boundary.",
  },
  { id: "3b", heading: "## Stage 3b: projects (`stage-3b.md`)", cols: WIDE },
  { id: "3c", heading: "## Stage 3c: workspaces, organisation, admin (`stage-3c.md`)", cols: WIDE },
  { id: "3d", heading: "## Stage 3d: datasets, analytics, transliteration (`stage-3d.md`)", cols: WIDE },
];
const LABELS = {
  task: "Task",
  title: "Title",
  inv: "Inv.",
  depends: "Depends on",
  state: "State",
  branch: "Branch",
  pr: "PR",
  merged: "Merged sha",
  released: "Released tag",
  notes: "Notes",
};
const stageOf = (id) => STAGES.find((s) => s.id === id);

// Frontmatter fields of a status file, in the order they are written.
const FIELDS = ["task", "title", "stage", "order", "inv", "depends", "depends_note", "state", "branch", "pr", "merged", "released", "repo"];

// ---------------------------------------------------------------------------------------------------------------
// files

const asText = (v) => (Array.isArray(v) ? v.join(", ") : v === undefined ? "" : v);
const asNumber = (v) => (v === undefined || v === "" ? null : /^[1-9][0-9]*$/.test(v) ? Number(v) : NaN);

function fromParsed({ meta, body }) {
  return {
    task: asText(meta.task),
    title: asText(meta.title),
    stage: asText(meta.stage),
    order: asNumber(meta.order) === null ? NaN : asNumber(meta.order),
    inv: asText(meta.inv),
    depends: Array.isArray(meta.depends) ? meta.depends : [],
    depends_note: asText(meta.depends_note),
    state: asText(meta.state),
    branch: asText(meta.branch),
    pr: asNumber(meta.pr),
    merged: asText(meta.merged),
    released: asText(meta.released),
    repo: asText(meta.repo) || "frontend",
    notes: body,
  };
}

// One status file -> the entry. Throws Error("<file>: ...") on a bad frontmatter.
function parseStatus(text, file) {
  return fromParsed(E.parseFrontmatter(text, file));
}

function serializeStatus(e) {
  const value = {
    ...e,
    depends: `[${e.depends.join(", ")}]`,
    // the display text is only kept when it says more than the list
    depends_note: e.depends_note === e.depends.join(", ") ? "" : e.depends_note,
    pr: e.pr === null ? "" : String(e.pr),
    order: String(e.order),
  };
  const lines = FIELDS.filter((k) => !(k === "depends_note" && value[k] === "") && !(k === "inv" && value[k] === "")).map(
    (k) => (value[k] === "" ? `${k}:` : `${k}: ${value[k]}`)
  );
  return `---\n${lines.join("\n")}\n---\n${e.notes ? `${e.notes}\n` : ""}`;
}

// The status files of a directory, sorted by name. A file that does not parse carries `error`; README.md is not one.
function loadStatus(dir) {
  let names;
  try {
    // dotfiles (.DS_Store, editor swap files) are not status files
    names = fs.readdirSync(dir).filter((n) => n !== "README.md" && !n.startsWith(".")).sort();
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return names.map((file) => {
    const full = path.join(dir, file);
    if (fs.statSync(full).isDirectory() || !file.endsWith(".md")) return { file, error: `${file}: not a status file (status files are <task>.md)` };
    try {
      const parsed = E.parseFrontmatter(fs.readFileSync(full, "utf8"), file);
      return { file, meta: parsed.meta, ...fromParsed(parsed) };
    } catch (err) {
      return { file, error: err.message };
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// validation

// Is there a merge of this entry's pull request and branch? (Only this repository's merges can be looked up.)
const mergeOf = (e, merged) => e.repo === "frontend" && e.pr !== null && (merged.get(e.pr) || []).find((m) => m.branch === e.branch);

// The first dependency cycle as [a, b, ..., a], or null. A stage name stands for all of its tasks.
function findCycle(entries) {
  const deps = new Map();
  for (const e of entries) {
    const next = e.depends.filter((d) => d !== e.task && d !== e.stage);
    deps.set(e.task, next.flatMap((d) => (stageOf(d) ? entries.filter((x) => x.stage === d).map((x) => x.task) : [d])));
  }
  const done = new Set();
  const trail = [];
  const visit = (task) => {
    if (trail.includes(task)) return [...trail.slice(trail.indexOf(task)), task];
    if (done.has(task) || !deps.has(task)) return null;
    trail.push(task);
    for (const d of deps.get(task)) {
      const cycle = visit(d);
      if (cycle) return cycle;
    }
    trail.pop();
    done.add(task);
    return null;
  };
  for (const e of entries) {
    const cycle = visit(e.task);
    if (cycle) return cycle;
  }
  return null;
}

// Findings (strings, empty when valid) for loadStatus results. `merged` is the mergedPrs map and `onMaster(sha)` says
// whether a commit is part of master: a claim that a task is merged or released must be proven by one of them. Without
// them such a claim fails.
function validateStatus(entries, { merged = new Map(), onMaster = () => false } = {}) {
  const found = [];
  const good = entries.filter((e) => !e.error);
  const tasks = new Set(good.map((e) => e.task));
  const stages = new Set(good.map((e) => e.stage));
  const seen = new Map();
  const prs = new Map();

  for (const e of entries) {
    const at = `status/${e.file}`;
    const add = (msg) => found.push(`${at}: ${msg}`);
    if (e.error) {
      add(e.error.startsWith(`${e.file}: `) ? e.error.slice(e.file.length + 2) : e.error);
      continue;
    }
    const meta = e.meta || {};
    for (const k of Object.keys(meta)) {
      if (!FIELDS.includes(k)) add(`unknown field ${k}`);
      else if (k !== "depends" && Array.isArray(meta[k])) add(`${k} must be a single value, not a list`);
    }
    if (e.meta && meta.depends === undefined) add("missing depends line (depends: [] when the task depends on nothing)");
    else if (meta.depends !== undefined && !Array.isArray(meta.depends)) add("depends must be a list, for example [3a-1.1] or []");
    if (e.file !== `${e.task}.md`) add(`file name must equal the task (${e.task}.md)`);
    for (const k of ["task", "title", "state", "stage"]) if (!e[k]) add(`${k} is empty`);
    const placeholders = FIELDS.concat("notes").filter((k) => String(e[k]).includes(E.PLACEHOLDER));
    if (placeholders.length) add(`unfinished template: ${E.PLACEHOLDER} in ${placeholders.join(", ")}`);

    if (e.task && !E.TASK_RE.test(e.task)) add(`task ${JSON.stringify(e.task)} must be lower-case letters, digits, dots and hyphens`);
    if (e.task) {
      if (seen.has(e.task)) add(`duplicate task ${e.task} (also ${seen.get(e.task)})`);
      else seen.set(e.task, at);
    }
    if (e.state && !STATES.includes(e.state)) add(`state ${JSON.stringify(e.state)} must be one of ${STATES.join(", ")}`);
    if (e.stage && !stageOf(e.stage)) add(`stage ${JSON.stringify(e.stage)} must be one of ${STAGES.map((s) => s.id).join(", ")}`);
    if (!Number.isInteger(e.order) || e.order < 1) add("order must be a positive number (the row's place within its stage)");
    if (Number.isNaN(e.pr)) add("pr must be the pull request number (digits only), or empty");
    else if (e.pr !== null && !e.branch) add("a pr needs the branch: the merge is found by both");
    if (e.branch && !/^[^\s`|]+$/.test(e.branch)) add(`branch ${JSON.stringify(e.branch)} must be a bare branch name`);
    if (e.merged && !/^[0-9a-f]{7,40}$/.test(e.merged)) add(`merged ${JSON.stringify(e.merged)} must be a commit sha, or empty`);
    if (e.repo !== "frontend" && e.repo !== "backend") add(`repo ${JSON.stringify(e.repo)} must be frontend or backend`);
    if (e.repo === "frontend" && e.pr !== null && !Number.isNaN(e.pr)) {
      if (prs.has(e.pr)) add(`pr #${e.pr} is also in ${prs.get(e.pr)}: a pull request belongs to one task`);
      else prs.set(e.pr, at);
    }
    // a merged or released task unblocks its dependants, so the claim must be provable
    const claim = e.state === "merged" || e.state === "released";
    if (e.repo === "backend") {
      if (claim && !e.merged) add(`state ${e.state} needs the merged sha (a merge of the backend repository cannot be looked up here)`);
    } else {
      if (/^[0-9a-f]{7,40}$/.test(e.merged) && !onMaster(e.merged)) add(`merged ${e.merged} is not a commit of master`);
      if (claim && !e.merged && !mergeOf(e, merged)) {
        add(`state ${e.state} is not proven: master has no merge of its pr and branch, and no merged sha of master is given`);
      }
    }
    for (const d of e.depends) {
      if (d === e.task) add("a task cannot depend on itself");
      else if (d === e.stage) add(`depends on its own stage ${d}: it could never be ready`);
      else if (!tasks.has(d) && !(stageOf(d) && stages.has(d))) add(`depends on ${d}, which is not a task or a stage with tasks`);
    }
  }
  const cycle = findCycle(good);
  if (cycle) found.push(`status/${good.find((e) => e.task === cycle[0]).file}: dependency cycle: ${cycle.join(" -> ")}`);
  return found;
}

// ---------------------------------------------------------------------------------------------------------------
// merged state

// `git log --first-parent --merges --format=%H%x09%s` of master -> Map<pull request number, [{ sha, branch }]>. Only
// this fork's merges count (not the upstream repository's, not a revert's subject); effective() picks by branch.
function mergedPrs(logText) {
  const map = new Map();
  for (const line of String(logText).split("\n")) {
    const m = /^([0-9a-f]+)\tMerge pull request #([0-9]+) from ([^/\s]+)\/(\S+)\s*$/.exec(line);
    if (!m || m[3] !== MERGE_OWNER) continue;
    const pr = Number(m[2]);
    if (!map.has(pr)) map.set(pr, []);
    map.get(pr).push({ sha: m[1].slice(0, SHA_LENGTH), branch: m[4] });
  }
  return map;
}

// What the table shows for an entry's state and merged sha. Only this repository's pull requests can be derived.
// `blocked` is set by hand and wins: a merged pull request (a reverted one, one part of several) does not lift it.
function effective(e, merged) {
  const hit = e.state !== "blocked" && mergeOf(e, merged);
  if (!hit) return { state: e.state, merged: e.merged };
  if (e.state === "released") return { state: "released", merged: e.merged || hit.sha };
  return { state: "merged", merged: hit.sha };
}

// ---------------------------------------------------------------------------------------------------------------
// order and NEXT:

const stageIndex = (id) => STAGES.findIndex((s) => s.id === id);

function tableOrder(a, b) {
  return stageIndex(a.stage) - stageIndex(b.stage) || a.order - b.order || (a.task < b.task ? -1 : a.task > b.task ? 1 : 0);
}

function nextLine(entries, merged) {
  const sorted = [...entries].sort(tableOrder);
  const state = new Map(sorted.map((e) => [e.task, effective(e, merged).state]));
  const done = (dep) => {
    if (state.has(dep)) return DONE.includes(state.get(dep));
    const stage = sorted.filter((e) => e.stage === dep);
    return stage.length > 0 && stage.every((e) => DONE.includes(state.get(e.task)));
  };
  const groups = { ready: [], review: [], progress: [], blocked: [] };
  for (const e of sorted) {
    const s = state.get(e.task);
    if (s === "todo" && e.depends.every(done)) groups.ready.push(e.task);
    else if (s === "in-review") groups.review.push(e.pr ? `${e.task} (#${e.pr})` : e.task);
    else if (s === "planning" || s === "in-progress") groups.progress.push(e.task);
    else if (s === "blocked") groups.blocked.push(e.task);
  }
  const list = (items) => items.join(", ") || "-";
  return `NEXT: ready: ${list(groups.ready)} | in review: ${list(groups.review)} | in progress: ${list(groups.progress)} | blocked: ${list(groups.blocked)}`;
}

// ---------------------------------------------------------------------------------------------------------------
// rendering

// The text of one cell. `state` is what effective() returned.
function cell(key, e, state) {
  switch (key) {
    case "depends":
      return e.depends_note || e.depends.join(", ");
    case "state":
      return state.state;
    case "branch":
      return e.branch ? `\`${e.branch}\`${e.repo === "backend" ? " (backend)" : ""}` : "";
    case "pr":
      return e.pr === null ? "" : `#${e.pr}`;
    case "merged":
      return state.merged ? `\`${state.merged}\`` : "";
    default:
      return String(e[key]);
  }
}

// An empty cell is one space between the pipes, as the legacy tables write it.
const tableRow = (cells) => `|${cells.map((c) => (c === "" ? " " : ` ${c} `)).join("|")}|`;

function renderStage(stage, entries, merged) {
  const rows = [...entries].sort(tableOrder).map((e) => {
    const state = effective(e, merged);
    return tableRow(stage.cols.map((k) => E.escapeCell(cell(k, e, state))));
  });
  const table = [tableRow(stage.cols.map((k) => LABELS[k])), `|${stage.cols.map(() => "---").join("|")}|`, ...rows].join("\n");
  return `${stage.heading}\n\n${table}${stage.footer ? `\n\n${stage.footer}` : ""}`;
}

// The generated PHASE3-STATUS.md. `next` is only given by the conversion, to compare with the old file.
function renderStatus({ header, next, entries, merged, ownerSection }) {
  const sections = STAGES.filter((s) => entries.some((e) => e.stage === s.id)).map((s) =>
    renderStage(s, entries.filter((e) => e.stage === s.id), merged)
  );
  return ["# Phase 3 status", next || nextLine(entries, merged), header, ...sections, ownerSection].join("\n\n");
}

// ---------------------------------------------------------------------------------------------------------------
// the owner-decision table: a frozen summary (docs/handoff/OWNER-SUMMARY.md), overlays and new owner decisions

const OWNER_HEADER = /^\| ID \| Default \|/;

function renderOwner({ summary, legacyD, decisions }) {
  const lines = summary.split("\n");
  const known = new Set(E.parseLegacyRows(summary, "D").map((r) => r.id));
  const live = decisions.filter((d) => !d.error);
  const added = legacyD.filter((r) => !known.has(r.id)).map((r) => ({ id: r.id, cells: [r.id, r.cells[2] || "", r.cells[3] || "", r.cells[4] || ""] }));
  const fresh = live
    .filter((d) => !E.isOverlay(d.meta) && d.meta.kind === "owner")
    .sort((a, b) => (a.meta.date !== b.meta.date ? (a.meta.date < b.meta.date ? -1 : 1) : E.tryParse(a.meta.id).n - E.tryParse(b.meta.id).n))
    .map((d) => ({ id: d.meta.id, cells: [d.meta.id, d.sections.Default, d.meta.asked_at, d.meta.status] }));
  const overlays = live.filter((d) => E.isOverlay(d.meta) && /^D[1-9][0-9]*$/.test(d.meta.id));
  if (added.length === 0 && fresh.length === 0 && overlays.length === 0) return summary;

  const table = E.findTable(lines, OWNER_HEADER, "Owner decisions", "OWNER-SUMMARY.md");
  const rows = [...added, ...fresh].map((r) => tableRow(r.cells.map((c) => E.escapeCell(c))));
  lines.splice(table.last + 1, 0, ...rows);
  const last = table.last + rows.length;
  for (const o of overlays) {
    let at = -1;
    for (let i = table.first; i <= last; i++) {
      const cells = E.rowCells(lines[i]);
      if (cells.length && E.legacyId(cells[0].text, "D") === o.meta.id) at = i;
    }
    if (at === -1) throw new Error(`overlay ${o.meta.id}: no such row in the owner-decision table`);
    let line = lines[at];
    if (o.meta.superseded_by) line = E.replaceCell(line, 1, `**superseded by ${o.meta.superseded_by}.** ${E.rowCells(line)[1].text}`);
    if (o.meta.asked_at) line = E.replaceCell(line, 2, E.escapeCell(o.meta.asked_at));
    if (o.meta.status) line = E.replaceCell(line, 3, E.escapeCell(o.meta.status));
    if (o.sections.Note) line = E.replaceCell(line, 3, `${E.rowCells(line)[3].text} (note: ${E.escapeCell(o.sections.Note)})`);
    lines[at] = line;
  }
  return lines.join("\n");
}

// The text between the header markers of status/README.md, or null.
function readHeader(readme) {
  const m = /^<!-- generated-header -->\n([\s\S]*?)\n<!-- \/generated-header -->$/m.exec(readme);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------------------------------------------
// the legacy table (the one-time conversion, and `convert --ref` for a branch that still edits it)

const OWNER_HEADING = "\n## Owner decisions";

// The parts of the legacy file that are not rows: its NEXT: line, the header paragraph and the owner section.
function legacyParts(markdown) {
  const owner = markdown.indexOf(OWNER_HEADING);
  const top = /^# Phase 3 status\n\n(NEXT:[^\n]*)\n\n([\s\S]*?)\n\n## /.exec(markdown);
  return {
    next: top ? top[1] : null,
    header: top ? top[2] : null,
    ownerSection: owner === -1 ? null : markdown.slice(owner + 1),
  };
}

// The rows of the legacy stage tables: [{ stage, task, cells: { <key>: text }, count, line }]. A file without the
// tables (the stub) has none.
function legacyRows(markdown) {
  const rows = [];
  let stage = null;
  let inTable = false;
  markdown.split("\n").forEach((line, i) => {
    if (line.startsWith("## ")) {
      stage = STAGES.find((s) => line === s.heading || line.startsWith(`${s.heading.split(":")[0]}:`)) || null;
      inTable = false;
      return;
    }
    if (!stage || !line.startsWith("|")) {
      inTable = false;
      return;
    }
    if (!inTable) {
      inTable = /^\| Task \| Title \|/.test(line);
      return;
    }
    if (/^\|(---\|)+$/.test(line)) return;
    const texts = E.rowCells(line).map((c) => c.text);
    const cells = {};
    stage.cols.forEach((k, n) => (cells[k] = texts[n] === undefined ? "" : texts[n]));
    rows.push({ stage: stage.id, task: cells.task, cells, count: texts.length, line: i + 1 });
  });
  return rows;
}

// Task ids named by a "Depends on" cell. `ids` are all task ids, in table order. A split card (3.0-7) means all of its
// parts, a stage name (3a) stays a stage name, "A to B" is the range.
function dependsOf(text, ids, stages) {
  const ID = "(?:3\\.0-[0-9]+[a-z]?[0-9]?|3[a-d](?:-[0-9]+[a-z]?(?:\\.[0-9]+)?)?)";
  const out = [];
  const add = (id) => {
    if (!out.includes(id)) out.push(id);
  };
  const resolve = (token) => {
    if (ids.includes(token) || stages.includes(token)) return [token];
    const parts = ids.filter((id) => id.startsWith(token) && /^[a-z.]/.test(id.slice(token.length)));
    if (parts.length === 0) throw new Error(`depends on ${token}, which is not a task`);
    return parts;
  };
  // the task `plan` is written "plan (#5)"; "plan `tasks/...`" names a document
  if (/(^|, )plan \(#[0-9]+\)/.test(text)) add("plan");
  const rest = text.replace(/`[^`]*`/g, "").replace(new RegExp(`(${ID}) to (${ID})`, "g"), (m, from, to) => {
    const a = ids.indexOf(resolve(from)[0]);
    const b = ids.indexOf(resolve(to).at(-1));
    if (a === -1 || b < a) throw new Error(`cannot read the range ${m}`);
    ids.slice(a, b + 1).forEach(add);
    return "";
  });
  for (const m of rest.matchAll(new RegExp(`(?<![\\w.-])${ID}(?![\\w-]|\\.[0-9])`, "g"))) resolve(m[0]).forEach(add);
  return out;
}

const CELL_FORMS = {
  state: (v) => (STATES.includes(v) ? { state: v } : null),
  branch: (v) => {
    const m = v === "" ? ["", "", undefined] : /^`([^`\s]+)`( \(backend\))?$/.exec(v);
    return m ? { branch: m[1], repo: m[2] ? "backend" : "frontend" } : null;
  },
  pr: (v) => (v === "" ? { pr: null } : /^#[1-9][0-9]*$/.test(v) ? { pr: Number(v.slice(1)) } : null),
  merged: (v) => (v === "" ? { merged: "" } : /^`[0-9a-f]{7,40}`$/.test(v) ? { merged: v.slice(1, -1) } : null),
};

// The entry fields one cell stands for. Throws when the cell is not in a form the status files can keep.
function fieldsOfCell(row, key, ids, stages) {
  const text = row.cells[key];
  const name = LABELS[key];
  if (key === "depends") {
    try {
      return { depends: dependsOf(text, ids, stages), depends_note: text };
    } catch (err) {
      throw new Error(`task ${row.task} (line ${row.line}): ${err.message}`);
    }
  }
  if (!CELL_FORMS[key]) return { [key]: text };
  const fields = CELL_FORMS[key](text);
  if (!fields) throw new Error(`task ${row.task} (line ${row.line}): the ${name} cell ${JSON.stringify(text)} is not in the usual form`);
  return fields;
}

// One row of the legacy table -> an entry with the given order. `ids` and `stages` resolve its dependencies.
function entryFromRow(row, { order, ids, stages }) {
  const cols = stageOf(row.stage).cols;
  if (row.count !== cols.length) throw new Error(`task ${row.task} (line ${row.line}): expected ${cols.length} cells, found ${row.count}`);
  let e = { task: row.task, title: "", stage: row.stage, order, inv: "", depends: [], depends_note: "", state: "", branch: "", pr: null, merged: "", released: "", repo: "frontend", notes: "" };
  for (const key of cols) if (key !== "task") e = { ...e, ...fieldsOfCell(row, key, ids, stages) };
  if (e.depends_note === e.depends.join(", ")) e.depends_note = "";
  return e;
}

// Every row of the legacy table as an entry (order 10, 20, ... within its stage).
function statusFromLegacy(markdown) {
  const rows = legacyRows(markdown);
  const ids = rows.map((r) => r.task);
  const stages = [...new Set(rows.map((r) => r.stage))];
  const place = {};
  return rows.map((row) => {
    place[row.stage] = (place[row.stage] || 0) + 10;
    return entryFromRow(row, { order: place[row.stage], ids, stages });
  });
}

module.exports = {
  STATES,
  STAGES,
  LABELS,
  parseStatus,
  serializeStatus,
  loadStatus,
  validateStatus,
  mergedPrs,
  effective,
  nextLine,
  cell,
  renderStatus,
  renderOwner,
  readHeader,
  legacyParts,
  legacyRows,
  fieldsOfCell,
  entryFromRow,
  statusFromLegacy,
  stageOf,
};
