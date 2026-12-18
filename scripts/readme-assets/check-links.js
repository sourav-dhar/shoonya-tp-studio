#!/usr/bin/env node
/**
 * Checks that every relative src/href in the README (rendered the way GitHub does, via the markdown API)
 * points at a file that exists, that every in-page #anchor has a matching heading id, and that every image has alt text.
 *   gh api -X POST markdown -f mode=gfm -f text="$(cat README.md)" > /tmp/readme.html   # or any path
 *   node scripts/readme-assets/check-links.js readme.html
 */
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..", "..");
const html = fs.readFileSync(process.argv[2], "utf8");
let bad = 0;
const slugs = new Set(
  [...html.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, "").trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-")
  )
);
const fail = (m) => { console.error("FAIL", m); bad++; };

for (const m of html.matchAll(/\b(?:src|href|srcset)="([^"]+)"/g)) {
  const url = m[1];
  if (/^(https?:|mailto:)/.test(url)) continue;
  if (url.startsWith("#")) {
    // The markdown API returns headings without ids (github.com adds them); derive GitHub's slugs.
    const id = url.slice(1);
    if (!slugs.has(id)) fail("missing anchor " + url);
    continue;
  }
  const file = path.join(root, decodeURIComponent(url.split("#")[0]));
  if (!fs.existsSync(file)) fail("missing file " + url);
}
for (const m of html.matchAll(/<img\b[^>]*>/g)) {
  const alt = /\balt="([^"]*)"/.exec(m[0]);
  const isBadge = !/src="docs\//.test(m[0]); // shields and the CI badge carry short alts on purpose
  if (!alt || alt[1].trim().length < (isBadge ? 2 : 40)) fail("weak or missing alt: " + m[0].slice(0, 80));
}
console.log(bad ? `${bad} problem(s)` : "links, anchors and alt text OK");
process.exit(bad ? 1 : 0);
