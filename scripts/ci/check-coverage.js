#!/usr/bin/env node
// Coverage floor gate (lines, statements, functions, branches).
//   node scripts/ci/check-coverage.js --summary <coverage-summary.json> [--baseline <path|ref:path>] [--against <ref>]
//     [--base-summary <file>] [--update]
// --update writes the floor (measured minus 0.2 points) to the baseline file. Exit 0 pass, 1 below the floor (or a
// floor lowered against the base) without a Coverage-drop trailer, 2 usage error or unreadable input.
const fs = require("node:fs");
const path = require("node:path");
const lib = require("./lib");
const cov = require("./coverage");

const BASELINE_FILE = "docs/handoff/coverage-baseline.json";
const VALUE_FLAGS = ["--summary", "--baseline", "--against", "--base-summary"];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--update") out.update = true;
    else if (VALUE_FLAGS.includes(a)) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = argv[(i += 1)];
    } else throw new Error(`unknown argument ${a}`);
  }
  return out;
}

const readTotals = (file) => cov.totalsOf(JSON.parse(fs.readFileSync(file, "utf8")));

function table(baseline, base, totals) {
  const cell = (v) => (typeof v === "number" ? `${v}%` : "-");
  const rows = cov.METRICS.map(
    (m) => `| ${m} | ${cell(baseline.floor[m])} | ${cell(base && base[m])} | ${cell(totals[m])} |`,
  );
  return ["### Coverage", "", "| Metric | floor | base | this branch |", "|---|---|---|---|", ...rows].join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.summary) {
    console.error("usage: check-coverage.js --summary <coverage-summary.json> [--baseline <spec>] [--against <ref>] [--base-summary <file>] [--update]");
    return 2;
  }
  const totals = readTotals(opts.summary);

  if (opts.update) {
    const baseline = cov.baselineFrom(totals);
    lib.writeJsonSorted(path.join(lib.ROOT, BASELINE_FILE), baseline);
    const f = baseline.floor;
    console.log(
      `coverage floor written: lines ${f.lines}%, statements ${f.statements}%, functions ${f.functions}%, branches ${f.branches}% (measured − ${cov.MARGIN})`,
    );
    return 0;
  }

  const spec = opts.baseline || BASELINE_FILE;
  const loaded = lib.readJsonSpec(spec);
  if (!loaded.data || !loaded.data.floor) {
    console.error(`no coverage floor at ${spec} (record one with npm run coverage:update)`);
    return 2;
  }
  const baseline = loaded.data;

  let baseTotals = null;
  if (opts["base-summary"]) {
    if (fs.existsSync(opts["base-summary"])) baseTotals = readTotals(opts["base-summary"]);
    else console.log("coverage: no base measurement (cache miss): the floor alone decides");
  }

  const reasons = opts.against ? lib.trailerValues(lib.commitBodies(opts.against), "Coverage-drop") : [];
  let failed = 0;
  let lowered = 0;
  const judge = (findings, isDrop = false) => {
    for (const f of findings) {
      if (reasons.length) console.log(`::warning::${f} (Coverage-drop: ${reasons.join("; ")})`);
      else {
        console.log(f);
        failed += 1;
        if (isDrop) lowered += 1;
      }
    }
    if (findings.length && opts.against && !reasons.length) {
      console.log("(allow with a Coverage-drop: <reason> trailer in a commit of this branch)");
    }
  };

  if (opts.against) {
    const onBase = lib.readJsonSpec(`${opts.against}:${BASELINE_FILE}`);
    if (!onBase.data || onBase.source.includes("working tree")) console.log(`coverage: no floor on ${opts.against} yet (first run)`);
    else judge(cov.floorDrops(onBase.data, baseline), true);
  }

  const { failures, warnings, notices } = cov.coverageCheck(baseline, totals, baseTotals);
  for (const w of warnings) console.log(`::warning::${w}`);
  judge(failures);
  for (const n of notices) console.log(`::notice::${n}`);

  const text = table(baseline, baseTotals, totals);
  console.log(text);
  lib.appendSummary(text);
  if (!failed) console.log("coverage: OK");
  else {
    const below = failed - lowered;
    console.log(`coverage: FAIL (${below} below the floor${lowered ? `, ${lowered} floors lowered without a trailer` : ""})`);
  }
  return failed ? 1 : 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
