#!/usr/bin/env node
// Turns the two Natural Earth outlines of the landing page's dialect map into small SVG path data.
//   node scripts/geo/build-map-paths.js <dir with india.geojson and tripura.geojson> [--out <file>]
// india.geojson is the national outline as India draws it (Natural Earth, India's point of view), and the only source
// of India's shape; tripura.geojson is the state outline. Natural Earth is public domain (naturalearthdata.com).
// The inputs are read as data only and are not committed; the output is.
const fs = require("node:fs");
const path = require("node:path");

// Equirectangular, true to scale at Tripura's latitude. One unit is 0.001 of a degree of latitude; the origin is the
// middle of Tripura, so the map zooms about small numbers.
const PROJECTION = { lon0: 91.73, lat0: 23.74, k: 0.9154, unit: 1000 };

const OUTPUT = "src/ui/pages/container/Landing/mapPaths.js";
// The country is drawn small, so it can be coarse; around Tripura it is also seen 17 times closer, where its border
// must lie on the state's own outline. The first box that holds a point says how far (units) it may be simplified; the
// middle one is what is on screen part of the way through the zoom.
const DETAIL = [
  { minLon: 89.8, maxLon: 93.6, minLat: 21.8, maxLat: 25.8, tolerance: 4 },
  { minLon: 85.5, maxLon: 98, minLat: 20, maxLat: 28.5, tolerance: 14 },
];
const COARSE = 45;
// Islands smaller than this (units) are under a third of a pixel on the national map.
const SPECK = 60;

const project = ([lon, lat]) => [
  (lon - PROJECTION.lon0) * PROJECTION.k * PROJECTION.unit || 0,
  (PROJECTION.lat0 - lat) * PROJECTION.unit || 0,
];

// Distance from p to the segment ab.
function distance(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// Douglas-Peucker, with a tolerance that may differ from point to point. The first and last points are kept.
function simplify(points, tolerance) {
  const toleranceAt = typeof tolerance === "function" ? tolerance : () => tolerance;
  const keep = new Set([0, points.length - 1]);
  const spans = [[0, points.length - 1]];
  while (spans.length) {
    const [first, last] = spans.pop();
    let worst = 1;
    let at = -1;
    for (let i = first + 1; i < last; i += 1) {
      const excess = distance(points[i], points[first], points[last]) / toleranceAt(points[i]);
      if (excess > worst) [worst, at] = [excess, i];
    }
    if (at >= 0) {
      keep.add(at);
      spans.push([first, at], [at, last]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

// A closed ring has no two ends to hold it, so it is cut at the point farthest from its start.
function simplifyRing(ring, toleranceAt) {
  let far = 0;
  let best = -1;
  ring.forEach((p, i) => {
    const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]);
    if (d > best) [best, far] = [d, i];
  });
  return [...simplify(ring.slice(0, far + 1), toleranceAt), ...simplify(ring.slice(far), toleranceAt).slice(1)];
}

// "M x y l dx dy ... Z" in integers. The closing point is left to Z.
function encodeRing(ring) {
  const points = ring.map(([x, y]) => [Math.round(x), Math.round(y)]);
  const [first] = points;
  let [x, y] = first;
  const steps = [];
  for (const [nx, ny] of points.slice(1, -1)) {
    if (nx !== x || ny !== y) steps.push(nx - x, ny - y);
    [x, y] = [nx, ny];
  }
  const join = (numbers) => numbers.map((n, i) => (i && n >= 0 ? ` ${n}` : `${n}`)).join("");
  return `M${join(first)}l${join(steps)}Z`;
}

// Outer rings only: neither outline has a hole that would show at these sizes.
const outerRings = ({ geometry }) =>
  (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).map((polygon) =>
    polygon[0].map(project),
  );

const bounds = (rings) => {
  const xs = rings.flat().map((p) => p[0]);
  const ys = rings.flat().map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round);
};

function build({ india, tripura }) {
  const boxes = DETAIL.map(({ minLon, maxLon, minLat, maxLat, tolerance }) => {
    const [left, bottom] = project([minLon, minLat]);
    const [right, top] = project([maxLon, maxLat]);
    return { left, right, top, bottom, tolerance };
  });
  const toleranceAt = ([x, y]) =>
    boxes.find((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)?.tolerance ?? COARSE;
  const big = (ring) => {
    const [minX, minY, maxX, maxY] = bounds([ring]);
    return Math.max(maxX - minX, maxY - minY) >= SPECK;
  };

  const country = outerRings(india)
    .filter(big)
    .map((ring) => simplifyRing(ring, toleranceAt));
  const state = outerRings(tripura).map((ring) => simplifyRing(ring, () => DETAIL[0].tolerance));

  return {
    indiaPath: country.map(encodeRing).join(""),
    tripuraPath: state.map(encodeRing).join(""),
    indiaBounds: bounds(country),
    tripuraBounds: bounds(state),
  };
}

function render({ indiaPath, tripuraPath, indiaBounds, tripuraBounds }) {
  return `// Made with Natural Earth (public domain, naturalearthdata.com), India's point-of-view boundaries.
// Generated by scripts/geo/build-map-paths.js; change that and run it again, do not edit this file.

export const PROJECTION = { lon0: ${PROJECTION.lon0}, lat0: ${PROJECTION.lat0}, k: ${PROJECTION.k}, unit: ${PROJECTION.unit} };

export const INDIA_BOUNDS = [${indiaBounds.join(", ")}];

export const TRIPURA_BOUNDS = [${tripuraBounds.join(", ")}];

export const INDIA_PATH =
  "${indiaPath}";

export const TRIPURA_PATH =
  "${tripuraPath}";
`;
}

function main(argv) {
  const at = argv.indexOf("--out");
  const out = at >= 0 ? argv[at + 1] : path.join(__dirname, "../..", OUTPUT);
  const [dir] = at >= 0 ? argv.filter((_, i) => i !== at && i !== at + 1) : argv;
  if (!dir || !out) {
    console.error("usage: build-map-paths.js <dir with india.geojson and tripura.geojson> [--out <file>]");
    return 2;
  }
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
  const data = build({ india: read("india.geojson"), tripura: read("tripura.geojson") });
  fs.writeFileSync(out, render(data));
  console.log(`wrote ${out}: India ${data.indiaPath.length} characters, Tripura ${data.tripuraPath.length}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { PROJECTION, project, distance, simplify, simplifyRing, encodeRing, build, render };
