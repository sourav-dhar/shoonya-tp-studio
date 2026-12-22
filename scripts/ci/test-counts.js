// Pure functions of the test-count ratchet: counts from Jest and Playwright JSON, and their comparisons.
// Counts shape: { jest?: number, playwright?: { [project]: number }, skipped?: { jest?: number, playwright?: { [project]: number } } }

function jestCounts(report) {
  return { total: report.numTotalTests, skipped: (report.numPendingTests || 0) + (report.numTodoTests || 0) };
}

// Visits every test entry of a Playwright JSON report (suites[].specs[].tests[], recursing into suites[]).
function eachTest(report, fn) {
  const walk = (suite) => {
    for (const spec of suite.specs || []) for (const t of spec.tests || []) fn(t);
    for (const child of suite.suites || []) walk(child);
  };
  for (const suite of report.suites || []) walk(suite);
}

function playwrightCounts(report) {
  const counts = {};
  eachTest(report, (t) => {
    counts[t.projectName] = (counts[t.projectName] || 0) + 1;
  });
  return counts;
}

// A project with no skipped test still appears, with 0.
function playwrightSkipped(report) {
  const counts = {};
  eachTest(report, (t) => {
    counts[t.projectName] = (counts[t.projectName] || 0) + (t.status === "skipped" ? 1 : 0);
  });
  return counts;
}

// Compares number-or-map fields `pick(a)` and `pick(b)`; calls fn(label, before, after) for every kind/project in both.
function eachShared(a, b, pick, fn) {
  const [x, y] = [pick(a), pick(b)];
  if (typeof x === "number" && typeof y === "number") fn("jest", x, y);
  const [px, py] = [pick(a, "playwright"), pick(b, "playwright")];
  if (px && py) {
    for (const project of Object.keys(px)) {
      // a saved skipped count may be null (never measured): nothing is compared with it
      if (Object.prototype.hasOwnProperty.call(py, project) && typeof px[project] === "number") fn(`playwright ${project}`, px[project], py[project]);
    }
  }
}

const totalsOf = (c, kind) => (kind === "playwright" ? c.playwright : c.jest);
const skippedOf = (c, kind) => {
  const s = c.skipped || {};
  return kind === "playwright" ? s.playwright : s.jest;
};

// Totals that fell.
function countRegressions(baseline, actual) {
  const out = [];
  eachShared(baseline, actual, totalsOf, (label, a, b) => {
    if (b < a) out.push(`${label}: ${a} -> ${b}`);
  });
  return out;
}

// Skipped counts that rose.
function skipGrowth(baseline, actual) {
  const out = [];
  eachShared(baseline, actual, skippedOf, (label, a, b) => {
    if (b > a) out.push(`skipped ${label}: ${a} -> ${b}`);
  });
  return out;
}

// Every kind and project measured must equal the committed value (totals first, then skipped counts).
function countMismatches(committed, actual) {
  const out = [];
  const one = (prefix, label, want, got) => {
    if (want !== got) out.push(`${prefix}${label}: committed ${want === undefined ? "none" : want}, measured ${got}`);
  };
  if (typeof actual.jest === "number") one("", "jest", committed.jest, actual.jest);
  for (const [p, n] of Object.entries(actual.playwright || {})) {
    one("", `playwright ${p}`, (committed.playwright || {})[p], n);
  }
  const cs = committed.skipped || {};
  const as = actual.skipped || {};
  if (typeof as.jest === "number") one("skipped ", "jest", cs.jest, as.jest);
  for (const [p, n] of Object.entries(as.playwright || {})) {
    one("skipped ", `playwright ${p}`, (cs.playwright || {})[p], n);
  }
  return out;
}

// Seeds every listed Playwright project with 0 in the measured counts, so a project that lost ALL its tests (and so
// no longer appears in a report) is seen as 0 instead of being skipped by the comparisons. Only kinds that were
// measured are seeded.
function withProjects(actual, projects) {
  const out = JSON.parse(JSON.stringify(actual));
  if (out.playwright) for (const p of projects) if (!(p in out.playwright)) out.playwright[p] = 0;
  if (out.skipped && out.skipped.playwright) {
    for (const p of projects) if (!(p in out.skipped.playwright)) out.skipped.playwright[p] = 0;
  }
  return out;
}

// Projects the base ran and counted that this branch's project list no longer runs ("narrowing"): each needs the
// Test-count-decrease trailer, like a fall in a total.
function droppedProjects(baseProjects, projects, baseCounts) {
  const out = [];
  for (const p of baseProjects) {
    if (!projects.includes(p)) {
      const n = baseCounts && baseCounts.playwright && p in baseCounts.playwright ? baseCounts.playwright[p] : "?";
      out.push(`playwright ${p}: ${n} -> not run`);
    }
  }
  return out;
}

// Merges measured kinds into a counts object; unmeasured kinds are kept, a measured kind replaces the old one. `keep`
// names the Playwright projects of the OTHER named lists (mocked, real): a run measures only its own list, so their
// counts stay; any project in neither is dropped.
function mergeCounts(existing, actual, keep = []) {
  const out = JSON.parse(JSON.stringify(existing || {}));
  const playwright = (old, measured) => {
    const kept = Object.fromEntries(Object.entries(old || {}).filter(([project]) => keep.includes(project)));
    return { ...kept, ...measured };
  };
  if (typeof actual.jest === "number") out.jest = actual.jest;
  if (actual.playwright) out.playwright = playwright(out.playwright, actual.playwright);
  if (actual.skipped) {
    out.skipped = out.skipped || {};
    if (typeof actual.skipped.jest === "number") out.skipped.jest = actual.skipped.jest;
    if (actual.skipped.playwright) out.skipped.playwright = playwright(out.skipped.playwright, actual.skipped.playwright);
  }
  return out;
}

function compact(c) {
  const parts = [];
  if (typeof c.jest === "number") parts.push(`jest ${c.jest}`);
  for (const [p, n] of Object.entries(c.playwright || {})) parts.push(`${p} ${n}`);
  const s = c.skipped || {};
  if (typeof s.jest === "number") parts.push(`jest skipped ${s.jest}`);
  for (const [p, n] of Object.entries(s.playwright || {})) parts.push(`${p} skipped ${n === null ? "unknown" : n}`);
  return parts.join(", ");
}

module.exports = {
  jestCounts,
  playwrightCounts,
  playwrightSkipped,
  countRegressions,
  skipGrowth,
  countMismatches,
  withProjects,
  droppedProjects,
  mergeCounts,
  compact,
};
