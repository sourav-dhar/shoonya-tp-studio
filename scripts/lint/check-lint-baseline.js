#!/usr/bin/env node
// ESLint ratchet over src/: no file may gain a problem of any rule (errors, warnings, security suppressions) beyond the
// committed baseline, and the committed baseline may not grow against a base ref without a trailer.
//   node scripts/lint/check-lint-baseline.js                    compare with scripts/lint/eslint-baseline.json
//   node scripts/lint/check-lint-baseline.js --update           rewrite the baseline from the current code
//   node scripts/lint/check-lint-baseline.js --against <ref>    also compare the committed baseline with <ref>'s
const fs = require("node:fs");
const path = require("node:path");
const { ESLint } = require("eslint");
const { summarize, compareLint, baselineGrowth, totals } = require("./compare");
const lib = require("../ci/lib");

const ROOT = lib.ROOT;
const BASELINE = "scripts/lint/eslint-baseline.json";
const EXTENSIONS = [".js", ".jsx", ".mjs", ".cjs"];

function args(argv) {
  const out = { update: false, against: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--update") out.update = true;
    else if (argv[i] === "--against") out.against = argv[(i += 1)];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return out;
}

function table(rows, findings) {
  const [reg, imp, files, errors, warnings] = rows;
  const lines = [
    "### ESLint ratchet",
    "",
    "| Regressions | Improvements | Baseline files | Errors | Warnings |",
    "|---|---|---|---|---|",
    `| ${reg} | ${imp} | ${files} | ${errors} | ${warnings} |`,
  ];
  if (findings.length) {
    lines.push("", ...findings.slice(0, 50).map((f) => `- ${f}`));
    if (findings.length > 50) lines.push(`- ... and ${findings.length - 50} more`);
  }
  return lines.join("\n");
}

async function main() {
  const opts = args(process.argv.slice(2));
  // Two passes: the normal one, and one that ignores inline configuration, so a `/* eslint no-eval: "off" */` or
  // `/* eslint-disable */` in a file cannot hide a security rule from the ratchet.
  const normal = await new ESLint({ cwd: ROOT, extensions: EXTENSIONS }).lintFiles(["src"]);
  const strict = await new ESLint({ cwd: ROOT, extensions: EXTENSIONS, allowInlineConfig: false }).lintFiles(["src"]);
  const current = summarize(normal, ROOT, strict);
  const t = totals(current);

  if (opts.update) {
    lib.writeJsonSorted(path.join(ROOT, BASELINE), { totals: t, files: current.files });
    console.log(
      `lint baseline written: ${t.files} files with problems, ${t.errors} errors, ${t.warnings} warnings, ${t.suppressedSecurity} security suppressions`
    );
    return 0;
  }

  const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, BASELINE), "utf8"));
  const { failures, improvements } = compareLint(baseline, current);
  const findings = [];
  let exit = 0;

  for (const f of failures) {
    console.log(`regression: ${f}`);
    findings.push(`regression: ${f}`);
  }
  for (const i of improvements) {
    console.log(`improvement: ${i}`);
    findings.push(`improvement: ${i}`);
  }

  if (opts.against) {
    const onRef = lib.readJsonSpec(`${opts.against}:${BASELINE}`);
    if (onRef.data === null || onRef.source.includes("working tree")) {
      console.log(`lint: no baseline on ${opts.against} yet (first run)`);
    } else {
      const growth = baselineGrowth(onRef.data, baseline, lib.renamedFiles(opts.against));
      if (growth.length) {
        const reasons = lib.trailerValues(lib.commitBodies(opts.against), "Lint-baseline-growth");
        if (reasons.length) {
          for (const g of growth) console.log(`::warning::${g} (Lint-baseline-growth: ${reasons.join("; ")})`);
          findings.push(...growth.map((g) => `growth allowed by trailer: ${g}`));
        } else {
          for (const g of growth) console.log(`growth: ${g}`);
          findings.push(...growth.map((g) => `growth: ${g}`));
          console.log("the committed baseline grew against " + opts.against + " (add a Lint-baseline-growth: <reason> commit trailer to allow it)");
          exit = 1;
        }
      }
    }
  }

  if (failures.length) exit = 1;
  if (improvements.length) console.log("run npm run lint:baseline to lock them in");
  console.log(`lint: ${exit === 0 ? "OK" : "FAIL"} (${failures.length} regressions, ${improvements.length} improvements)`);
  lib.appendSummary(table([failures.length, improvements.length, t.files, t.errors, t.warnings], findings));
  return exit;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(2);
  }
);
