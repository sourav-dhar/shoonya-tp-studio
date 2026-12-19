#!/usr/bin/env node
// Keeps committed fixtures clean forever: every *.json under a root must pass the sanitiser without a finding and hold
// no leftover local origin. Runs in CI as a test (`committed fixtures contain no forbidden content`) and as a CLI:
//   node scripts/fixtures/scan.js [root]     prints `<file> <path> <kind>` per finding (never the value); exit 1 if any
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { sanitise, readDummySecrets, readDenylist } = require("./sanitise");

const ROOT = path.join(__dirname, "..", "..");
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
        const plain = !bad && probe.findings.length === 0;
        walk(node[key], plain ? `${at}.${Object.keys(probe.body)[0]}` : `${at}[k${i}]`);
      });
    }
  })(value, "$");
  // one finding per path and kind
  return findings.concat(leftovers.filter((l) => !findings.some((f) => f.path === l.path && f.kind === l.kind)));
}

// Every *.json under root (sorted, relative, forward slashes); symbolic links are not followed.
function listJsonFiles(root) {
  const out = [];
  (function visit(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && entry.name.endsWith(".json")) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  })(root);
  return out.sort();
}

function resolveRoot(root) {
  return path.isAbsolute(root) ? root : path.join(ROOT, root);
}

function scanFiles(globRoot = "e2e/fixtures", opts) {
  const root = resolveRoot(globRoot);
  const results = [];
  for (const file of listJsonFiles(root)) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
    } catch (error) {
      // the parser's message may quote the content: say only that the file is not JSON
      results.push({ file, path: "$", kind: "invalid-json" });
      continue;
    }
    for (const finding of scanValue(parsed, opts)) results.push({ file, path: finding.path, kind: finding.kind });
  }
  return results;
}

function main(argv) {
  const root = argv[0] || "e2e/fixtures";
  const findings = scanFiles(root, { dummySecrets: readDummySecrets(), denylist: readDenylist() });
  if (findings.length) {
    for (const f of findings) console.log(`${f.file} ${f.path} ${f.kind}`);
    console.log(`scan: ${findings.length} finding(s)`);
    return 1;
  }
  console.log(`scan: clean (${listJsonFiles(resolveRoot(root)).length} files)`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { scanValue, scanFiles, listJsonFiles };
