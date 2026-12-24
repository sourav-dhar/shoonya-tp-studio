// The blues of the old Shoonya look, and the blues Label Studio and Ant Design start from, are written nowhere in the
// app's own styles: a colour of the theme (tokens.js, or its CSS property from index.css) is used instead. The vendored
// copies of Label Studio (lsf.css, lsf-build/) keep theirs; lsfTheme.css draws over them.
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "..");
const VENDORED = /lsf-build|__fixtures__|__snapshots__|Label-Studio[\\/]lsf\.css$/;

const OLD_BLUES =
  /#(2a61ad|2c2799|271e4f|2e5cb8|1a3a7a|303f9a|0083e2|0070c0|005f99|1890ff|40a9ff|09f(?![0-9a-f])|d7eaf9|deecff|d6eaf8)|rgba?\(\s*44\s*,\s*39\s*,\s*153/i;

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (VENDORED.test(file)) return [];
    if (entry.isDirectory()) return sources(file);
    return /\.(jsx?|css)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [file] : [];
  });
}

test("no style of the app names one of the old blues", () => {
  const found = sources(SRC).flatMap((file) =>
    fs
      .readFileSync(file, "utf8")
      .split("\n")
      .map((line, index) => ({ line, at: `${path.relative(SRC, file)}:${index + 1}` }))
      // a commented-out line draws nothing
      .filter(({ line }) => !/^\s*(\/\/|\/\*|\*)/.test(line) && OLD_BLUES.test(line))
      .map(({ line, at }) => `${at} ${line.trim()}`)
  );
  expect(found).toEqual([]);
});
