#!/usr/bin/env node
// Lists Playwright tests that passed only on retry. With --fail, exits 1 when a flaky test is in a spec file this
// branch changed; a flaky test in a spec it did not change is only warned about (it must not block an unrelated PR).
//   node scripts/ci/flaky-report.js <report.json> [--fail] [--base <ref>]
const fs = require("node:fs");
const lib = require("./lib");
const { flakyTests, splitOwned, testDirPrefix } = require("./flaky");

function main() {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith("--") && argv[argv.indexOf(a) - 1] !== "--base");
  const fail = argv.includes("--fail");
  const bi = argv.indexOf("--base");
  const base = bi === -1 ? "origin/master" : argv[bi + 1];

  if (!file || !fs.existsSync(file)) {
    // With --fail (pull requests) a missing report means the e2e run produced nothing: not a pass.
    console.log("flaky: no report");
    return fail ? 2 : 0;
  }
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  const flaky = flakyTests(report);
  const testDir = testDirPrefix(report);
  let changed = [];
  try {
    changed = lib.changedFiles(base);
  } catch (err) {
    console.log(`flaky: cannot list changed files against ${base} (${err.message.split("\n")[0]})`);
    // Without --fail this is informational; with --fail an unreadable base must not turn into "no spec is owned".
    if (fail) return 2;
  }
  const { owned, foreign } = splitOwned(flaky, changed, testDir);
  const ownedSet = new Set(owned);

  for (const f of flaky) {
    console.log(`::warning file=${testDir}${f.file},title=Flaky test::${f.project} ${f.title} passed only on retry`);
  }
  const rows = flaky.map((f) => `| ${f.project} | ${f.file} | ${f.title} | ${ownedSet.has(f) ? "yes" : "no"} |`);
  lib.appendSummary(
    ["### Flaky tests (passed only on retry)", "", "| Project | File | Test | Spec changed by this branch |", "|---|---|---|---|", ...rows].join("\n")
  );
  if (flaky.length) {
    console.log("| Project | File | Test | Spec changed by this branch |");
    for (const r of rows) console.log(r);
  }

  if (fail && owned.length) {
    console.log(`flaky: FAIL (${owned.length} flaky in specs this branch changes)`);
    return 1;
  }
  console.log(
    `flaky: OK (${flaky.length} flaky; ${foreign.length} in specs this branch does not change: record the issue (npm run handoff:new -- issue --task <task-id>) and quarantine per TESTING.md)`
  );
  return 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
