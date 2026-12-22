// The base side of the test-count ratchet (3.0-10c): what a master run saves for later pull requests, and what a base
// must hold to be one. Counts shape: see test-counts.js.
const lib = require("./lib");

// A ref with this file has a master run that saves its counts in the Actions cache; before it, the counts were a
// committed file. Read from the ref, so a branch cannot change the answer for its own base.
const HELPER = "scripts/ci/wait-base-cache.js";

function onRef(ref, file, { cwd } = {}) {
  if (!lib.refExists(ref, { cwd })) throw new Error(`cannot read the base ref '${ref}' (does it exist? CI needs fetch-depth: 0)`);
  try {
    lib.git(["cat-file", "-e", `${ref}:${file}`], { cwd });
    return true;
  } catch (_) {
    return false;
  }
}

// The Playwright projects the ref runs (package.json config[key]), or null when it has none (that list's first run).
function baseProjectList(ref, key, { cwd } = {}) {
  if (!onRef(ref, "package.json", { cwd })) return null;
  const pkg = JSON.parse(lib.git(["show", `${ref}:package.json`], { cwd }));
  const list = String((pkg.config && pkg.config[key]) || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : null;
}

const clone = (v) => JSON.parse(JSON.stringify(v));

// What a finished master run saves: its measurement, except that a fall in a total or a rise in a skipped count which
// no trailer acknowledges keeps the base's value (a pull request checked against an older base and merged later).
function floorCounts(base, actual, { allowDecrease, allowSkip }) {
  const out = clone(actual);
  const bs = base.skipped || {};
  const os = out.skipped || {};
  // keeps the stricter of the two for every count both sides hold
  const hold = (b, t, stricter, keys = Object.keys(t || {})) => {
    for (const k of keys) {
      if (b && t && typeof b[k] === "number" && typeof t[k] === "number") t[k] = stricter(b[k], t[k]);
    }
  };
  if (!allowDecrease) {
    hold(base, out, Math.max, ["jest"]);
    hold(base.playwright, out.playwright, Math.max);
  }
  if (!allowSkip) {
    hold(bs, os, Math.min, ["jest"]);
    hold(bs.playwright, os.playwright, Math.min);
  }
  return out;
}

// What a master run whose tests did not succeed saves: the base carried forward, raised where more tests were listed.
// Nothing is lowered and no skipped count moves: a partial run is not a measurement.
function joinCounts(base, actual) {
  const out = clone(base);
  if (typeof actual.jest === "number") out.jest = Math.max(actual.jest, typeof out.jest === "number" ? out.jest : 0);
  for (const [p, n] of Object.entries(actual.playwright || {})) {
    out.playwright = out.playwright || {};
    out.playwright[p] = Math.max(n, out.playwright[p] || 0);
  }
  return out;
}

// What the base should hold for this measurement and does not. `required`: the measured projects the base itself runs.
function missingFromBase(base, actual, required) {
  const out = [];
  const bs = base.skipped || {};
  const as = actual.skipped || {};
  const has = (o, k) => !!o && typeof o[k] === "number";
  if (typeof actual.jest === "number" && !has(base, "jest")) out.push("jest");
  if (typeof as.jest === "number" && !has(bs, "jest")) out.push("skipped jest");
  for (const p of required) if (has(actual.playwright, p) && !has(base.playwright, p)) out.push(`playwright ${p}`);
  for (const p of required) if (has(as.playwright, p) && !has(bs.playwright, p)) out.push(`skipped playwright ${p}`);
  return out;
}

module.exports = { HELPER, onRef, baseProjectList, floorCounts, joinCounts, missingFromBase };
