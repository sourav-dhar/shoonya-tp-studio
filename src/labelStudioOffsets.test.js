// The app ships the Label Studio of node_modules with one expression changed by scripts/patch-label-studio.js: without
// it a mark that follows emoji or Chakma letters on an earlier line, or before an earlier mark, is stored at the wrong
// place. e2e/annotationCustom.spec.js proves the offsets in the browser; this names the cause when they are wrong.
const fs = require("fs");
const path = require("path");

const bundle = fs.readFileSync(
  path.join(__dirname, "../node_modules/@heartexlabs/label-studio/build/static/js/main.js"),
  "utf8"
);

it("the installed Label Studio counts the text before a mark in code points", () => {
  // booleans, so that a failure does not print the two megabytes of the bundle
  expect(bundle.includes("let e=r?[...s.textContent].length:1;")).toBe(true);
  expect(bundle.includes("let e=null!==(l=s.length)&&void 0!==l?l:1;")).toBe(false);
});
