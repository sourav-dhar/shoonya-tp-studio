#!/usr/bin/env node
// The axe and layout baselines may only shrink (3.0-6a): refuses any baseline file whose rule count grew against <ref>.
//   node scripts/ci/check-ratchet-growth.js <file>... --against <ref>
// For every file, a key's rule count higher than in <ref>:<file>, a rule that is new in a key, or a key that is new with
// counts, is growth. A <ref> that lacks the file is a first run (notice). A file that is missing, malformed or not
// canonical (sorted keys, two-space indent, trailing newline, no zero count, no empty entry) fails. A `Ratchet-growth:
// <reason>` trailer (at least 8 characters) in a commit of <ref>..HEAD turns growth into a warning (a dependency upgrade can add axe rules no
// screen change caused; same pattern as Lint-baseline-growth, P-33). Exit 0 pass, 1 growth or a bad file, 2 usage error
// or an unreadable <ref> (a ratchet never passes because its base could not be read).
const fs = require("node:fs");
const path = require("node:path");
const lib = require("./lib");
const r = require("../../e2e/support/ratchet");

const TRAILER = "Ratchet-growth";
// A hint that the reason says something, not a control: anyone can write eight characters.
const MIN_REASON = 8;
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function parseArgs(argv) {
  const files = [];
  let against = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--against") {
      if (i + 1 >= argv.length) throw new Error("--against needs a ref");
      against = argv[(i += 1)];
    } else if (a.startsWith("--")) throw new Error(`unknown argument ${a}`);
    else files.push(a);
  }
  if (!files.length) throw new Error("give at least one baseline file");
  if (!against) throw new Error("give --against <ref>");
  return { files, against };
}

// Growth of `current` over `base`: "<file> <key> <rule>: <before> -> <after>", sorted.
function growthOf(file, base, current) {
  const out = [];
  for (const key of Object.keys(current).sort()) {
    const before = has(base, key) ? base[key] : {};
    for (const rule of Object.keys(current[key]).sort()) {
      const b = has(before, rule) ? before[rule] : 0;
      if (current[key][rule] > b) out.push(`${file} ${key} ${rule}: ${b} -> ${current[key][rule]}`);
    }
  }
  return out;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`${err.message}\nusage: check-ratchet-growth.js <file>... --against <ref>`);
    return 2;
  }
  if (!lib.refExists(opts.against)) {
    console.error(`cannot read the base ref '${opts.against}' (does it exist? CI needs fetch-depth: 0)`);
    return 2;
  }

  const bad = [];
  const growth = [];
  const notes = [];
  for (const file of opts.files) {
    const abs = path.resolve(lib.ROOT, file);
    if (!fs.existsSync(abs)) {
      bad.push(`${file}: the file is missing`);
      continue;
    }
    const text = fs.readFileSync(abs, "utf8");
    let current;
    try {
      current = JSON.parse(text);
    } catch (err) {
      bad.push(`${file}: not valid JSON (${err.message})`);
      continue;
    }
    const problems = r.validateBaseline(current);
    if (problems.length) {
      bad.push(...problems.map((p) => `${file}: ${p}`));
      continue;
    }
    if (!r.isCanonical(text)) bad.push(`${file}: not canonical (sorted keys, two-space indent, trailing newline): rewrite it with npm run ratchet:apply`);

    const onBase = lib.readJsonSpec(`${opts.against}:${file}`);
    // lib.readJsonSpec falls back to the working-tree file when <ref> lacks it and says so in `source`.
    const firstRun = onBase.source.includes("working tree");
    if (onBase.data !== null && !firstRun) {
      const baseProblems = r.validateBaseline(onBase.data);
      if (baseProblems.length) throw new Error(`${opts.against}:${file} is malformed: ${baseProblems.join("; ")}`);
    }
    if (onBase.data === null || firstRun) {
      notes.push(`ratchet growth: no ${file} on ${opts.against} yet (first run)`);
      continue;
    }
    growth.push(...growthOf(file, onBase.data, current));
  }

  for (const n of notes) console.log(`::notice::${n}`);
  for (const b of bad) console.log(`bad file: ${r.esc(b)}`);

  let failed = bad.length > 0;
  const findings = [...bad.map((b) => `bad file: ${r.esc(b)}`)];
  if (growth.length) {
    const given = lib.trailerValues(lib.commitBodies(opts.against), TRAILER);
    const reasons = given.filter((reason) => reason.length >= MIN_REASON);
    if (given.length && !reasons.length) console.log(`a ${TRAILER}: reason needs at least ${MIN_REASON} characters (got: ${given.map((g) => `'${r.esc(g)}'`).join(", ")})`);
    if (reasons.length) {
      for (const g of growth) console.log(`::warning::${g} (${TRAILER}: ${reasons.join("; ")})`);
      findings.push(...growth.map((g) => `growth allowed by trailer: ${g}`));
    } else {
      for (const g of growth) console.log(`growth: ${g}`);
      findings.push(...growth.map((g) => `growth: ${g}`));
      console.log(`the committed baseline grew against ${opts.against} (add a ${TRAILER}: <reason> commit trailer to allow it)`);
      failed = true;
    }
  }

  console.log(`ratchet growth: ${failed ? "FAIL" : "OK"} (${growth.length} grown, ${bad.length} bad files)`);
  lib.appendSummary(
    ["### Axe and layout baselines", "", `Growth: ${growth.length}, bad files: ${bad.length}`, ...findings.slice(0, 50).map((f) => `- ${f}`)].join("\n"),
  );
  return failed ? 1 : 0;
}

try {
  process.exit(main());
} catch (err) {
  console.error(r.esc(err.message));
  process.exit(2);
}
