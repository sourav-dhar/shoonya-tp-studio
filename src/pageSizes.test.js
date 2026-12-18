import fs from "fs";
import path from "path";

// The backend serves at most 200 rows a page (CustomPagination.max_page_size, clamp_records): a table that offers
// more rows per page than that loses every row past the 200th.
const MAX_SERVED = 200;
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "lsf-build" || entry.name === "node_modules" ? [] : walk(full);
    return /\.(jsx?|tsx?)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });

describe("rows per page", () => {
  it("no table offers a page size the backend does not serve", () => {
    const offers = [];
    for (const file of walk(path.join(__dirname))) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/rowsPerPageOptions\s*[:=]\s*\{?\s*\[([^\]]*)\]/g)) {
        const sizes = (match[1].match(/\b\d+\b/g) || []).map(Number);
        offers.push([path.relative(__dirname, file), sizes]);
      }
    }
    expect(offers.length).toBeGreaterThan(10); // the scan really found the tables
    for (const [file, sizes] of offers) {
      expect([file, Math.max(...sizes) <= MAX_SERVED]).toEqual([file, true]);
    }
  });
});
