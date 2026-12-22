// Pure functions of the ESLint ratchet: summarise ESLint results per file and rule, compare with the baseline.
const path = require("node:path");

// Rules that guard against script injection. An `eslint-disable` of one of these is counted per file.
const SECURITY_RULES = [
  "no-eval",
  "no-implied-eval",
  "no-new-func",
  "no-script-url",
  "react/no-danger",
  "no-restricted-properties",
];
const KINDS = ["errors", "warnings", "suppressed"];

const blank = () => ({ errors: 0, warnings: 0, suppressed: 0 });

// ESLint results -> { files: { [repoPath]: { [ruleId]: { errors, warnings, suppressed } } } }; only files with a
// non-zero count.
// `suppressed` counts security rules that are switched off by anything inside the file. Without `strictResults` that is
// the `suppressedMessages` of SECURITY_RULES (disable comments). With `strictResults` (a second ESLint pass with
// inline configuration ignored, `allowInlineConfig: false`) it is the messages of SECURITY_RULES that the strict pass
// reports and the normal pass does not: this also catches `/* eslint no-eval: "off" */` and `/* eslint-disable */`.
function summarize(results, root, strictResults = null) {
  const files = {};
  const rel = (filePath) => path.relative(root, filePath).split(path.sep).join("/");
  const entry = (file, rule) => {
    files[file] = files[file] || {};
    files[file][rule] = files[file][rule] || blank();
    return files[file][rule];
  };
  const normalSecurity = {}; // `${file}\0${rule}` -> count in the normal pass
  for (const r of results) {
    const file = rel(r.filePath);
    for (const m of r.messages || []) {
      const rule = m.ruleId === null || m.ruleId === undefined ? "(parse)" : m.ruleId;
      entry(file, rule)[m.severity === 2 ? "errors" : "warnings"] += 1;
      if (SECURITY_RULES.includes(rule)) normalSecurity[`${file}\0${rule}`] = (normalSecurity[`${file}\0${rule}`] || 0) + 1;
    }
    if (!strictResults) {
      for (const m of r.suppressedMessages || []) {
        if (SECURITY_RULES.includes(m.ruleId)) entry(file, m.ruleId).suppressed += 1;
      }
    }
  }
  if (strictResults) {
    const strictCount = {};
    for (const r of strictResults) {
      const file = rel(r.filePath);
      for (const m of r.messages || []) {
        if (SECURITY_RULES.includes(m.ruleId)) strictCount[`${file}\0${m.ruleId}`] = (strictCount[`${file}\0${m.ruleId}`] || 0) + 1;
      }
    }
    for (const [key, n] of Object.entries(strictCount)) {
      const hidden = n - (normalSecurity[key] || 0);
      if (hidden > 0) {
        const [file, rule] = key.split("\0");
        entry(file, rule).suppressed = hidden;
      }
    }
  }
  return { files };
}

function value(files, file, rule, kind) {
  const e = files[file] && files[file][rule];
  return e ? e[kind] || 0 : 0;
}

function sortedUnion(a, b) {
  return [...new Set([...a, ...b])].sort();
}

// Calls fn(file, rule, kind, before, after) for every file, rule and kind in either side, in sorted order.
function walk(before, after, fn) {
  for (const file of sortedUnion(Object.keys(before.files), Object.keys(after.files))) {
    const rules = sortedUnion(Object.keys(before.files[file] || {}), Object.keys(after.files[file] || {}));
    for (const rule of rules) {
      for (const kind of KINDS) {
        fn(file, rule, kind, value(before.files, file, rule, kind), value(after.files, file, rule, kind));
      }
    }
  }
}

// failures: something went up (or appeared); improvements: something went down (or the file is gone).
function compareLint(baseline, current) {
  const failures = [];
  const improvements = [];
  walk(baseline, current, (file, rule, kind, a, b) => {
    if (b > a) failures.push(`${file}: ${rule} ${kind} ${a} -> ${b}`);
    else if (b < a) improvements.push(`${file}: ${rule} ${kind} ${a} -> ${b}`);
  });
  return { failures, improvements };
}

// What the branch's committed baseline adds to master's. `renames` maps a new path to its old path.
function baselineGrowth(masterBaseline, branchBaseline, renames = {}) {
  const growth = [];
  const master = { files: { ...masterBaseline.files } };
  const branch = branchBaseline;
  // Rebase master's entries of renamed files onto their new paths.
  for (const [to, from] of Object.entries(renames)) {
    if (master.files[from] && !master.files[to]) {
      master.files[to] = master.files[from];
      delete master.files[from];
    }
  }
  walk(master, branch, (file, rule, kind, a, b) => {
    if (b > a) growth.push(`${file}: baseline ${rule} ${kind} ${a} -> ${b}`);
  });
  return growth;
}

// What --update writes: per-file entries only. A totals block would be one shared line set that every rewrite changes,
// so two branches that each lock in an improvement would conflict there; totals are computed for the printed summary.
function baselineFile(current) {
  return { files: current.files };
}

function totals(baseline) {
  const t = { files: 0, errors: 0, warnings: 0, suppressedSecurity: 0 };
  for (const rules of Object.values(baseline.files)) {
    t.files += 1;
    for (const e of Object.values(rules)) {
      t.errors += e.errors;
      t.warnings += e.warnings;
      t.suppressedSecurity += e.suppressed;
    }
  }
  return t;
}

module.exports = { SECURITY_RULES, KINDS, summarize, compareLint, baselineGrowth, baselineFile, totals };
