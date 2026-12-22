#!/usr/bin/env node
// Test-count ratchet. Totals may not fall below what the base commit's own master run measured, and skipped counts may
// not rise. Nothing is committed: the workflow keeps those counts in the Actions cache (.github/actions/test-counts).
//   node scripts/ci/check-test-counts.js [--jest <jest.json>] [--playwright <list.json>]
//     [--playwright-results <results.json>] [--projects a,b] [--project-list pwProjects|pwRealProjects]
//     [--base-counts <file>] [--baseline <ref:path>] [--against <ref>] [--require-base] [--save <file>] [--incomplete]
// The base is --base-counts when that file exists (measured on the base). Otherwise it is --baseline, read from the ref
// only, and only while that ref predates the cache (transitional). --require-base fails without a base.
// --save writes what a later pull request compares with; --incomplete (a master run whose tests did not succeed) judges
// nothing and carries the base forward (without one, what it listed starts the base, with no skip allowed).
const fs = require("node:fs");
const lib = require("./lib");
const tc = require("./test-counts");
const cb = require("./counts-base");
const pw = require("./pw-projects");

const LIST_KEYS = Object.values(pw.LISTS);
const VALUES = ["--jest", "--playwright", "--playwright-results", "--projects", "--project-list", "--base-counts", "--baseline", "--against", "--save"];
const SWITCHES = ["--require-base", "--incomplete"];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (SWITCHES.includes(a)) out[a.slice(2)] = true;
    else if (VALUES.includes(a)) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = argv[(i += 1)];
    } else throw new Error(`unknown argument ${a}`);
  }
  if (out.incomplete && out["require-base"]) throw new Error("--incomplete is for a push run: it cannot go with --require-base");
  if ("project-list" in out && !LIST_KEYS.includes(out["project-list"])) {
    throw new Error(`unknown project list ${out["project-list"]} (one of ${LIST_KEYS.join(", ")})`);
  }
  return out;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function projectsOf(opts) {
  if (!("projects" in opts)) return null;
  const list = String(opts.projects).split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length) throw new Error("--projects is empty: no Playwright project would be counted");
  return list;
}

// Counts of every file given. With `tolerant`, a file that is missing or unreadable is left out.
function measure(opts, tolerant) {
  const actual = {};
  const each = (name, fn) => {
    if (!opts[name]) return;
    try {
      fn(readJson(opts[name]));
    } catch (err) {
      if (!tolerant) throw err;
      console.log(`test counts: ${opts[name]} not counted (${err.code || "unreadable"})`);
    }
  };
  each("jest", (report) => {
    const j = tc.jestCounts(report);
    actual.jest = j.total;
    actual.skipped = { ...(actual.skipped || {}), jest: j.skipped };
  });
  each("playwright", (report) => {
    actual.playwright = tc.playwrightCounts(report);
  });
  each("playwright-results", (report) => {
    actual.skipped = { ...(actual.skipped || {}), playwright: tc.playwrightSkipped(report) };
  });
  // Every project the job runs is counted, even one that lost all its tests (then it is 0, not missing).
  const projects = projectsOf(opts);
  return projects ? tc.withProjects(actual, projects) : actual;
}

// True when git tracks the file in this checkout: then it came with the branch, not from a master run.
function isTracked(file) {
  try {
    lib.git(["ls-files", "--error-unmatch", "--", file], { cwd: process.cwd() });
    return true;
  } catch (_) {
    return false;
  }
}

// { data, source, measured } of the base, or null when there is none.
function findBase(opts, ref) {
  const counts = opts["base-counts"];
  if (counts && fs.existsSync(counts)) {
    if (isTracked(counts)) throw new Error(`the base counts file ${counts} is committed in this checkout: a branch cannot supply its own base`);
    return { data: readJson(counts), source: `measured on ${ref || "the base"}` };
  }
  if (!opts.baseline) return null;
  const spec = lib.parseRefSpec(opts.baseline);
  if (cb.onRef(spec.ref, cb.HELPER)) return null; // that ref's master run saves counts: a committed file is not a base
  if (!cb.onRef(spec.ref, spec.path)) return null; // never the working tree's copy
  return { data: JSON.parse(lib.git(["show", opts.baseline])), source: `committed on ${spec.ref} (transitional)` };
}

function summaryTable(base, actual) {
  const rows = [];
  const cell = (v) => (v === undefined ? "-" : String(v));
  const add = (label, b, a) => {
    if (a !== undefined) rows.push(`| ${label} | ${cell(b)} | ${cell(a)} |`);
  };
  add("jest", base.jest, actual.jest);
  for (const p of Object.keys(actual.playwright || {})) add(`playwright ${p}`, (base.playwright || {})[p], actual.playwright[p]);
  const [bs, as] = [base.skipped || {}, actual.skipped || {}];
  add("skipped jest", bs.jest, as.jest);
  for (const p of Object.keys(as.playwright || {})) add(`skipped playwright ${p}`, (bs.playwright || {})[p], as.playwright[p]);
  return ["### Test counts", "", "| Kind | base | measured |", "|---|---|---|", ...rows].join("\n");
}

function save(opts, counts) {
  if (!opts.save) return;
  lib.writeJsonSorted(opts.save, counts);
  console.log(`test counts saved for later pull requests: ${tc.compact(counts)}`);
}

// The counts of a run whose tests did not succeed, as the first base: its totals, and no skip allowed.
function withoutSkips(actual) {
  const zeros = (counts) => Object.fromEntries(Object.keys(counts).map((p) => [p, 0]));
  const out = { ...actual, skipped: {} };
  if (typeof actual.jest === "number") out.skipped.jest = 0;
  if (actual.playwright) out.skipped.playwright = zeros(actual.playwright);
  return out;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const baselineRef = opts.baseline ? lib.parseRefSpec(opts.baseline).ref : null;
  if (opts.baseline && !baselineRef) throw new Error("--baseline needs <ref>:<path>: the working tree is never a base");
  const ref = opts.against || baselineRef;
  for (const r of [ref, baselineRef]) {
    if (r && !lib.refExists(r)) throw new Error(`cannot read the base ref '${r}' (does it exist? CI needs fetch-depth: 0)`);
  }

  const actual = measure(opts, !!opts.incomplete);
  const base = findBase(opts, ref);

  if (opts.incomplete) {
    if (base) {
      console.log(`test counts: the tests did not succeed: the base (${base.source}) is carried forward`);
      save(opts, cb.joinCounts(base.data, actual));
    } else if (opts.save && (typeof actual.jest === "number" || actual.playwright)) {
      // Nothing saved at all would fail every later pull request, the fix included.
      console.log("::warning::test counts: no base and the tests did not succeed: the saved counts start from what was listed");
      save(opts, withoutSkips(actual));
    } else console.log("test counts: the tests did not succeed and there is no base: nothing is saved");
    return 0;
  }

  const projects = projectsOf(opts);
  const listKey = opts["project-list"] || pw.LISTS.mocked;
  const baseList = ref && opts.playwright ? cb.baseProjectList(ref, listKey) : null;
  if (ref && opts.playwright && !baseList) console.log(`test counts: no project list on ${ref} yet (first run)`);
  const measured = typeof actual.jest === "number" || !!actual.playwright;

  if (!base) {
    // A Playwright list the base does not run yet (a new job) has no base to require.
    const newList = !!ref && !!opts.playwright && !opts.jest && !baseList;
    if (opts["require-base"] && !newList) {
      console.log(
        `no test counts measured on ${ref} yet (its master CI is still running or failed): re-run this job when master's CI for ${ref} is green`,
      );
      return 1;
    }
    console.log(`test counts: no base (counts only): ${tc.compact(actual)}`);
    if (opts.save && measured) {
      console.log("::warning::test counts: no base: the saved counts start from this measurement alone");
      save(opts, actual);
    }
    lib.appendSummary(summaryTable({}, actual));
    return 0;
  }

  let failed = false;
  console.log(`test counts: base = ${base.source}`);
  if (opts["require-base"]) {
    const required = (baseList || []).filter((p) => (projects || Object.keys(actual.playwright || {})).includes(p));
    const missing = cb.missingFromBase(base.data, actual, required);
    if (!measured) console.log("test counts: nothing was measured");
    if (missing.length) console.log(`test counts: the base counts have no ${missing.join(", ")}`);
    if (!measured || missing.length) failed = true;
  }

  const trailers = (name) => (ref ? lib.trailerValues(lib.commitBodies(ref), name) : []);
  const judge = (findings, trailerName) => {
    if (!findings.length) return;
    const reasons = trailers(trailerName);
    for (const f of findings) {
      if (reasons.length) console.log(`::warning::${f} (${trailerName}: ${reasons.join("; ")})`);
      else {
        console.log(f);
        failed = true;
      }
    }
    if (ref && !reasons.length) console.log(`(allow with a ${trailerName}: <reason> trailer in a commit of this branch)`);
  };
  judge(tc.countRegressions(base.data, actual), "Test-count-decrease");
  if (projects && baseList) judge(tc.droppedProjects(baseList, projects, base.data), "Test-count-decrease");
  judge(tc.skipGrowth(base.data, actual), "Test-skip");

  if (opts.save) {
    save(opts, cb.floorCounts(base.data, actual, {
      allowDecrease: trailers("Test-count-decrease").length > 0,
      allowSkip: trailers("Test-skip").length > 0,
    }));
  }
  lib.appendSummary(summaryTable(base.data, actual));
  console.log(`test counts: ${failed ? "FAIL" : "OK"} (${tc.compact(actual)})`);
  return failed ? 1 : 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
