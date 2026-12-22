// Handoff entries: decisions and issues kept as one Markdown file each (docs/handoff/decisions, docs/handoff/issues),
// next to the frozen legacy tables DECISIONS.md and KNOWN-ISSUES.md. Pure functions (plus loadEntries, which reads a
// directory); CommonJS, Node built-ins only. The CLI is scripts/handoff/index.js.
//
// An entry file is a small frontmatter (--- fences, one `key: value` per line, no YAML library) followed by
// `## Heading` sections. A new entry has a task-scoped id (P-3a-4.1-1: two branches never pick the same one), or a
// legacy number up to the ceiling. An overlay has a legacy id and `overlay: true`: its fields replace cells of the
// legacy row. The generated tables are the legacy files with the new rows appended and the overlays applied; they are
// never committed.
const fs = require("node:fs");
const path = require("node:path");

// Numeric ids up to these numbers were handed out under the old rules (owner decision O-3, DECISIONS P-3.0-10a-3).
const CEILING = { D: 19, P: 199, K: 149 };
const TASK = "[0-9a-z][0-9a-z.]*(?:-[0-9a-z.]+)*";
const TASK_RE = new RegExp(`^${TASK}$`);
const SCOPED_ID_RE = new RegExp(`^(D|P|K)-(${TASK})-([1-9][0-9]*)$`);
const PLACEHOLDER = "<fill in>";

// ---------------------------------------------------------------------------------------------------------------
// frontmatter

// Splits an entry file into its frontmatter fields, its `## Heading` sections and the whole text after the
// frontmatter (the notes of a status file). Throws Error("<file>: ...").
function parseFrontmatter(text, file) {
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  if (lines[0] !== "---") throw new Error(`${file}: the file must start with a --- line (frontmatter)`);
  const close = lines.indexOf("---", 1);
  if (close === -1) throw new Error(`${file}: no closing --- line after the frontmatter`);
  // no prototype: a section or key named __proto__ is data, never the object's prototype
  const meta = Object.create(null);
  for (const line of lines.slice(1, close)) {
    if (line.trim() === "") continue;
    const m = /^([a-z][a-z_]*):(?: (.*))?$/.exec(line);
    if (!m) throw new Error(`${file}: frontmatter line is not "key: value" with a lower-case key: ${JSON.stringify(line)}`);
    if (Object.prototype.hasOwnProperty.call(meta, m[1])) throw new Error(`${file}: duplicate key ${m[1]}`);
    const value = (m[2] || "").trim();
    meta[m[1]] = /^\[.*\]$/.test(value)
      ? value.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)
      : value;
  }
  const sections = Object.create(null);
  let current = null;
  let fenced = false;
  let buffer = [];
  const flush = () => {
    if (current !== null) sections[current] = buffer.join("\n").trim();
    buffer = [];
  };
  for (const line of lines.slice(close + 1)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const h = !fenced && /^## (.+?)\s*$/.exec(line);
    if (h) {
      flush();
      if (Object.prototype.hasOwnProperty.call(sections, h[1])) throw new Error(`${file}: duplicate section ${h[1]}`);
      current = h[1];
      sections[current] = "";
    } else if (current !== null) {
      buffer.push(line);
    }
  }
  flush();
  return { meta, sections, body: lines.slice(close + 1).join("\n").trim() };
}

// ---------------------------------------------------------------------------------------------------------------
// ids

// "P-3.0-4b1-12" -> { prefix: "P", scope: "3.0-4b1", n: 12 }; legacy "P-143", "K-54", "D19" -> scope null. Numeric ids
// above the ceiling and every other shape throw.
function parseId(id, ceiling = CEILING) {
  const s = String(id);
  let m = SCOPED_ID_RE.exec(s);
  if (m) return { prefix: m[1], scope: m[2], n: Number(m[3]) };
  m = /^(?:([PK])-|(D))([1-9][0-9]*)$/.exec(s);
  if (!m) throw new Error(`${JSON.stringify(s)} is not an id: use <D|P|K>-<task>-<n> (npm run handoff:new) or a legacy number`);
  const prefix = m[1] || m[2];
  const n = Number(m[3]);
  if (n > ceiling[prefix]) {
    throw new Error(`${s} is above the numeric ceiling ${prefix}${prefix === "D" ? "" : "-"}${ceiling[prefix]}: new ids are task-scoped (npm run handoff:new)`);
  }
  return { prefix, scope: null, n };
}

// The next id of a task: <prefix>-<scope>-<highest n of that task + 1>.
function nextId(prefix, scope, existingIds) {
  let max = 0;
  for (const id of existingIds) {
    const m = SCOPED_ID_RE.exec(String(id));
    if (m && m[1] === prefix && m[2] === scope) max = Math.max(max, Number(m[3]));
  }
  return `${prefix}-${scope}-${max + 1}`;
}

// ---------------------------------------------------------------------------------------------------------------
// table cells

// One line of text for a Markdown table cell. Every `|` leaves preceded by an ODD number of backslashes (so it is
// escaped however a reader counts them, and rowCells counts the same way) and no line break survives (Python's
// splitlines also splits on the three separators \x1c to \x1e), so a cell can neither end its row nor start another.
function escapeCell(text) {
  return String(text)
    .replace(/\s*[\r\n\u2028\u2029\u0085\v\f\x1c\x1d\x1e]\s*/g, " ")
    .replace(/(\\*)\|/g, (m, backslashes) => (backslashes.length % 2 === 1 ? m : `${backslashes}\\|`))
    .trim();
}

// Spans of the trimmed cells of a table row line: [{ start, end, raw: [from, to) of the whole cell between pipes }].
function rowCells(line) {
  const pipes = [];
  // a pipe is escaped when an odd number of backslashes precedes it (see escapeCell)
  for (let i = 0; i < line.length; i++) {
    if (line[i] !== "|") continue;
    let k = 0;
    while (i - 1 - k >= 0 && line[i - 1 - k] === "\\") k++;
    if (i === 0 || k % 2 === 0) pipes.push(i);
  }
  const cells = [];
  for (let k = 0; k + 1 < pipes.length; k++) {
    const from = pipes[k] + 1;
    const to = pipes[k + 1];
    const raw = line.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    cells.push({ from, to, start: from + lead, end: from + lead + trimmed.length, text: trimmed });
  }
  return cells;
}

function legacyId(cell, prefix) {
  const m = prefix === "D" ? /^D([1-9][0-9]*)(?:\s.*)?$/.exec(cell) : new RegExp(`^${prefix}-([1-9][0-9]*)$`).exec(cell);
  if (!m) return null;
  return prefix === "D" ? `D${m[1]}` : `${prefix}-${m[1]}`;
}

// Rows of the legacy tables whose first cell is an id of the given prefix.
function parseLegacyRows(markdown, prefix) {
  const rows = [];
  String(markdown).split("\n").forEach((line, i) => {
    if (!line.startsWith("|")) return;
    const cells = rowCells(line).map((c) => c.text);
    const id = cells.length ? legacyId(cells[0], prefix) : null;
    if (id) rows.push({ id, cells, line: i + 1 });
  });
  return rows;
}

// A new cell text with the row's own spacing: an empty cell keeps one space on each side.
function replaceCell(line, index, text) {
  const cells = rowCells(line);
  if (index >= cells.length) throw new Error(`row has no cell ${index + 1}: ${line.slice(0, 40)}`);
  const c = cells[index];
  if (c.text === "") return `${line.slice(0, c.from)} ${text} ${line.slice(c.to)}`;
  return line.slice(0, c.start) + text + line.slice(c.end);
}

// ---------------------------------------------------------------------------------------------------------------
// entry kinds

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISSUE_STATUS_RE = /^(open|pinned|resolved in \S.*)$/;
const SEVERITIES = ["low", "medium", "high"];

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Field and section rules per entry type. `required` fields must be non-empty; `optional` may be empty or absent.
const TYPES = {
  planner: { required: ["id", "kind", "title", "date", "task", "status"], optional: ["superseded_by"], sections: ["Decision", "Why", "Consequences"] },
  design: { required: ["id", "kind", "title", "date", "task", "status"], optional: ["superseded_by"], sections: ["Decision", "Why", "Consequences"] },
  owner: { required: ["id", "kind", "title", "date", "task", "status", "asked_at"], optional: [], sections: ["Question", "Default"] },
  issue: { required: ["id", "title", "date", "task", "where", "handled_by", "status"], optional: ["severity"], sections: ["Issue"] },
};
// What an overlay may set, per legacy table (the columns those rows have).
const OVERLAY_FIELDS = { D: ["status", "asked_at", "superseded_by"], P: ["superseded_by"], K: ["status", "handled_by", "where", "superseded_by"] };

const isOverlay = (meta) => Object.prototype.hasOwnProperty.call(meta, "overlay");

const TABLE_NAME = { D: "DECISIONS.md", P: "DECISIONS.md", K: "KNOWN-ISSUES.md" };

// Findings (strings, empty when valid) for the entries of docs/handoff/decisions and docs/handoff/issues.
//   legacy: { D, P, K } rows from parseLegacyRows; decisions, issues: loadEntries results.
function validate({ legacy, decisions = [], issues = [], ceiling = CEILING }) {
  const found = [];
  const legacyIds = new Set([...legacy.D, ...legacy.P, ...legacy.K].map((r) => r.id));
  const seen = new Map();
  const allIds = new Set(legacyIds);
  const groups = [
    { dir: "decisions", list: decisions, prefixes: ["D", "P"], label: "D or P" },
    { dir: "issues", list: issues, prefixes: ["K"], label: "K" },
  ];
  for (const g of groups) for (const e of g.list) if (!e.error && e.meta && e.meta.id) allIds.add(e.meta.id);

  for (const g of groups) {
    for (const e of g.list) {
      const at = `${g.dir}/${e.file}`;
      const add = (msg) => found.push(`${at}: ${msg}`);
      if (e.error) {
        add(e.error.replace(new RegExp(`^${e.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: `), ""));
        continue;
      }
      const { meta, sections } = e;
      const lists = Object.keys(meta).filter((k) => Array.isArray(meta[k]));
      if (lists.length) {
        for (const k of lists) add(`${k} must be a single value, not a list`);
        continue;
      }
      const id = meta.id;
      if (!id) {
        add("missing id");
        continue;
      }
      if (e.file !== `${id}.md`) add(`file name must equal the id (${id}.md)`);

      const placeholders = [
        ...Object.entries(meta).filter(([, v]) => String(v).includes(PLACEHOLDER)).map(([k]) => k),
        ...Object.entries(sections).filter(([, v]) => v.includes(PLACEHOLDER)).map(([k]) => `section ${k}`),
      ];
      if (placeholders.length) {
        add(`unfinished template: ${PLACEHOLDER} in ${placeholders.join(", ")}`);
        continue;
      }

      const overlay = isOverlay(meta);
      if (overlay) {
        if (meta.overlay !== "true") add(`overlay must be "true", not ${JSON.stringify(meta.overlay)}`);
        const legacyRow = /^(?:D|P-|K-)[1-9][0-9]*$/.test(id) && legacyIds.has(id);
        if (!legacyRow) {
          const prefix = id[0];
          add(`overlay id ${id} is not in ${TABLE_NAME[prefix] || "DECISIONS.md or KNOWN-ISSUES.md"} (an overlay changes a legacy row; to change a new entry edit its own file)`);
          continue;
        }
      }

      let parsed;
      try {
        parsed = parseId(id, overlay ? { D: Infinity, P: Infinity, K: Infinity } : ceiling);
      } catch (err) {
        add(err.message);
        continue;
      }
      if (!g.prefixes.includes(parsed.prefix)) {
        add(`${g.dir}/ holds ${g.label} entries, not ${id}`);
        continue;
      }

      // duplicates
      if (seen.has(id)) add(`duplicate id ${id} (also ${seen.get(id)})`);
      else seen.set(id, at);
      if (!overlay && legacyIds.has(id)) add(`${id} is already a row of ${TABLE_NAME[parsed.prefix]}: use an overlay (npm run handoff:new overlay --id ${id}) to change it`);

      // fields
      let type;
      let allowed;
      let required;
      if (overlay) {
        required = ["id", "overlay", "date", "task"];
        allowed = [...required, ...OVERLAY_FIELDS[parsed.prefix]];
        for (const k of Object.keys(meta)) {
          if (!allowed.includes(k)) add(`overlay of ${id} may not set ${k} (that table has ${OVERLAY_FIELDS[parsed.prefix].join(", ")})`);
        }
        for (const k of Object.keys(sections)) if (k !== "Note") add(`unknown section ${k} (an overlay may have a Note)`);
      } else {
        type = g.dir === "issues" ? "issue" : meta.kind;
        if (g.dir === "decisions") {
          if (parsed.prefix === "D" && meta.kind !== "owner") add(`kind ${JSON.stringify(meta.kind)} is wrong for ${id}: D ids are kind owner`);
          else if (parsed.prefix === "P" && !["planner", "design"].includes(meta.kind)) {
            add(meta.kind === "owner" ? `kind owner needs a D id, not ${id}` : `kind ${JSON.stringify(meta.kind)} must be planner or design`);
          }
          if (!TYPES[type]) {
            continue;
          }
        }
        const spec = TYPES[type];
        required = spec.required;
        allowed = [...spec.required, ...spec.optional];
        for (const k of Object.keys(meta)) if (!allowed.includes(k)) add(`unknown field ${k}`);
        for (const k of Object.keys(sections)) if (!spec.sections.includes(k)) add(`unknown section ${k}`);
        for (const s of spec.sections) {
          if (!Object.prototype.hasOwnProperty.call(sections, s)) add(`missing section ${s}`);
          else if (sections[s] === "") add(`section ${s} is empty`);
        }
        if (type === "issue" && parsed.scope !== null && !meta.severity) add("missing severity");
      }
      for (const k of required) {
        if (!Object.prototype.hasOwnProperty.call(meta, k)) add(`missing ${k}`);
        else if (meta[k] === "" || (Array.isArray(meta[k]) && meta[k].length === 0)) add(`${k} is empty`);
      }

      // values
      if (meta.date !== undefined && meta.date !== "" && !validDate(meta.date)) add(`date ${JSON.stringify(meta.date)} is not a calendar date (YYYY-MM-DD)`);
      if (meta.task && !TASK_RE.test(meta.task)) add(`task ${JSON.stringify(meta.task)} must be lower-case letters, digits, dots and hyphens`);
      if (parsed.scope !== null && meta.task && meta.task !== parsed.scope) add(`task ${meta.task} must equal the scope of the id (${parsed.scope})`);
      if (meta.severity && !SEVERITIES.includes(meta.severity)) add(`severity ${JSON.stringify(meta.severity)} must be ${SEVERITIES.join(", ")}`);
      if (meta.status !== undefined && meta.status !== "") {
        if (parsed.prefix === "K" && !ISSUE_STATUS_RE.test(meta.status)) add(`status ${JSON.stringify(meta.status)} must be open, pinned or "resolved in <card> (<PR>)"`);
        if (!overlay && (type === "planner" || type === "design")) {
          if (!["decided", "superseded"].includes(meta.status)) add(`status ${JSON.stringify(meta.status)} must be decided or superseded`);
          if (meta.status === "superseded" && !meta.superseded_by) add("status superseded needs superseded_by");
          if (meta.status === "decided" && meta.superseded_by) add("superseded_by is set, so the status must be superseded");
        }
      }
      if (meta.superseded_by) {
        if (!allIds.has(meta.superseded_by)) add(`superseded_by ${meta.superseded_by} is not an id of a legacy row or an entry`);
        if (meta.superseded_by === id) add("an entry cannot supersede itself");
      }
    }
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------------------
// loading

// Entries of a directory, sorted by file name. A file that does not parse (or is not an entry file) carries `error`
// instead of failing the whole load, so validate can report every problem at once. README.md is not an entry.
function loadEntries(dir) {
  let names;
  try {
    // dotfiles (.DS_Store, editor swap files) are not entries
    names = fs.readdirSync(dir).filter((n) => n !== "README.md" && !n.startsWith(".")).sort();
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return names.map((file) => {
    const full = path.join(dir, file);
    if (fs.statSync(full).isDirectory()) return { file, meta: {}, sections: {}, error: `${file}: a directory, entries are .md files` };
    if (!file.endsWith(".md")) return { file, meta: {}, sections: {}, error: `${file}: not an entry file (entries are .md files)` };
    try {
      return { file, ...parseFrontmatter(fs.readFileSync(full, "utf8"), file) };
    } catch (err) {
      return { file, meta: {}, sections: {}, error: err.message };
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// rendering

function entryOrder(a, b) {
  const da = a.meta.date || "";
  const db = b.meta.date || "";
  if (da !== db) return da < db ? -1 : 1;
  const ia = tryParse(a.meta.id);
  const ib = tryParse(b.meta.id);
  if (ia.prefix !== ib.prefix) return ia.prefix < ib.prefix ? -1 : 1;
  if ((ia.scope || "") !== (ib.scope || "")) return (ia.scope || "") < (ib.scope || "") ? -1 : 1;
  return ia.n - ib.n;
}

function tryParse(id) {
  try {
    return parseId(id, { D: Infinity, P: Infinity, K: Infinity });
  } catch (_) {
    return { prefix: String(id), scope: "", n: 0 };
  }
}

function findTable(lines, headerRe, name, file) {
  const h = lines.findIndex((l) => headerRe.test(l));
  if (h === -1) throw new Error(`${file} has no ${name} table`);
  let last = h + 1;
  while (lines[last + 1] !== undefined && lines[last + 1].startsWith("|")) last++;
  return { header: h, first: h + 2, last };
}

function rowLine(cells) {
  return `| ${cells.map(escapeCell).join(" | ")} |`;
}

// Applies an overlay entry to the row of its id inside [first, last]. `columns` names the cell index of each field.
function applyOverlay(lines, table, prefix, e, columns, file) {
  const id = e.meta.id;
  let at = -1;
  for (let i = table.first; i <= table.last; i++) {
    const cells = rowCells(lines[i]);
    if (cells.length && legacyId(cells[0].text, prefix) === id) {
      at = i;
      break;
    }
  }
  if (at === -1) throw new Error(`overlay ${id}: no such row in ${file}`);
  let line = lines[at];
  for (const field of ["status", "asked_at", "handled_by", "where"]) {
    if (e.meta[field]) line = replaceCell(line, columns[field], escapeCell(e.meta[field]));
  }
  if (e.meta.superseded_by) {
    const c = rowCells(line)[columns.supersede];
    line = replaceCell(line, columns.supersede, `**superseded by ${e.meta.superseded_by}.** ${c.text}`);
  }
  if (e.sections.Note) {
    // a few legacy rows have fewer cells than their header: the note goes to the row's own last cell
    const cells = rowCells(line);
    const c = cells[cells.length - 1];
    line = replaceCell(line, cells.length - 1, `${c.text} (note: ${escapeCell(e.sections.Note)})`);
  }
  lines[at] = line;
}

const nonEmpty = (list) => list.filter((e) => !e.error);

// The legacy DECISIONS.md with the overlays applied and the new decisions appended to their tables.
function renderDecisions({ legacyMarkdown, decisions }) {
  const list = nonEmpty(decisions);
  if (list.length === 0) return legacyMarkdown;
  const lines = legacyMarkdown.split("\n");
  const file = "DECISIONS.md";
  const tables = {
    owner: () => findTable(lines, /^\| ID \| Question \|/, "Owner decisions", file),
    design: () => findTable(lines, /^\| Date \| Decision \|/, "Design decisions", file),
    planner: () => findTable(lines, /^\| ID \| Date \| Decision \|/, "Planner decisions", file),
  };
  const inserts = { owner: [], design: [], planner: [] };
  for (const e of [...list].sort(entryOrder)) {
    const m = e.meta;
    const s = e.sections;
    if (isOverlay(m)) {
      if (m.id[0] === "D") applyOverlay(lines, tables.owner(), "D", e, { status: 4, asked_at: 3, supersede: 1 }, file);
      else applyOverlay(lines, tables.planner(), "P", e, { supersede: 2 }, file);
    } else if (m.kind === "owner") {
      inserts.owner.push(rowLine([m.id, s.Question, s.Default, m.asked_at, m.status]));
    } else if (m.kind === "design") {
      inserts.design.push(rowLine([`${m.id} ${m.date} (${m.task})`, s.Decision, s.Why, s.Consequences]));
    } else {
      inserts.planner.push(rowLine([m.id, `${m.date} (${m.task})`, s.Decision, s.Why, s.Consequences]));
    }
  }
  const order = [];
  for (const kind of ["owner", "design", "planner"]) if (inserts[kind].length) order.push({ kind, at: tables[kind]().last });
  order.sort((a, b) => b.at - a.at);
  for (const { kind, at } of order) lines.splice(at + 1, 0, ...inserts[kind]);
  return lines.join("\n");
}

// The legacy KNOWN-ISSUES.md with the overlays applied and the new issues appended to the Issues table.
function renderIssues({ legacyMarkdown, issues }) {
  const list = nonEmpty(issues);
  if (list.length === 0) return legacyMarkdown;
  const lines = legacyMarkdown.split("\n");
  const file = "KNOWN-ISSUES.md";
  const table = findTable(lines, /^\| ID \| Issue \|/, "Issues", file);
  const added = [];
  for (const e of [...list].sort(entryOrder)) {
    const m = e.meta;
    if (isOverlay(m)) applyOverlay(lines, table, "K", e, { where: 2, handled_by: 3, status: 4, supersede: 1 }, file);
    else added.push(rowLine([m.id, e.sections.Issue, m.where, m.handled_by, m.status]));
  }
  lines.splice(table.last + 1, 0, ...added);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// templates (npm run handoff:new)

// Text of a new entry file. Every value the author must write is `<fill in>`, which validate refuses.
function templateFor(kind, { id, task, date }) {
  const head = (fields) => `---\n${fields.map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n`;
  if (kind === "decision" || kind === "design") {
    return (
      head([["id", id], ["kind", kind === "design" ? "design" : "planner"], ["title", PLACEHOLDER], ["date", date], ["task", task], ["status", "decided"], ["superseded_by", ""]]) +
      `## Decision\n\n${PLACEHOLDER}\n\n## Why\n\n${PLACEHOLDER}\n\n## Consequences\n\n${PLACEHOLDER}\n`
    );
  }
  if (kind === "owner") {
    return (
      head([["id", id], ["kind", "owner"], ["title", PLACEHOLDER], ["date", date], ["task", task], ["status", "pending"], ["asked_at", PLACEHOLDER]]) +
      `## Question\n\n${PLACEHOLDER}\n\n## Default\n\n${PLACEHOLDER}\n`
    );
  }
  if (kind === "issue") {
    return (
      head([["id", id], ["title", PLACEHOLDER], ["date", date], ["task", task], ["severity", PLACEHOLDER], ["where", PLACEHOLDER], ["handled_by", PLACEHOLDER], ["status", "open"]]) +
      `## Issue\n\n${PLACEHOLDER}\n`
    );
  }
  if (kind === "overlay") {
    const prefix = String(id)[0];
    const fields = (OVERLAY_FIELDS[prefix] || []).map((k) => [k, PLACEHOLDER]);
    return head([["id", id], ["overlay", "true"], ["date", date], ["task", task], ...fields]) + "<!-- keep only the fields you change; add a ## Note section to append a note to the row -->\n";
  }
  throw new Error(`unknown entry kind ${kind}: use decision, owner, design, issue or overlay`);
}

module.exports = {
  CEILING,
  TASK_RE,
  PLACEHOLDER,
  parseFrontmatter,
  parseId,
  nextId,
  escapeCell,
  rowCells,
  replaceCell,
  legacyId,
  parseLegacyRows,
  findTable,
  loadEntries,
  validate,
  renderDecisions,
  renderIssues,
  templateFor,
  OVERLAY_FIELDS,
  isOverlay,
  tryParse,
};
