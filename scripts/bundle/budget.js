// Bundle budget: gzip (level 9) of the main script, all scripts and all styles of a production build.
// Pure functions; only measureBuild reads the disk. CommonJS, no dependencies.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const METRICS = ["mainJsGzip", "totalJsGzip", "totalCssGzip"];
const LABELS = { mainJsGzip: "main.js gzip", totalJsGzip: "all js gzip", totalCssGzip: "all css gzip" };
const MAIN_JS = /^main\.[0-9a-f]+\.js$/;

function filesIn(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort();
}

// { sizes, files, node } of a build directory. `.LICENSE.txt` and `.map` files are not measured.
function measureBuild(buildDir) {
  const jsDir = path.join(buildDir, "static", "js");
  const cssDir = path.join(buildDir, "static", "css");
  const js = filesIn(jsDir, ".js");
  if (!js.some((f) => MAIN_JS.test(f))) throw new Error(`no static/js with a main script in ${buildDir}`);
  const files = [];
  const sizes = { mainJsGzip: 0, totalJsGzip: 0, totalCssGzip: 0 };
  const add = (dir, rel, f, metric) => {
    const buf = fs.readFileSync(path.join(dir, f));
    const gzip = zlib.gzipSync(buf, { level: 9 }).length;
    files.push({ file: `${rel}/${f}`, raw: buf.length, gzip });
    sizes[metric] += gzip;
    return gzip;
  };
  for (const f of js) {
    const gzip = add(jsDir, "static/js", f, "totalJsGzip");
    if (MAIN_JS.test(f)) sizes.mainJsGzip += gzip;
  }
  for (const f of filesIn(cssDir, ".css")) add(cssDir, "static/css", f, "totalCssGzip");
  return { sizes, files, node: process.version };
}

const budgetFrom = (sizes, headroomPercent = 2) =>
  Object.fromEntries(METRICS.map((m) => [m, Math.ceil(sizes[m] * (1 + headroomPercent / 100))]));

// Over budget fails, unless the base (its measured sizes) is already at least as big: then it only warns.
function checkBudget(sizes, budget, base = null) {
  const failures = [];
  const warnings = [];
  for (const m of METRICS) {
    if (sizes[m] <= budget[m]) continue;
    const text = `${LABELS[m]} ${sizes[m]} B > budget ${budget[m]} B`;
    if (base && typeof base[m] === "number" && base[m] >= sizes[m]) {
      warnings.push(`${text}, but the base is already at ${base[m]} B: this branch does not grow it`);
    } else {
      failures.push(text);
    }
  }
  return { failures, warnings };
}

// Limits that rose from the base's budget to the working one.
function budgetGrowth(baseBudget, budget) {
  return METRICS.filter((m) => budget[m] > baseBudget[m]).map(
    (m) => `budget ${LABELS[m]} ${baseBudget[m]} B -> ${budget[m]} B`,
  );
}

module.exports = { METRICS, LABELS, measureBuild, budgetFrom, checkBudget, budgetGrowth };
