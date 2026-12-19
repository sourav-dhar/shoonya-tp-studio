#!/usr/bin/env node
// Bundle budget gate (gzip level 9: main script, all scripts, all styles).
//   node scripts/bundle/check-bundle-size.js <buildDir> [--budget <path|ref:path>] [--against <ref>]
//     [--base-sizes <file>] [--json <out>] [--print]
//   node scripts/bundle/check-bundle-size.js --update <sizes.json>   (record the budget from CI's numbers)
// Exit 0 pass, 1 over budget (or a raised budget without a trailer), 2 usage error or unreadable input.
const fs = require("node:fs");
const path = require("node:path");
const lib = require("../ci/lib");
const { METRICS, LABELS, measureBuild, budgetFrom, checkBudget, budgetGrowth } = require("./budget");

const BUDGET_FILE = "scripts/bundle/budget.json";
const VALUE_FLAGS = ["--budget", "--against", "--base-sizes", "--json", "--update"];

function parseArgs(argv) {
  const out = { positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--print") out.print = true;
    else if (VALUE_FLAGS.includes(a)) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = argv[(i += 1)];
    } else if (a.startsWith("--")) throw new Error(`unknown argument ${a}`);
    else out.positional.push(a);
  }
  return out;
}

const nodeMajor = (v) => Number(String(v).replace(/^v/, "").split(".")[0]);

function update(sizesFile) {
  const recorded = JSON.parse(fs.readFileSync(sizesFile, "utf8"));
  if (nodeMajor(recorded.node) !== 22) {
    console.error(
      `${sizesFile} was measured with Node ${recorded.node}, not 22. Record the budget from CI's numbers: ` +
        "gh run download <run id> --repo sourav-dhar/shoonya-tp-studio -n bundle-sizes",
    );
    return 2;
  }
  for (const m of METRICS) {
    if (!recorded.sizes || typeof recorded.sizes[m] !== "number") throw new Error(`${sizesFile} has no sizes.${m}`);
  }
  const sizes = Object.fromEntries(METRICS.map((m) => [m, recorded.sizes[m]]));
  const budget = budgetFrom(sizes);
  lib.writeJsonSorted(path.join(lib.ROOT, BUDGET_FILE), {
    budget,
    headroomPercent: 2,
    measured: sizes,
    node: recorded.node,
  });
  console.log(
    `bundle budget written: main ${budget.mainJsGzip} B, all js ${budget.totalJsGzip} B, all css ${budget.totalCssGzip} B (measured + 2 %)`,
  );
  return 0;
}

function tables(measured, budget, base) {
  const cell = (v) => (typeof v === "number" ? `${v} B` : "-");
  const rows = METRICS.map(
    (m) => `| ${LABELS[m]} | ${cell(budget && budget[m])} | ${cell(base && base[m])} | ${cell(measured.sizes[m])} |`,
  );
  const largest = [...measured.files].sort((a, b) => b.gzip - a.gzip).slice(0, 5);
  return [
    "### Bundle size (gzip level 9)",
    "",
    "| Measure | budget | base | this build |",
    "|---|---|---|---|",
    ...rows,
    "",
    "| Largest files | gzip |",
    "|---|---|",
    ...largest.map((f) => `| ${f.file} | ${f.gzip} B |`),
  ].join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.update) return update(opts.update);
  if (opts.positional.length !== 1) {
    console.error("usage: check-bundle-size.js <buildDir> [--budget <spec>] [--against <ref>] [--base-sizes <file>] [--json <out>] [--print]");
    return 2;
  }

  const measured = measureBuild(opts.positional[0]);
  if (opts.json) lib.writeJsonSorted(opts.json, measured);
  if (nodeMajor(process.versions.node) !== 22) {
    console.log(`bundle: local Node ${process.versions.node}: sizes are advisory, CI (Node 22) decides`);
  }

  let base = null;
  if (opts["base-sizes"]) {
    if (fs.existsSync(opts["base-sizes"])) base = JSON.parse(fs.readFileSync(opts["base-sizes"], "utf8")).sizes;
    else console.log("bundle: no base measurement (cache miss): the budget alone decides");
  }

  if (opts.print) {
    const text = tables(measured, null, base);
    console.log(text);
    lib.appendSummary(text);
    return 0;
  }

  const spec = opts.budget || BUDGET_FILE;
  const loaded = lib.readJsonSpec(spec);
  if (!loaded.data || !loaded.data.budget) {
    console.error(`no bundle budget at ${spec} (record one with npm run bundle:update)`);
    return 2;
  }
  const budget = loaded.data.budget;
  for (const m of METRICS) {
    if (typeof budget[m] !== "number") throw new Error(`${spec} has no budget.${m}`);
  }

  let failed = false;
  let raised = 0;
  if (opts.against) {
    const ref = opts.against;
    const onBase = lib.readJsonSpec(`${ref}:${BUDGET_FILE}`);
    if (onBase.source.includes("working tree") || !onBase.data) {
      console.log(`bundle: no budget on ${ref} yet (first run)`);
    } else {
      const growth = budgetGrowth(onBase.data.budget, budget);
      const reasons = lib.trailerValues(lib.commitBodies(ref), "Bundle-budget-raise");
      for (const g of growth) {
        if (reasons.length) console.log(`::warning::${g} (Bundle-budget-raise: ${reasons.join("; ")})`);
        else {
          console.log(g);
          failed = true;
          raised += 1;
        }
      }
      if (growth.length && !reasons.length) {
        console.log("(allow with a Bundle-budget-raise: <reason> trailer in a commit of this branch, and a decision file: npm run handoff:new -- decision --task <task-id>)");
      }
    }
  }

  const { failures, warnings } = checkBudget(measured.sizes, budget, base);
  for (const w of warnings) console.log(`::warning::${w}`);
  for (const f of failures) console.log(f);
  if (failures.length) failed = true;

  const text = tables(measured, budget, base);
  console.log(text);
  lib.appendSummary(text);
  console.log(failed ? `bundle: FAIL (${failures.length} over budget, ${raised} limits raised without a trailer)` : "bundle: OK");
  return failed ? 1 : 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
