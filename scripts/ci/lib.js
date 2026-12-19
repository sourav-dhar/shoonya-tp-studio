// Shared helpers for the CI scripts (git, trailers, job summary, sorted JSON). CommonJS, no dependencies.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

// CI_REPO_ROOT points the scripts at another checkout (their own tests use a temporary repository).
const ROOT = process.env.CI_REPO_ROOT || path.resolve(__dirname, "..", "..");

function git(args, { cwd = ROOT } = {}) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

// "origin/master:docs/x.json" -> { ref: "origin/master", path: "docs/x.json" }; no colon -> ref null.
function parseRefSpec(spec) {
  const i = spec.indexOf(":");
  if (i === -1) return { ref: null, path: spec };
  return { ref: spec.slice(0, i), path: spec.slice(i + 1) };
}

// True when `ref` resolves to a commit.
function refExists(ref, { cwd = ROOT } = {}) {
  try {
    git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd });
    return true;
  } catch (_) {
    return false;
  }
}

// Reads JSON from a ref (git show) or the working tree.
//  - a ref that does not resolve THROWS: a ratchet must never pass because its base could not be read;
//  - a file that is absent on the ref (the first PR that adds it) falls back to the working-tree file, marked
//    "(working tree: not on <ref> yet)";
//  - malformed JSON always throws; a missing file everywhere gives data null.
function readJsonSpec(spec, { cwd = ROOT } = {}) {
  const { ref, path: file } = parseRefSpec(spec);
  const working = path.resolve(cwd, file);
  if (ref === null) {
    if (!fs.existsSync(working)) return { data: null, source: file };
    return { data: JSON.parse(fs.readFileSync(working, "utf8")), source: file };
  }
  if (!refExists(ref, { cwd })) throw new Error(`cannot read the base ref '${ref}' (does it exist? CI needs fetch-depth: 0)`);
  let onRef = null;
  try {
    git(["cat-file", "-e", `${ref}:${file}`], { cwd });
    onRef = true;
  } catch (_) {
    onRef = false;
  }
  if (onRef) return { data: JSON.parse(git(["show", `${ref}:${file}`], { cwd })), source: `${ref}:${file}` };
  if (fs.existsSync(working)) {
    return {
      data: JSON.parse(fs.readFileSync(working, "utf8")),
      source: `${file} (working tree: not on ${ref} yet)`,
    };
  }
  return { data: null, source: `${ref}:${file}` };
}

// Values of "<name>: <value>" lines in commit bodies. A trailer with only blanks after the colon is not a reason and is
// not returned, so no escape hatch opens on an empty one.
function trailerValues(bodies, name) {
  const re = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:[ \\t]*(.+)$`, "gm");
  const out = [];
  for (const body of bodies) {
    for (const m of body.matchAll(re)) {
      const value = m[1].trim();
      if (value) out.push(value);
    }
  }
  return out;
}

// Bodies of the commits a branch adds to baseRef (merge commits excluded).
function commitBodies(baseRef, { cwd = ROOT } = {}) {
  const out = git(["log", "--no-merges", "--format=%B%x00", `${baseRef}..HEAD`], { cwd });
  return out.split("\0").map((s) => s.trim()).filter(Boolean);
}

function changedFiles(baseRef, { cwd = ROOT } = {}) {
  return git(["diff", "--name-only", `${baseRef}...HEAD`], { cwd }).split("\n").filter(Boolean);
}

// "R100\told\tnew" lines -> { new: old }.
function parseRenames(nameStatus) {
  const map = {};
  for (const line of nameStatus.split("\n")) {
    const parts = line.split("\t");
    if (/^R\d*$/.test(parts[0]) && parts.length >= 3) map[parts[2]] = parts[1];
  }
  return map;
}

function renamedFiles(baseRef, { cwd = ROOT } = {}) {
  return parseRenames(git(["diff", "-M", "--name-status", `${baseRef}...HEAD`], { cwd }));
}

function appendSummary(markdown) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = sortKeys(value[k]);
    return out;
  }
  return value;
}

function writeJsonSorted(file, object) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(sortKeys(object), null, 2)}\n`);
}

module.exports = {
  ROOT,
  git,
  parseRefSpec,
  refExists,
  readJsonSpec,
  trailerValues,
  commitBodies,
  changedFiles,
  parseRenames,
  renamedFiles,
  appendSummary,
  writeJsonSorted,
};
