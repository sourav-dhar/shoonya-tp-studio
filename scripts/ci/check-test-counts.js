#!/usr/bin/env node
// Test-count ratchet. Totals may not fall below the base's, skipped counts may not rise, and the committed file must
// equal what was measured.
//   node scripts/ci/check-test-counts.js --baseline <path | ref:path> [--jest <jest.json>] [--playwright <list.json>]
//     [--playwright-results <results.json>] [--exact <path>] [--write <path>]
//     [--projects a,b] [--project-list pwProjects|pwRealProjects]
// --projects is the list the run used; --project-list names the package.json config key it is compared with on the base
// (default pwProjects; the real-backend job passes pwRealProjects).
const fs = require("node:fs");
const path = require("node:path");
const lib = require("./lib");
const tc = require("./test-counts");
const pw = require("./pw-projects");

function parseArgs(argv) {
  const known = ["--baseline", "--jest", "--playwright", "--playwright-results", "--exact", "--write", "--projects", "--project-list"];
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!known.includes(argv[i])) throw new Error(`unknown argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[(i += 1)];
  }
  return out;
}

const readJson = (file) => {
  const text = fs.readFileSync(file, "utf8");
  return JSON.parse(text);
};

function projectsOf(opts) {
  if (!("projects" in opts)) return null;
  const list = String(opts.projects).split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length) throw new Error("--projects is empty: no Playwright project would be counted");
  return list;
}

function listKeyOf(opts) {
  const key = "project-list" in opts ? opts["project-list"] : pw.LISTS.mocked;
  if (!Object.values(pw.LISTS).includes(key)) throw new Error(`unknown project list ${key} (one of ${Object.values(pw.LISTS).join(", ")})`);
  return key;
}

// The list the base ref runs (package.json config[key]), or null when the base has none (first run).
function baseProjectList(ref, key) {
  try {
    const pkg = JSON.parse(lib.git(["show", `${ref}:package.json`]));
    const list = pw.split(pkg.config && pkg.config[key]);
    return list.length ? list : null;
  } catch (_) {
    return null;
  }
}

// The projects of this checkout's other named lists: writing one list's counts keeps theirs.
function otherLists(key) {
  const file = path.join(lib.ROOT, "package.json");
  if (!fs.existsSync(file)) return [];
  const config = readJson(file).config || {};
  return Object.values(pw.LISTS).filter((other) => other !== key).flatMap((other) => pw.split(config[other]));
}

function measure(opts) {
  const actual = {};
  if (opts.jest) {
    const j = tc.jestCounts(readJson(opts.jest));
    actual.jest = j.total;
    actual.skipped = { ...(actual.skipped || {}), jest: j.skipped };
  }
  if (opts.playwright) actual.playwright = tc.playwrightCounts(readJson(opts.playwright));
  if (opts["playwright-results"]) {
    actual.skipped = { ...(actual.skipped || {}), playwright: tc.playwrightSkipped(readJson(opts["playwright-results"])) };
  }
  // Every project the job runs is counted, even one that lost all its tests (then it is 0, not missing).
  const projects = projectsOf(opts);
  return projects ? tc.withProjects(actual, projects) : actual;
}

function summaryTable(master, committed, actual) {
  const rows = [];
  const cell = (v) => (v === undefined ? "-" : String(v));
  const add = (label, m, c, a) => {
    if (a !== undefined) rows.push(`| ${label} | ${cell(m)} | ${cell(c)} | ${cell(a)} |`);
  };
  add("jest", master.jest, committed.jest, actual.jest);
  for (const p of Object.keys(actual.playwright || {})) {
    add(`playwright ${p}`, (master.playwright || {})[p], (committed.playwright || {})[p], actual.playwright[p]);
  }
  const [ms, cs, as] = [master.skipped || {}, committed.skipped || {}, actual.skipped || {}];
  add("skipped jest", ms.jest, cs.jest, as.jest);
  for (const p of Object.keys(as.playwright || {})) {
    add(`skipped playwright ${p}`, (ms.playwright || {})[p], (cs.playwright || {})[p], as.playwright[p]);
  }
  return ["### Test counts", "", "| Kind | master | committed | measured |", "|---|---|---|---|", ...rows].join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const listKey = listKeyOf(opts);
  const actual = measure(opts);

  if (opts.write) {
    const existing = fs.existsSync(opts.write) ? readJson(opts.write) : {};
    lib.writeJsonSorted(opts.write, tc.mergeCounts(existing, actual, otherLists(listKey)));
    console.log(`test counts written to ${opts.write}: ${tc.compact(actual)}`);
    return 0;
  }

  if (!opts.baseline) throw new Error("--baseline is required");
  const base = lib.readJsonSpec(opts.baseline);
  const { ref } = lib.parseRefSpec(opts.baseline);
  if (ref && base.source.includes("working tree")) console.log(`test counts: no baseline on ${ref} yet (first run)`);
  const master = base.data || {};
  let failed = false;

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
  judge(tc.countRegressions(master, actual), "Test-count-decrease");
  const projects = projectsOf(opts);
  if (projects && ref) {
    const baseList = baseProjectList(ref, listKey);
    if (baseList) judge(tc.droppedProjects(baseList, projects, master), "Test-count-decrease");
    else console.log(`test counts: no project list on ${ref} yet (first run)`);
  }
  judge(tc.skipGrowth(master, actual), "Test-skip");

  let committed = master;
  if (opts.exact) {
    committed = fs.existsSync(opts.exact) ? readJson(opts.exact) : {};
    const mismatches = tc.countMismatches(committed, actual);
    if (mismatches.length) {
      for (const m of mismatches) console.log(m);
      console.log("(run npm run counts:update, or paste the measured values into docs/handoff/test-baseline.json)");
      failed = true;
    }
  }

  lib.appendSummary(summaryTable(master, committed, actual));
  console.log(`test counts: ${failed ? "FAIL" : "OK"} (${tc.compact(actual)})`);
  return failed ? 1 : 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
