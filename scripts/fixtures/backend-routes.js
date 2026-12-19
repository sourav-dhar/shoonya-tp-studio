#!/usr/bin/env node
// The GET-capable routes of the pinned backend (`ops/ci/core-ref`) and whether each one changes state, so that a new
// mutating GET fails a test instead of relying on the deny list in classify.js alone (the backend has GET routes that
// archive, export, publish, pull items, deduplicate and stop or delete jobs).
//   backend-get-routes.json   the snapshot, with a hand-written `mutating` flag per route (committed)
//   node scripts/fixtures/backend-routes.js <backend clone>            compare the clone with the snapshot
//   node scripts/fixtures/backend-routes.js <backend clone> --write    add new routes to the snapshot with `mutating: null`
//                                                                      (a test fails until each one is judged by hand)
// Scope: `@action(methods=[... GET ...])` of the viewsets and `@api_view([... GET ...])` functions (their URL comes from
// the app's urls.py). Plain class-based views are not listed; the three of them on the pinned sha only read.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const SNAPSHOT = path.join(__dirname, "backend-get-routes.json");

function walk(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "tests" || entry.name === "migrations" || entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

function hasGet(methods) {
  return methods.some((m) => m === "GET" || m === "HEAD");
}

function methodsOf(text) {
  const list = /methods\s*=\s*\[([^\]]*)\]/.exec(text);
  return list ? list[1].split(",").map((m) => m.trim().replace(/^["']|["']$/g, "").toUpperCase()).filter(Boolean) : null;
}

// urls.py of an app: `path("<url>", <function>` -> { function: "<last url segment>" }
function urlsOf(dir) {
  const map = {};
  const file = path.join(dir, "urls.py");
  if (!fs.existsSync(file)) return map;
  const text = fs.readFileSync(file, "utf8");
  for (const m of text.matchAll(/path\(\s*["']([^"']*)["']\s*,\s*(\w+)/g)) map[m[2]] = m[1].replace(/\/+$/, "");
  return map;
}

function extractGetRoutes(coreDir) {
  const backend = path.join(coreDir, "backend");
  const routes = [];
  for (const file of walk(backend).filter((f) => /views\.py$/.test(f)).sort()) {
    const text = fs.readFileSync(file, "utf8");
    const rel = path.relative(backend, file).split(path.sep).join("/");
    const urls = urlsOf(path.dirname(file));
    for (const m of text.matchAll(/@action\(([\s\S]*?)\)\s*\n(?:\s*@[^\n]*\n)*\s*(?:async\s+)?def\s+(\w+)/g)) {
      const methods = methodsOf(m[1]) || ["GET"];
      if (!hasGet(methods)) continue;
      const urlPath = /url_path\s*=\s*["']([^"']+)["']/.exec(m[1]);
      routes.push({ file: rel, view: m[2], urlPath: urlPath ? urlPath[1] : m[2], methods });
    }
    for (const m of text.matchAll(/@api_view\(\s*\[([^\]]*)\]\s*\)\s*\n(?:\s*@[^\n]*\n)*\s*def\s+(\w+)/g)) {
      const methods = m[1].split(",").map((x) => x.trim().replace(/^["']|["']$/g, "").toUpperCase()).filter(Boolean);
      if (!hasGet(methods)) continue;
      routes.push({ file: rel, view: m[2], urlPath: urls[m[2]] || m[2], methods });
    }
  }
  return routes;
}

function key(route) {
  return `${route.file} ${route.view} ${route.urlPath}`;
}

function readSnapshot() {
  return JSON.parse(fs.readFileSync(SNAPSHOT, "utf8"));
}

// Compares a clone with the snapshot: { missing: routes the clone has and the snapshot lacks, stale: the reverse }.
function compare(extracted, snapshot) {
  const have = new Set(snapshot.routes.map(key));
  const seen = new Set(extracted.map(key));
  return {
    missing: extracted.filter((r) => !have.has(key(r))).map(key),
    stale: snapshot.routes.filter((r) => !seen.has(key(r))).map(key),
  };
}

function main(argv) {
  const dir = argv.find((a) => !a.startsWith("--"));
  if (!dir || !fs.existsSync(path.join(dir, "backend"))) {
    console.error("usage: node scripts/fixtures/backend-routes.js <backend clone> [--write]");
    return 2;
  }
  const extracted = extractGetRoutes(dir);
  const snapshot = fs.existsSync(SNAPSHOT) ? readSnapshot() : { coreRef: "", routes: [] };
  const diff = compare(extracted, snapshot);
  diff.missing.forEach((k) => console.log(`new GET route: ${k}`));
  diff.stale.forEach((k) => console.log(`gone from the clone: ${k}`));
  if (argv.includes("--write")) {
    const flags = new Map(snapshot.routes.map((r) => [key(r), r.mutating]));
    const coreRef = fs.readFileSync(path.join(ROOT, "ops", "ci", "core-ref"), "utf8").trim();
    const routes = extracted.map((r) => ({ ...r, mutating: flags.has(key(r)) ? flags.get(key(r)) : null }));
    fs.writeFileSync(SNAPSHOT, `${JSON.stringify({ coreRef, routes }, null, 2)}\n`);
    console.log(`wrote ${routes.length} routes; judge every "mutating": null by hand`);
    return 0;
  }
  return diff.missing.length || diff.stale.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { extractGetRoutes, compare, readSnapshot, SNAPSHOT };
