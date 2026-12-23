const test = require("node:test");
const assert = require("node:assert/strict");
const {
  PROJECTION,
  project,
  simplify,
  simplifyRing,
  encodeRing,
  build,
  render,
} = require("./build-map-paths");

const feature = (type, coordinates) => ({
  type: "Feature",
  properties: {},
  geometry: { type, coordinates },
});

const square = (lon, lat, size) => [
  [lon, lat],
  [lon + size, lat],
  [lon + size, lat + size],
  [lon, lat + size],
  [lon, lat],
];

// Reads "M x y l dx dy ... Z" back into absolute points.
const decode = (d) => {
  const rings = [];
  for (const part of d.split("Z").filter(Boolean)) {
    const numbers = part.match(/-?\d+/g).map(Number);
    const points = [[numbers[0], numbers[1]]];
    for (let i = 2; i < numbers.length; i += 2) {
      const [x, y] = points[points.length - 1];
      points.push([x + numbers[i], y + numbers[i + 1]]);
    }
    rings.push(points);
  }
  return rings;
};

test("north is up and east is right, with the origin in Tripura", () => {
  assert.deepEqual(project([PROJECTION.lon0, PROJECTION.lat0]), [0, 0]);
  const [x, y] = project([PROJECTION.lon0 + 1, PROJECTION.lat0 + 1]);
  assert.equal(y, -PROJECTION.unit);
  assert.ok(x > 0 && x < PROJECTION.unit, "a degree of longitude is shorter than a degree of latitude");
});

test("simplify drops points closer to the line than the tolerance and keeps the corners", () => {
  const line = [
    [0, 0],
    [5, 0.1],
    [10, 0],
    [10, 10],
  ];
  assert.deepEqual(simplify(line, 1), [
    [0, 0],
    [10, 0],
    [10, 10],
  ]);
});

test("simplifyRing keeps a closed ring closed and keeps its far side", () => {
  const ring = [
    [0, 0],
    [5, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ];
  const out = simplifyRing(ring, () => 1);
  assert.deepEqual(out[0], out[out.length - 1]);
  assert.equal(out.length, 5);
});

test("simplifyRing uses the fine tolerance where it is asked to", () => {
  const ring = [
    [0, 0],
    [5, 0.5],
    [10, 0],
    [20, 0.5],
    [30, 0],
    [30, 30],
    [0, 30],
    [0, 0],
  ];
  const out = simplifyRing(ring, ([x]) => (x <= 10 ? 0.1 : 2));
  assert.ok(out.some(([x, y]) => x === 5 && y === 0.5), "kept in the fine part");
  assert.ok(!out.some(([x, y]) => x === 20 && y === 0.5), "dropped in the coarse part");
});

test("encodeRing writes relative integers that decode back to the ring", () => {
  const ring = [
    [1.4, 2.4],
    [10.2, 2.1],
    [10.4, 12.6],
    [1.4, 2.4],
  ];
  assert.deepEqual(decode(encodeRing(ring)), [
    [
      [1, 2],
      [10, 2],
      [10, 13],
    ],
  ]);
});

test("build writes both outlines, their bounds, and leaves specks out of the national one", () => {
  const india = feature("MultiPolygon", [
    [square(75, 15, 10)],
    [square(92.7, 12, 0.5)],
    [square(70, 8, 0.001)],
  ]);
  const tripura = feature("Polygon", [square(91.2, 23, 1)]);
  const out = build({ india, tripura });

  assert.equal(decode(out.indiaPath).length, 2);
  assert.equal(decode(out.tripuraPath).length, 1);
  assert.equal(out.tripuraBounds.length, 4);
  const [minX, minY, maxX, maxY] = out.indiaBounds;
  assert.ok(minX < maxX && minY < maxY);
});

test("render names the source and exports the data", () => {
  const source = render({
    indiaPath: "M0 0Z",
    tripuraPath: "M1 1Z",
    indiaBounds: [0, 0, 1, 1],
    tripuraBounds: [0, 0, 1, 1],
  });
  assert.match(source, /Made with Natural Earth/);
  for (const name of ["PROJECTION", "INDIA_PATH", "TRIPURA_PATH", "INDIA_BOUNDS", "TRIPURA_BOUNDS"]) {
    assert.match(source, new RegExp(`export const ${name} =`));
  }
});
