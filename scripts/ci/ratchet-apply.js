#!/usr/bin/env node
// Turns CI's axe and layout measurements into baseline changes (3.0-6a). The baselines are measured on the CI runner,
// never on a laptop (PD-6a.1).
//   node scripts/ci/ratchet-apply.js --collect <dir> --out <dir>
//       merges <dir>/{a11y,layout}/*.json (one file per key, written by recordActual) into <out>/a11y.json and
//       <out>/layout.json ({ key: counts }; a clean key stays as {} so "measured clean" differs from "not measured")
//       and prints a summary (the e2e-mocked job tees it into the step summary).
//   node scripts/ci/ratchet-apply.js --actual <dir> [--init] [--allow-growth] [--prune]
//       updates e2e/a11y-baseline.json and e2e/layout-baseline.json from <dir>/{a11y,layout}.json: counts that fell are
//       lowered (a rule at zero and a key with no rule left are removed), counts that are equal stay; growth (a higher
//       count, a new rule, a new key with counts) is refused with exit 1 and nothing is written, unless --allow-growth.
//       --init writes the measurement as is and only while both baselines are {}; --prune removes baseline keys that
//       were not measured (a removed view); without it they are left alone.
// Both baselines are written all or nothing (temp files, then renames). Exit 0 done, 1 refused or unreadable input
// (nothing written), 2 usage error.
const fs = require("node:fs");
const path = require("node:path");
const lib = require("./lib");
const r = require("../../e2e/support/ratchet");

class UsageError extends Error {}
class DataError extends Error {}

const TOP_RULES = 5;
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function parseArgs(argv) {
  const opts = { init: false, allowGrowth: false, prune: false };
  const value = (i) => {
    if (i + 1 >= argv.length) throw new UsageError(`${argv[i]} needs a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--collect") opts.collect = value(i++);
    else if (a === "--out") opts.out = value(i++);
    else if (a === "--actual") opts.actual = value(i++);
    else if (a === "--init") opts.init = true;
    else if (a === "--allow-growth") opts.allowGrowth = true;
    else if (a === "--prune") opts.prune = true;
    else throw new UsageError(`unknown argument ${a}`);
  }
  if (opts.collect !== undefined && opts.actual !== undefined) throw new UsageError("--collect and --actual are separate modes");
  if (opts.collect === undefined && opts.actual === undefined) throw new UsageError("give --collect <dir> --out <dir> or --actual <dir>");
  if (opts.collect !== undefined) {
    if (opts.out === undefined) throw new UsageError("--collect needs --out <dir>");
    if (opts.init || opts.allowGrowth || opts.prune) throw new UsageError("--init, --allow-growth and --prune belong to --actual");
  } else {
    if (opts.out !== undefined) throw new UsageError("--out belongs to --collect");
    if (opts.init && (opts.allowGrowth || opts.prune)) throw new UsageError("--init writes the measurement as is: it takes neither --allow-growth nor --prune");
  }
  return opts;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new DataError(`cannot read ${file}: ${err.message}`);
  }
}

// <dir>/<kind>/*.json -> { key: counts }; a file whose name is not its key's hash, whose key is not allowed or whose
// counts are malformed fails. `commits` holds each record's commit stamp (null when the run had none).
function collectKind(dir, kind) {
  const kindDir = path.join(dir, kind);
  const merged = {};
  const commits = new Set();
  if (!fs.existsSync(kindDir)) return { merged, commits, present: false };
  for (const name of fs.readdirSync(kindDir).filter((n) => n.endsWith(".json")).sort()) {
    const file = path.join(kindDir, name);
    const record = readJson(file);
    if (!isPlainObject(record)) throw new DataError(`${file}: not a measurement record`);
    try {
      r.assertKey(record.key);
    } catch (err) {
      throw new DataError(`${file}: ${err.message}`);
    }
    if (r.keyFile(record.key) !== name) throw new DataError(`${file}: the file name is not the hash of its key '${r.esc(record.key)}'`);
    if (record.commit !== undefined && (typeof record.commit !== "string" || record.commit === "")) throw new DataError(`${file}: commit must be a non-empty string`);
    commits.add(record.commit === undefined ? null : record.commit);
    try {
      merged[record.key] = r.normalise(record.counts);
    } catch (err) {
      throw new DataError(`${file}: ${err.message}`);
    }
  }
  return { merged, commits, present: true };
}

function topRules(measured) {
  const totals = {};
  for (const counts of Object.values(measured)) for (const [rule, n] of Object.entries(counts)) totals[rule] = (totals[rule] || 0) + n;
  return Object.entries(totals)
    .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
    .slice(0, TOP_RULES)
    .map(([rule, n]) => `${rule} (${n})`);
}

function collect(dir, out) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new DataError(`no measurements: ${dir} is not a directory`);
  const found = r.KINDS.map((kind) => ({ kind, ...collectKind(dir, kind) }));
  if (!found.some((f) => f.present)) throw new DataError(`no measurements: ${dir} has no ${r.KINDS.join(" or ")} directory`);
  // A kind that was not measured at all (its specs never ran) is not "clean": --prune would wipe its baseline.
  const missing = found.filter((f) => !f.present).map((f) => f.kind);
  if (missing.length) throw new DataError(`${dir} lacks the ${missing.join(" and ")} measurement directory: that kind was not measured, nothing is collected`);
  const commits = new Set(found.flatMap((f) => [...f.commits]));
  if (commits.size > 1) {
    throw new DataError(`the records come from different commits (${[...commits].map((c) => c || "none").join(", ")}): clear ${dir} and run the specs again`);
  }
  if (!found.some((f) => Object.keys(f.merged).length)) throw new DataError(`no measurements: ${dir} holds no measurement file`);
  fs.mkdirSync(out, { recursive: true });
  const lines = ["### Axe and layout measurements", ""];
  for (const { kind, merged } of found) {
    fs.writeFileSync(path.join(out, `${kind}.json`), r.canonical(merged));
    const withViolations = Object.values(merged).filter((c) => Object.keys(c).length).length;
    const top = topRules(merged);
    lines.push(`- ${kind}: ${Object.keys(merged).length} keys measured, ${withViolations} with violations${top.length ? `; most frequent rules: ${top.join(", ")}` : ""}`);
  }
  console.log(lines.join("\n"));
}

// -> { next, growth: ["<key> <rule>: b -> a"], changes: [...] }
function applyKind(baseline, measured, { allowGrowth, prune }) {
  const next = { ...baseline };
  const growth = [];
  const changes = [];
  for (const key of Object.keys(measured).sort()) {
    const before = has(baseline, key) ? baseline[key] : {};
    const after = measured[key];
    const entry = {};
    for (const rule of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
      const b = has(before, rule) ? before[rule] : 0;
      const a = has(after, rule) ? after[rule] : 0;
      let kept = b;
      if (a < b) kept = a;
      else if (a > b) {
        growth.push(`${key} ${rule}: ${b} -> ${a}`);
        if (allowGrowth) kept = a;
      }
      if (kept !== b) changes.push(`${key} ${rule}: ${b} -> ${kept}`);
      if (kept > 0) entry[rule] = kept;
    }
    if (Object.keys(entry).length) next[key] = entry;
    else delete next[key];
  }
  if (prune) {
    for (const key of Object.keys(baseline).sort()) {
      if (!has(measured, key)) {
        delete next[key];
        changes.push(`${key} removed (not measured)`);
      }
    }
  }
  return { next, growth, changes };
}

function apply(dir, opts) {
  const kinds = r.KINDS.map((kind) => {
    const file = path.join(dir, `${kind}.json`);
    if (!fs.existsSync(file)) throw new DataError(`${file} is missing (run --collect first; a half-measured directory is refused)`);
    const measured = readJson(file);
    if (!isPlainObject(measured)) throw new DataError(`${file}: expected an object of key -> counts`);
    for (const key of Object.keys(measured)) {
      try {
        r.assertKey(key);
        measured[key] = r.normalise(measured[key]);
      } catch (err) {
        throw new DataError(`${file} ${key}: ${err.message}`);
      }
    }
    let baseline;
    try {
      baseline = r.readBaseline(kind);
    } catch (err) {
      throw new DataError(err.message);
    }
    return { kind, measured, baseline };
  });

  if (opts.init) {
    const filled = kinds.filter((k) => Object.keys(k.baseline).length).map((k) => r.BASELINE_FILES[k.kind]);
    if (filled.length) throw new DataError(`--init only writes into an empty baseline; ${filled.join(" and ")} is not {}`);
  }

  const plans = kinds.map((k) => {
    if (opts.init) {
      const next = {};
      for (const [key, counts] of Object.entries(k.measured)) if (Object.keys(counts).length) next[key] = counts;
      return { ...k, next, growth: [], changes: Object.entries(next).flatMap(([key, c]) => Object.entries(c).map(([rule, n]) => `${key} ${rule}: 0 -> ${n}`)) };
    }
    return { ...k, ...applyKind(k.baseline, k.measured, opts) };
  });

  const refused = plans.flatMap((p) => p.growth.map((g) => `${p.kind} ${g}`));
  if (refused.length && !opts.allowGrowth) {
    for (const line of refused) console.log(`growth: ${line}`);
    throw new DataError(`${refused.length} count(s) would grow: nothing written (a Ratchet-growth: <reason> trailer plus --allow-growth is the escape)`);
  }

  for (const p of plans) for (const line of p.changes) console.log(`${p.kind} ${line}`);
  writeAll(plans.filter((p) => p.changes.length).map((p) => ({ file: path.join(lib.ROOT, r.BASELINE_FILES[p.kind]), text: r.canonical(p.next) })));
  const total = plans.reduce((n, p) => n + p.changes.length, 0);
  console.log(total ? `ratchet-apply: ${total} change(s) written` : "ratchet-apply: no change");
  if (opts.init && total) {
    console.log("commit these baselines with the trailer `Ratchet-growth: starting baselines measured in CI (3.0-6a2)`: against a base of {} every key is new, and the lint job asks for it");
  }
}

// All or nothing: every file goes to <file>.tmp first, then every temp file is renamed over its target.
function writeAll(files) {
  const temps = [];
  try {
    for (const { file, text } of files) {
      fs.writeFileSync(`${file}.tmp`, text);
      temps.push(`${file}.tmp`);
    }
    for (const { file } of files) fs.renameSync(`${file}.tmp`, file);
  } catch (err) {
    for (const t of temps) fs.rmSync(t, { force: true });
    throw new DataError(`cannot write the baselines (${err.message}): nothing was changed`);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.collect !== undefined) collect(opts.collect, opts.out);
  else apply(opts.actual, opts);
  return 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(r.esc(err.message));
  process.exit(err instanceof UsageError ? 2 : 1);
}
