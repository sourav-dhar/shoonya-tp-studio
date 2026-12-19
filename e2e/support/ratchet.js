// Rule-count ratchet for the axe and layout checks (3.0-6a). CommonJS, Node built-ins only: the Playwright specs and the
// Node scripts under scripts/ci/ load it.
//
// A baseline maps "<view>|role<r>[|check]" to { ruleId: count }. A measurement is { ruleId: count } of one key.
// ratchet() says which rules grew (`added`: not allowed) and which fell (`fixed`: the baseline must be lowered), so the
// counts can only go down. Anything malformed throws: a ratchet that cannot read its input must fail, never pass.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const KINDS = ["a11y", "layout"];
const BASELINE_FILES = { a11y: "e2e/a11y-baseline.json", layout: "e2e/layout-baseline.json" };

// CI_REPO_ROOT points the code at another checkout (the scripts' own tests use a temporary directory).
const rootDir = () => process.env.CI_REPO_ROOT || path.resolve(__dirname, "..", "..");
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

// A key or rule id with a control character could forge a workflow command (`::error::`) in a log line, so none is
// accepted; everything printed from them goes through esc().
const CONTROL = /[\u0000-\u001f\u007f]/;
const esc = (text) => String(text).replace(/[\u0000-\u001f\u007f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`);

// Why `key` cannot be a baseline key, or null.
function keyProblem(key) {
  if (typeof key !== "string" || key === "") return "key must be a non-empty string";
  if (key === "__proto__") return "key '__proto__' is not allowed";
  if (CONTROL.test(key)) return `key '${esc(key)}' contains a control character`;
  return null;
}

function assertKey(key) {
  const problem = keyProblem(key);
  if (problem) throw new TypeError(`invalid key: ${problem}`);
}

function assertKind(kind) {
  if (!KINDS.includes(kind)) throw new Error(`unknown ratchet kind '${kind}' (expected ${KINDS.join(" or ")})`);
}

// Problems of a { ruleId: count } object (zeros allowed: a measurement may contain them).
function countProblems(counts) {
  if (!isPlainObject(counts)) return ["counts must be an object of rule id -> count"];
  const problems = [];
  for (const rule of Object.keys(counts)) {
    if (rule === "" || rule === "__proto__") problems.push(`rule id '${rule}' is not allowed`);
    else if (CONTROL.test(rule)) problems.push(`rule id '${esc(rule)}' contains a control character`);
    else if (!Number.isSafeInteger(counts[rule]) || counts[rule] < 0) {
      problems.push(`rule '${rule}': count ${JSON.stringify(counts[rule])} is not a non-negative integer`);
    }
  }
  return problems;
}

function assertCounts(counts, what) {
  const problems = countProblems(counts);
  if (problems.length) throw new TypeError(`invalid counts in ${what}: ${problems.join("; ")}`);
}

// Drops zero counts and sorts the rule ids.
function normalise(counts) {
  assertCounts(counts, "counts");
  const out = {};
  for (const rule of Object.keys(counts).sort()) if (counts[rule] > 0) out[rule] = counts[rule];
  return out;
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (isPlainObject(value)) {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = sortDeep(value[k]);
    return out;
  }
  return value;
}

// Keys sorted at every level, two-space indent, trailing newline.
const canonical = (value) => `${JSON.stringify(sortDeep(value), null, 2)}\n`;

// Problems of a baseline: an object of non-empty entries of positive integer counts.
function validateBaseline(baseline) {
  if (!isPlainObject(baseline)) return ["a baseline must be a JSON object"];
  const problems = [];
  for (const key of Object.keys(baseline)) {
    const entry = baseline[key];
    const k = esc(key);
    if (key === "" || key === "__proto__") problems.push(`key '${key}' is not allowed`);
    else if (CONTROL.test(key)) problems.push(`key '${k}' contains a control character`);
    else if (!isPlainObject(entry)) problems.push(`${key}: the entry must be an object of rule id -> count`);
    else if (Object.keys(entry).length === 0) problems.push(`${key}: empty entry (remove the key)`);
    else {
      for (const rule of Object.keys(entry)) {
        if (rule === "" || rule === "__proto__") problems.push(`${key}: rule id '${rule}' is not allowed`);
        else if (CONTROL.test(rule)) problems.push(`${key}: rule id '${esc(rule)}' contains a control character`);
        else if (entry[rule] === 0) problems.push(`${key} ${rule}: zero count (remove the rule)`);
        else if (!Number.isSafeInteger(entry[rule]) || entry[rule] < 0) {
          problems.push(`${key} ${rule}: ${JSON.stringify(entry[rule])} is not a positive integer`);
        }
      }
    }
  }
  return problems;
}

// True when `text` is byte for byte the canonical rendering of the JSON it holds.
function isCanonical(text) {
  try {
    return canonical(JSON.parse(text)) === text;
  } catch (_) {
    return false;
  }
}

// -> { added, fixed }: "<rule>: <before> -> <after>" for every rule that grew / fell, sorted by rule id.
function ratchet(baseline, key, actual) {
  if (!isPlainObject(baseline)) throw new TypeError("baseline must be an object");
  assertKey(key);
  const before = has(baseline, key) ? baseline[key] : {};
  assertCounts(before, `baseline entry '${key}'`);
  const after = normalise(actual);
  const added = [];
  const fixed = [];
  const rules = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  for (const rule of rules) {
    const b = has(before, rule) ? before[rule] : 0;
    const a = has(after, rule) ? after[rule] : 0;
    if (a > b) added.push(`${rule}: ${b} -> ${a}`);
    else if (a < b) fixed.push(`${rule}: ${b} -> ${a}`);
  }
  return { added, fixed };
}

// File name of a key's measurement: first 16 hex digits of the SHA-1 of the key.
const keyFile = (key) => `${crypto.createHash("sha1").update(key).digest("hex").slice(0, 16)}.json`;

// Writes <dir>/<kind>/<hash>.json = { key, counts } (a retry of the same test overwrites the same file); returns the path.
function recordActual(kind, key, counts, dir = "reports/ratchet") {
  assertKind(kind);
  assertKey(key);
  const record = { key, counts: normalise(counts) };
  // The commit the run measured: --collect refuses records of different commits (stale files from another run).
  if (process.env.GITHUB_SHA) record.commit = process.env.GITHUB_SHA;
  const file = path.resolve(dir, kind, keyFile(key));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, canonical(record));
  return file;
}

const baselinePath = (kind) => path.join(rootDir(), BASELINE_FILES[kind]);

function readBaseline(kind) {
  assertKind(kind);
  const file = baselinePath(kind);
  let baseline;
  try {
    baseline = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`cannot read ${BASELINE_FILES[kind]}: ${err.message}`);
  }
  const problems = validateBaseline(baseline);
  if (problems.length) throw new Error(`${BASELINE_FILES[kind]} is malformed: ${problems.join("; ")}`);
  return baseline;
}

// RATCHET_WRITE=1 (local exploration only, never committed): set one key of the baseline file, or remove it when clean.
function writeBaselineKey(kind, key, counts) {
  if (process.env.CI) throw new Error("RATCHET_WRITE is for local exploration: a CI run never writes a baseline (CI is set)");
  assertKind(kind);
  assertKey(key);
  const normalised = normalise(counts);
  const file = baselinePath(kind);
  const baseline = fs.existsSync(file) ? readBaseline(kind) : {};
  if (Object.keys(normalised).length) baseline[key] = normalised;
  else delete baseline[key];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, canonical(baseline));
}

module.exports = {
  KINDS,
  BASELINE_FILES,
  esc,
  assertKey,
  normalise,
  canonical,
  isCanonical,
  validateBaseline,
  ratchet,
  keyFile,
  recordActual,
  readBaseline,
  writeBaselineKey,
};
