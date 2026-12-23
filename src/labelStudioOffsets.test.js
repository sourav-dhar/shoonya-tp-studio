// The app ships the Label Studio of node_modules with a few expressions changed by scripts/patch-label-studio.js (marks
// stored at the wrong place, an emptied number box stored as 0). The e2e specs prove each in the browser; this names
// the cause when they fail.
const fs = require("fs");
const path = require("path");
const { EDITS } = require("../scripts/patch-label-studio");

const bundle = fs.readFileSync(
  path.join(__dirname, "../node_modules/@heartexlabs/label-studio/build/static/js/main.js"),
  "utf8"
);

it.each(EDITS.map((edit) => [edit.name, edit]))("in the installed Label Studio %s", (name, { from, to }) => {
  // booleans, so that a failure does not print the two megabytes of the bundle
  expect(bundle.includes(to)).toBe(true);
  expect(bundle.includes(from)).toBe(false);
});
