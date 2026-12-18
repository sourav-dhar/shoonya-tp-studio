// Pure functions of the flaky report: which tests passed only on retry, and which of them this branch owns.

function flakyTests(report) {
  const out = [];
  const walk = (suite, titles, file) => {
    for (const spec of suite.specs || []) {
      for (const t of spec.tests || []) {
        if (t.status === "flaky") {
          out.push({ file: spec.file || file, title: [...titles, spec.title].join(" > "), project: t.projectName });
        }
      }
    }
    for (const child of suite.suites || []) walk(child, [...titles, child.title], child.file || file);
  };
  for (const top of report.suites || []) walk(top, [], top.file);
  return out;
}

// A flaky test is owned when the branch changed its spec file (paths in `changed` are repo-relative).
function splitOwned(flaky, changed, testDirPrefix = "e2e/") {
  const set = new Set(changed);
  const owned = [];
  const foreign = [];
  for (const f of flaky) (set.has(`${testDirPrefix}${f.file}`) ? owned : foreign).push(f);
  return { owned, foreign };
}

module.exports = { flakyTests, splitOwned };
