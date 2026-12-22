#!/usr/bin/env node
// Label Studio 1.4.0 counts the text before a mark in UTF-16 units and the mark itself in code points, so a mark that
// follows emoji or Chakma letters on an earlier line, or before an earlier mark, is stored (and highlighted) at the
// wrong place. This changes that one expression in the installed copy (findGlobalOffset, minified) so that both are
// code points. It runs after `npm install`, again before every build and start, and as its own step of the release
// build, which installs with --ignore-scripts. Safe to run twice. It fails, changing nothing, if the installed file
// is not the one this was written for.
//   node scripts/patch-label-studio.js [repository root]
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const VERSION = "1.4.0";
const BROKEN = "let e=null!==(l=s.length)&&void 0!==l?l:1;";
const FIXED = "let e=r?[...s.textContent].length:1;";

const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const modules = path.join(root, "node_modules");
const pkg = path.join(modules, "@heartexlabs", "label-studio");
const main = path.join(pkg, "build", "static", "js", "main.js");

const count = (text, part) => text.split(part).length - 1;

function patch() {
  const { version } = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8"));
  if (version !== VERSION) throw new Error(`Label Studio ${version} is installed, the fix is for ${VERSION}`);
  const source = fs.readFileSync(main, "utf8");
  const broken = count(source, BROKEN);
  const fixed = count(source, FIXED);
  if (broken === 0 && fixed === 1) return;
  if (broken !== 1 || fixed !== 0) {
    throw new Error(`expected the expression once, found it ${broken} times unfixed and ${fixed} times fixed`);
  }
  fs.writeFileSync(main, source.replace(BROKEN, () => FIXED));
  // webpack's cache takes a package of node_modules as unchanged while its version is
  fs.rmSync(path.join(modules, ".cache"), { recursive: true, force: true });
  console.log("patch-label-studio: mark offsets are now counted in code points");
}

try {
  patch();
} catch (error) {
  console.error(`patch-label-studio: ${error.message}`);
  process.exit(1);
}
