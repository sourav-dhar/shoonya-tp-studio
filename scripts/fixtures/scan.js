#!/usr/bin/env node
// Keeps committed fixtures clean forever: every file under a root must pass the sanitiser without a finding and hold no
// leftover local origin. Runs in CI as a test (`committed fixtures contain no forbidden content`) and as a CLI:
//   node scripts/fixtures/scan.js [root] [--require-files]
//     prints `scan: root <resolved root>` (a relative root resolves against the working directory, as typed; without a
//     root: `e2e/fixtures` of this repository), then `<file> <path> <kind>` per finding (never the value) and exits 1
//     when there is one; `scan: clean (<n> files)` and 0 otherwise; exits 2 when it cannot scan at all (the root is not
//     a directory, SHOONYA_FIXTURE_DENYLIST is set but unreadable) and 1 with --require-files when the root is empty.
//
// What counts as a file: every file below the root, any extension. A `.json` file (any case) is parsed and scanned by
// path, and, like every other text file, scanned again as raw text (finding path `$raw`): a JSON parser keeps only the
// last of two duplicate keys, the raw pass still sees the first. Binary files (a NUL byte in the first 8000) are
// skipped; a symbolic link is a finding and is never followed. Anything that cannot be scanned (a read error, a file
// nested too deeply) is a finding, never a silent pass.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { sanitise, readDummySecrets, readDenylist, childPath, isSecretKey } = require("./sanitise");

const ROOT = path.join(__dirname, "..", "..");
const DEFAULT_ROOT = path.join(ROOT, "e2e", "fixtures");
const LOCAL_ORIGIN = /https?:\/\/localhost:/i;

// Findings of the sanitiser plus any local origin left in a string (the recorder rewrites them all).
function scanValue(value, opts) {
  const findings = sanitise(value, opts).findings.slice();
  const leftovers = [];
  (function walk(node, at) {
    if (typeof node === "string") {
      if (LOCAL_ORIGIN.test(node)) leftovers.push({ path: at, kind: "unsanitised-origin" });
    } else if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${at}[${i}]`));
    } else if (node !== null && typeof node === "object") {
      Object.keys(node).forEach((key, i) => {
        // name the child as the sanitiser does: by its sanitised key, or by position when the key itself is a finding
        const probe = sanitise({ [key]: 0 }, opts);
        const bad = LOCAL_ORIGIN.test(key);
        if (bad) leftovers.push({ path: at, kind: "unsanitised-origin" });
        walk(node[key], childPath(at, Object.keys(probe.body)[0], i, bad || probe.findings.length > 0));
      });
    }
  })(value, "$");
  // one finding per path and kind
  return findings.concat(leftovers.filter((l) => !findings.some((f) => f.path === l.path && f.kind === l.kind)));
}

// The raw text of a file, as one string: the sanitiser's string rules, a leftover local origin, and secret-named
// `"key": "value"` pairs (the keys of a duplicate pair are invisible to the parsed pass). Findings are at `$raw`.
function scanRawText(text, opts) {
  const kinds = new Set(sanitise(text, opts).findings.map((f) => f.kind));
  if (LOCAL_ORIGIN.test(text)) kinds.add("unsanitised-origin");
  for (const pair of text.matchAll(/"((?:[^"\\]|\\.){1,80})"\s*:\s*"((?:[^"\\]|\\.)+)"/g)) {
    let key = pair[1];
    try {
      key = JSON.parse(`"${pair[1]}"`);
    } catch (error) {
      // keep the raw spelling
    }
    if (isSecretKey(key)) kinds.add("secret-key");
  }
  return [...kinds].sort().map((kind) => ({ path: "$raw", kind }));
}

// Every file below root (sorted, relative, forward slashes). A read error is thrown, not swallowed.
function listFiles(root) {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error("the scan root is not a directory");
  const out = [];
  (function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (entry.isSymbolicLink()) out.push({ file: rel, symlink: true });
      else if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push({ file: rel, symlink: false });
    }
  })(root);
  return out;
}

function scanOne(root, item, opts) {
  const out = [];
  const add = (found) => found.forEach((f) => out.push({ file: item.file, path: f.path, kind: f.kind }));
  if (item.symlink) return [{ file: item.file, path: "$", kind: "symlink" }];
  try {
    const bytes = fs.readFileSync(path.join(root, item.file));
    if (bytes.subarray(0, 8000).includes(0)) return out;
    const text = bytes.toString("utf8");
    let parsedKinds = new Set();
    if (path.extname(item.file).toLowerCase() === ".json") {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        // the parser's message may quote the content: say only that the file is not JSON
        add([{ path: "$", kind: "invalid-json" }]);
      }
      if (parsed !== undefined) {
        const found = scanValue(parsed, opts);
        add(found);
        parsedKinds = new Set(found.map((f) => f.kind));
      }
    }
    add(scanRawText(text, opts).filter((f) => !parsedKinds.has(f.kind)));
  } catch (error) {
    // a RangeError from a file nested too deeply, or a read error: fail closed, and never quote the message
    add([{ path: "$", kind: "unscannable" }]);
  }
  return out;
}

function scanFiles(globRoot = DEFAULT_ROOT, opts) {
  const root = path.resolve(globRoot);
  return listFiles(root).flatMap((item) => scanOne(root, item, opts));
}

function main(argv) {
  const requireFiles = argv.includes("--require-files");
  const rootArg = argv.find((a) => !a.startsWith("--"));
  const root = rootArg ? path.resolve(rootArg) : DEFAULT_ROOT;
  console.log(`scan: root ${root}`);
  let files;
  let opts;
  try {
    files = listFiles(root);
    opts = { dummySecrets: readDummySecrets(), denylist: readDenylist() };
  } catch (error) {
    // the messages of these errors name a variable or say what is wrong; none quotes content
    console.error(`scan: cannot scan: ${/^(SHOONYA_FIXTURE_DENYLIST|the scan root)/.test(error.message) ? error.message : "a required file cannot be read"}`);
    return 2;
  }
  const findings = files.flatMap((item) => scanOne(root, item, opts));
  if (findings.length) {
    for (const f of findings) console.log(`${f.file} ${f.path} ${f.kind}`);
    console.log(`scan: ${findings.length} finding(s)`);
    return 1;
  }
  if (requireFiles && files.length === 0) {
    console.log("scan: no files under the root (--require-files)");
    return 1;
  }
  console.log(`scan: clean (${files.length} files)`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { scanValue, scanFiles, scanRawText, listFiles };
