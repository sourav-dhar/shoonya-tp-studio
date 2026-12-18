// Coverage floor: pure functions over Istanbul's json-summary. CommonJS, no dependencies.
const METRICS = ["lines", "statements", "functions", "branches"];
const MARGIN = 0.2;

const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// { lines, statements, functions, branches } percentages of a coverage-summary.json (its `total`).
function totalsOf(summary) {
  const out = {};
  for (const m of METRICS) {
    const pct = summary && summary.total && summary.total[m] && summary.total[m].pct;
    if (typeof pct !== "number" || Number.isNaN(pct)) throw new Error(`coverage summary has no total.${m}.pct`);
    out[m] = pct;
  }
  return out;
}

// The floor of each metric is the measurement minus the margin (points), stored as the floor itself.
function baselineFrom(totals, margin = MARGIN) {
  const floor = {};
  const measured = {};
  for (const m of METRICS) {
    floor[m] = round2(totals[m] - margin);
    measured[m] = totals[m];
  }
  return { floor, margin, measured };
}

// Below the floor fails, unless the base (its measured totals) is equally low or lower: then it only warns.
// A rise of at least the margin over the recorded measurement is a notice (improvements are never forced).
function coverageCheck(baseline, totals, baseTotals = null) {
  const failures = [];
  const warnings = [];
  const notices = [];
  for (const m of METRICS) {
    if (totals[m] < baseline.floor[m]) {
      const text = `${m} ${totals[m]}% < floor ${baseline.floor[m]}%`;
      if (baseTotals && typeof baseTotals[m] === "number" && totals[m] >= baseTotals[m]) {
        warnings.push(`${text}, but the base is at ${baseTotals[m]}%: this branch does not lower it`);
      } else {
        failures.push(text);
      }
    } else {
      const rise = round2(totals[m] - baseline.measured[m]);
      if (rise >= baseline.margin) {
        notices.push(
          `${m} ${totals[m]}% is ${rise} points above the recorded ${baseline.measured[m]}%: run npm run coverage:update to raise the floor`,
        );
      }
    }
  }
  return { failures, warnings, notices };
}

// Floors that fell from the base's baseline to the working one.
function floorDrops(baseBaseline, baseline) {
  return METRICS.filter((m) => baseline.floor[m] < baseBaseline.floor[m]).map(
    (m) => `floor ${m} ${baseBaseline.floor[m]}% -> ${baseline.floor[m]}%`,
  );
}

module.exports = { METRICS, MARGIN, round2, totalsOf, baselineFrom, coverageCheck, floorDrops };
