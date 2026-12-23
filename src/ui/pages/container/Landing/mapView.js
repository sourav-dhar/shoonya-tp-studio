// What the dialect map shows at each moment: the camera, the layers and the places. Pure functions and data; the
// drawing is in DialectMapStage and the clock in useMapPlayer.
//
// The places are approximate, from the district towns (no district data, so no district or region border is drawn):
// Sylheti in the north, Khas Bangla in the west (and Udaipur, the owner's correction), Noakhali in the south-west and
// south, Chittagonian an influence in the far south. Cumilla is listed but not placed.
//
// The other languages (second chapter) are placed from the mother-tongue rows of Census of India 2011, table C-16
// (district and sub-division), and from the Tribal Research and Cultural Institute (trci.tripura.gov.in) and IGNOU
// eGyanKosh "Tribes of Tripura" (egyankosh.ac.in/bitstream/123456789/69433/1/Unit-3.pdf). Darlong follows
// Wikipedia. Bishnupriya's places rest on the census and weak community sources. Kuki has no single area.
// Shares are the C-16 mother-tongue rows (not the language-group totals). The census counts no Bengali dialect.
import { DIALECTS, LANGUAGES } from "./landingData";
import { INDIA_BOUNDS, PROJECTION, TRIPURA_BOUNDS } from "./mapPaths";

const dialect = (code) => ({ code, name: DIALECTS.find((d) => d.code === code).name });

export const STAGE = { width: 500, height: 600 };

export const project = ([lon, lat]) => [
  (lon - PROJECTION.lon0) * PROJECTION.k * PROJECTION.unit || 0,
  (PROJECTION.lat0 - lat) * PROJECTION.unit || 0,
];
/** Degrees of latitude as a length in path units. */
export const degrees = (d) => d * PROJECTION.unit;

// The camera looks at (x, y) of the map with `scale` stage units to a path unit.
const fit = ([minX, minY, maxX, maxY], across, down) => ({
  x: (minX + maxX) / 2,
  y: (minY + maxY) / 2,
  scale: Math.min((STAGE.width * across) / (maxX - minX), (STAGE.height * down) / (maxY - minY)),
});

export const INDIA_CAMERA = fit(INDIA_BOUNDS, 0.9, 0.9);
export const TRIPURA_CAMERA = fit(TRIPURA_BOUNDS, 0.66, 0.8);

export const toStage = ([x, y], camera) => [
  (x - camera.x) * camera.scale + STAGE.width / 2,
  (y - camera.y) * camera.scale + STAGE.height / 2,
];

/** A place as percentages of the stage, at the end of the zoom. */
export const onStage = (place) => {
  const [x, y] = toStage(project(place), TRIPURA_CAMERA);
  return { left: (x / STAGE.width) * 100, top: (y / STAGE.height) * 100 };
};

export const AGARTALA = [91.29, 23.845];
// Towns named on the map; `end` puts the name to the left of its dot.
export const TOWNS = [
  { name: "Agartala", at: AGARTALA },
  { name: "Dharmanagar", at: [92.15, 24.36], end: true },
  { name: "Udaipur", at: [91.49, 23.535] },
  { name: "Sabroom", at: [91.7, 23.02], end: true },
];

// `chip` is where the label sits, in percent of the stage: `left` labels grow rightwards from x, `right` labels
// leftwards. `leader` is the place its line points at.
export const REGIONS = [
  {
    ...dialect("syl"),
    area: "In the north: North Tripura with Dharmanagar, Unakoti and northern Dhalai.",
    tone: "water",
    chip: { side: "left", y: 13 },
    leader: [92.0, 24.25],
    glows: [
      { at: [92.13, 24.32], r: 0.3 },
      { at: [91.99, 24.25], r: 0.28 },
      { at: [91.87, 24.11], r: 0.24 },
    ],
  },
  {
    ...dialect("bn-x-agartala"),
    area: "In the west: West Tripura and Khowai with Agartala, and Udaipur.",
    tone: "ochre",
    chip: { side: "left", y: 28 },
    leader: [91.45, 23.93],
    glows: [
      { at: [91.33, 23.86], r: 0.3 },
      { at: [91.6, 24.02], r: 0.24 },
      { at: [91.49, 23.55], r: 0.16 },
    ],
  },
  {
    ...dialect("oak"),
    area: "In the south-west and south: Sepahijala, South Tripura and parts of Gomati.",
    tone: "contour",
    chip: { side: "left", y: 79 },
    leader: [91.44, 23.37],
    glows: [
      { at: [91.32, 23.5], r: 0.27 },
      { at: [91.46, 23.4], r: 0.27 },
      { at: [91.48, 23.27], r: 0.28 },
    ],
  },
  {
    ...dialect("ctg"),
    area: "An influence in the far south around Sabroom, beside Noakhali.",
    tone: "paper",
    // Drawn dashed: an influence, not a place where it is the main speech.
    influence: true,
    chip: { side: "right", y: 92 },
    leader: [91.71, 23.07],
    glows: [{ at: [91.7, 23.07], r: 0.17 }],
  },
];

export const UNPLACED = [
  { ...dialect("bn-x-cumilla"), area: "Not placed on the map." },
];

const language = (code, share) => ({ code, name: LANGUAGES.find((l) => l.code === code).name, share });

export const OTHERS = [
  { ...language("trp", "24.2%"), area: "Across the state, with many in West Tripura." },
  { ...language("ccp", "2.3%"), area: "Mostly Dhalai and North Tripura; also the south." },
  { ...language("rmz", "1.0%"), area: "Mostly Sabroom and Belonia in the south." },
  { ...language("x-halam", "0.4%"), area: "North Tripura, the south and Dhalai." },
  { ...language("bpy", "0.6%"), area: "Kailashahar, Dharmanagar, Kumarghat and Kamalpur." },
  { ...language("grt", "0.3%"), area: "South Tripura and Dhalai." },
  { ...language("mni", "0.6%"), area: "Mostly West Tripura; also North Tripura and Dhalai." },
  { ...language("x-reang"), area: "Mostly North Tripura and Dhalai; also the south." },
  { ...language("x-jamatia"), area: "Udaipur, Amarpur, Khowai and Sadar." },
  { ...language("x-noatia"), area: "The south and the Longtharai Valley." },
  { ...language("x-uchai"), area: "Amarpur and Belonia; some in North Tripura." },
  { ...language("x-darlong"), area: "Unakoti (Kumarghat, Darchawi), Dhalai and North Tripura." },
  { ...language("lus"), area: "The Jampui Hills in North Tripura." },
  { ...language("x-orang"), area: "Forest areas of Khowai, Kamalpur and Sadar, and near Kailashahar." },
  { ...language("x-kuki"), area: "A name for several hill communities; no single area." },
];

// Where the second chapter names them on the map, a few to a label.
const area = (code, names, at, side, y) => ({ code, names, at, chip: { side, y } });
export const AREAS = [
  area("hills", ["Kokborok", "across the state"], [91.62, 23.72], "left", 50),
  area("jampui", ["Mizo", "Reang"], [92.25, 24.02], "right", 36),
  area("unakoti", ["Darlong", "Bishnupriya"], [92.02, 24.22], "left", 11),
  area("khowai", ["Orang", "Manipuri"], [91.62, 24.05], "left", 29),
  area("dhalai", ["Chakma", "Halam", "Garo"], [91.86, 23.92], "right", 54),
  area("gomati", ["Jamatia", "Uchai"], [91.62, 23.52], "right", 74),
  area("south", ["Mog", "Noatia"], [91.52, 23.27], "left", 82),
];

export const ZOOM = { start: 1600, end: 4000 };
const FIRST_REGION = 4200;
const BETWEEN_REGIONS = 900;
const RAMP = 800;
export const BENGALI_END = FIRST_REGION + BETWEEN_REGIONS * (REGIONS.length - 1) + RAMP;
// The Bengali picture is held before it gives way to the other languages.
const SWAP = BENGALI_END + 2600;
const BETWEEN_AREAS = 700;
export const DURATION = SWAP + 600 + BETWEEN_AREAS * (AREAS.length - 1) + RAMP;

const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => (v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2);
const easeOut = (v) => 1 - (1 - v) ** 4;

// A zoom about one fixed point: the scale grows by equal ratios, and the centre follows so that nothing drifts.
function cameraAt(progress) {
  if (progress <= 0) return INDIA_CAMERA;
  if (progress >= 1) return TRIPURA_CAMERA;
  const { scale: from } = INDIA_CAMERA;
  const { scale: to } = TRIPURA_CAMERA;
  const scale = from * (to / from) ** progress;
  const along = (1 / from - 1 / scale) / (1 / from - 1 / to);
  return {
    x: INDIA_CAMERA.x + (TRIPURA_CAMERA.x - INDIA_CAMERA.x) * along,
    y: INDIA_CAMERA.y + (TRIPURA_CAMERA.y - INDIA_CAMERA.y) * along,
    scale,
  };
}

/** Everything that changes, `t` milliseconds into the sequence. */
export function frameAt(t) {
  const time = Math.min(DURATION, Math.max(0, t));
  const zoom = ease(clamp((time - ZOOM.start) / (ZOOM.end - ZOOM.start)));
  const starts = REGIONS.map((_, i) => FIRST_REGION + BETWEEN_REGIONS * i);
  // Two rings go out from Tripura before the camera moves.
  const pulse = time < ZOOM.start ? (time % (ZOOM.start / 2)) / (ZOOM.start / 2) : 1;
  const swap = clamp((time - SWAP) / 600);
  const areaStarts = AREAS.map((_, i) => SWAP + 600 + BETWEEN_AREAS * i);
  return {
    chapter: time >= SWAP ? "others" : "bengali",
    areas: Object.fromEntries(AREAS.map((a, i) => [a.code, easeOut(clamp((time - areaStarts[i]) / RAMP))])),
    camera: cameraAt(zoom),
    pulse,
    layers: {
      // India, its lettering and the pointer to Tripura.
      country: 1 - 0.3 * zoom,
      chrome: 1 - clamp(zoom / 0.2),
      // Tripura: first a small ochre mark, then the land the dialects are on.
      mark: 1 - clamp((zoom - 0.15) / 0.45),
      state: clamp((zoom - 0.1) / 0.5),
      wide: 1 - clamp(zoom / 0.6),
      near: clamp((zoom - 0.4) / 0.6),
      places: clamp((zoom - 0.85) / 0.15),
      wash: swap,
      // Town names and degrees make room for the languages.
      towns: clamp((zoom - 0.85) / 0.15) * (1 - swap),
    },
    regions: Object.fromEntries(
      REGIONS.map((r, i) => [r.code, easeOut(clamp((time - starts[i]) / RAMP)) * (1 - swap)])
    ),
    lit: starts.filter((start) => time >= start).length,
  };
}
