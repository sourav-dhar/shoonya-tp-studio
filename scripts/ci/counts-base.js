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

const has = (o, k) => !!o && typeof o[k] === "number";
// A skipped count may be null: listed, never measured. It is present, and nothing is compared with it.
const listed = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

// What a finished master run saves: its measurement, except that a fall in a total or a rise in a skipped count which
// no trailer acknowledges keeps the base's value (a pull request checked against an older base and merged later). A
// Playwright project the run no longer lists stays too, until a Test-count-decrease trailer lets it go.
function floorCounts(base, actual, { allowDecrease, allowSkip }) {
  const out = clone(actual);
  const bs = base.skipped || {};
  const os = out.skipped || {};
  // keeps the stricter of the two for every count both sides hold
  const hold = (b, t, stricter, keys = Object.keys(t || {})) => {
    for (const k of keys) if (has(b, k) && has(t, k)) t[k] = stricter(b[k], t[k]);
  };
  if (!allowDecrease) {
    hold(base, out, Math.max, ["jest"]);
    hold(base.playwright, out.playwright, Math.max);
    for (const [p, n] of Object.entries((out.playwright && base.playwright) || {})) {
      if (p in out.playwright) continue;
      out.playwright[p] = n;
      if (os.playwright && listed(bs.playwright, p)) os.playwright[p] = bs.playwright[p];
    }
  }
  if (!allowSkip) {
    hold(bs, os, Math.min, ["jest"]);
    hold(bs.playwright, os.playwright, Math.min);
  }
  return out;
}

// What a master run whose tests did not succeed saves: the base carried forward, raised where more tests were listed. A
// total falls, or a skipped count rises, only with its trailer (never a Jest total when a suite could not load: that is
// not a count). A total the base lacks is taken from the run; a skipped count it lacks is null (unknown): a run that did
// not succeed does not measure skips, and a zero from it would turn the green re-run red.
function joinCounts(base, actual, { allowDecrease = false, allowSkip = false, jestPartial = false } = {}) {
  const out = clone(base);
  const bs = base.skipped || {};
  const as = actual.skipped || {};
  const total = (before, after, partial) => {
    if (typeof before !== "number") return after;
    return allowDecrease && !partial ? after : Math.max(before, after);
  };
  const skip = (before, after) => {
    if (typeof before !== "number") return null;
    return allowSkip && typeof after === "number" ? Math.max(before, after) : before;
  };
  if (typeof actual.jest === "number") {
    out.jest = total(out.jest, actual.jest, jestPartial);
    out.skipped = { ...out.skipped, jest: skip(bs.jest, as.jest) };
  }
  for (const [p, n] of Object.entries(actual.playwright || {})) {
    out.playwright = { ...out.playwright, [p]: total((out.playwright || {})[p], n) };
    out.skipped = out.skipped || {};
    out.skipped.playwright = { ...out.skipped.playwright, [p]: skip((bs.playwright || {})[p], (as.playwright || {})[p]) };
  }
  return out;
}

// What the base should hold for this measurement and does not. `required`: the measured projects the base itself runs.
function missingFromBase(base, actual, required) {
  const out = [];
  const bs = base.skipped || {};
  const as = actual.skipped || {};
  if (typeof actual.jest === "number" && !has(base, "jest")) out.push("jest");
  if (typeof as.jest === "number" && !listed(bs, "jest")) out.push("skipped jest");
  for (const p of required) if (has(actual.playwright, p) && !has(base.playwright, p)) out.push(`playwright ${p}`);
  for (const p of required) if (has(as.playwright, p) && !listed(bs.playwright, p)) out.push(`skipped playwright ${p}`);
  return out;
}

module.exports = { HELPER, onRef, baseProjectList, floorCounts, joinCounts, missingFromBase };
