// What the dialect map shows at each moment: the camera, the layers and the places. Pure functions and data; the
// drawing is in DialectMapStage and the clock in useMapPlayer.
//
// The places are approximate, from the district towns (no district data, so no district or region border is drawn):
// Sylheti in the north (North Tripura, Unakoti, northern Dhalai), Khas Bangla in the west (West Tripura, Khowai),
// Noakhali in the south-west and south (Sepahijala, Gomati, South Tripura), Chittagonian an influence in the far south.
// Where Cumilla is mostly heard is not known, so it is not placed.
import { DIALECTS } from "./landingData";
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

// `chip` is where the label sits, in percent of the stage: `left` labels grow rightwards from x, `right` labels
// leftwards. `leader` is the place its line points at.
export const REGIONS = [
  {
    ...dialect("syl"),
    area: "In the north: North Tripura, Unakoti and northern Dhalai.",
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
    area: "In the west: West Tripura and Khowai, with Agartala.",
    tone: "ochre",
    chip: { side: "left", y: 28 },
    leader: [91.45, 23.93],
    glows: [
      { at: [91.33, 23.86], r: 0.3 },
      { at: [91.6, 24.02], r: 0.24 },
    ],
  },
  {
    ...dialect("oak"),
    area: "In the south-west and south: Sepahijala, Gomati and South Tripura.",
    tone: "contour",
    chip: { side: "left", y: 91 },
    leader: [91.44, 23.37],
    glows: [
      { at: [91.32, 23.5], r: 0.27 },
      { at: [91.5, 23.52], r: 0.27 },
      { at: [91.48, 23.27], r: 0.28 },
    ],
  },
  {
    ...dialect("ctg"),
    area: "An influence in the far south, beside Noakhali.",
    tone: "paper",
    // Drawn dashed: an influence, not a place where it is the main speech.
    influence: true,
    chip: { side: "right", y: 92 },
    leader: [91.71, 23.07],
    glows: [{ at: [91.7, 23.07], r: 0.17 }],
  },
];

export const UNPLACED = [
  { ...dialect("bn-x-cumilla"), area: "Not on the map: where it is mostly heard is not known." },
];

export const ZOOM = { start: 1600, end: 4000 };
const FIRST_REGION = 4200;
const BETWEEN_REGIONS = 900;
const RAMP = 800;
export const DURATION = FIRST_REGION + BETWEEN_REGIONS * (REGIONS.length - 1) + RAMP;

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
  return {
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
    },
    regions: Object.fromEntries(REGIONS.map((r, i) => [r.code, easeOut(clamp((time - starts[i]) / RAMP))])),
    lit: starts.filter((start) => time >= start).length,
  };
}
