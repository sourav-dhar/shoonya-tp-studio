import { PROJECTION as SCRIPT_PROJECTION, project as scriptProject } from "../../../../../scripts/geo/build-map-paths";
import { DIALECTS } from "./landingData";
import { PROJECTION, TRIPURA_PATH } from "./mapPaths";
import {
  AREAS,
  BENGALI_END,
  DURATION,
  OTHERS,
  REGIONS,
  STAGE,
  TOWNS,
  UNPLACED,
  ZOOM,
  frameAt,
  project,
  toStage,
  TRIPURA_CAMERA,
} from "./mapView";

// The outline as points, read back from "M x y l dx dy ... Z".
const outline = () => {
  const numbers = TRIPURA_PATH.match(/-?\d+/g).map(Number);
  const points = [[numbers[0], numbers[1]]];
  for (let i = 2; i < numbers.length; i += 2) {
    const [x, y] = points[points.length - 1];
    points.push([x + numbers[i], y + numbers[i + 1]]);
  }
  return points;
};

const inside = ([x, y], ring) =>
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring[(i + ring.length - 1) % ring.length];
    const crosses = (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax;
    return crosses ? !odd : odd;
  }, false);

const byName = (name) => REGIONS.find((region) => region.name === name);
const lonLat = (region) => region.glows.map((glow) => glow.at);

describe("dialect map view", () => {
  it("projects as the path script does", () => {
    expect(PROJECTION).toEqual(SCRIPT_PROJECTION);
    expect(project([92, 24])).toEqual(scriptProject([92, 24]));
  });

  it("places the four dialects whose area is known and leaves Cumilla off the map", () => {
    expect(REGIONS.map((r) => r.name)).toEqual(["Sylheti", "Khas Bangla", "Noakhali", "Chittagonian"]);
    expect(UNPLACED.map((r) => r.name)).toEqual(["Cumilla"]);
    const codes = [...REGIONS, ...UNPLACED].map((r) => r.code).sort();
    expect(codes).toEqual(DIALECTS.map((d) => d.code).sort());
  });

  it("puts every glow, town and leader end inside Tripura", () => {
    const ring = outline();
    const places = [...TOWNS.map((t) => t.at), ...AREAS.map((a) => a.at), ...REGIONS.flatMap((r) => [...lonLat(r), r.leader])];
    for (const place of places) {
      expect([place, inside(project(place), ring)]).toEqual([place, true]);
    }
  });

  it("follows the geography: Sylheti north, Khas Bangla west, Noakhali south, Chittagonian farthest south", () => {
    const lats = (name) => lonLat(byName(name)).map(([, lat]) => lat);
    const lons = (name) => lonLat(byName(name)).map(([lon]) => lon);
    expect(Math.min(...lats("Sylheti"))).toBeGreaterThan(Math.max(...lats("Khas Bangla")) - 0.05);
    expect(Math.max(...lons("Khas Bangla"))).toBeLessThan(91.75);
    // Udaipur is a Khas Bangla pocket further south, so the comparison is with the middle of each.
    const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
    expect(mean(lats("Noakhali"))).toBeLessThan(mean(lats("Khas Bangla")));
    expect(Math.max(...lats("Chittagonian"))).toBeLessThan(Math.min(...lats("Noakhali")));
    expect(byName("Chittagonian").influence).toBe(true);
  });

  it("starts on India and ends on Tripura", () => {
    const start = frameAt(0);
    const end = frameAt(BENGALI_END);
    // Tripura is a speck of the national map, and most of the stage at the end.
    const width = (frame) => 1100 * frame.camera.scale;
    expect(width(start)).toBeLessThan(STAGE.width * 0.06);
    expect(width(end)).toBeGreaterThan(STAGE.width * 0.55);
    expect(start.layers.country).toBe(1);
    // India stays faintly behind, so the state keeps its place.
    expect(end.layers.country).toBeLessThan(0.8);
    expect(end.layers.country).toBeGreaterThan(0);
    expect(end.layers.state).toBe(1);
    expect(end.camera).toEqual(TRIPURA_CAMERA);
    expect(Object.values(end.regions)).toEqual([1, 1, 1, 1]);
    expect(end.lit).toBe(4);
    expect(start.lit).toBe(0);
  });

  it("zooms one way only, and lights the dialects one at a time after it", () => {
    const all = Array.from({ length: DURATION / 20 + 1 }, (_, i) => ({ t: i * 20, ...frameAt(i * 20) }));
    const steps = all.slice(1).map((frame, i) => ({
      scale: frame.camera.scale - all[i].camera.scale,
      lit: frame.lit - all[i].lit,
    }));
    expect(Math.min(...steps.map((s) => s.scale))).toBeGreaterThanOrEqual(-1e-12);
    expect(new Set(steps.map((s) => s.lit))).toEqual(new Set([0, 1]));
    expect(all.filter((frame) => frame.t < ZOOM.end && frame.lit > 0)).toEqual([]);
    expect(all[all.length - 1].lit).toBe(4);
    const last = frameAt(DURATION);
    expect(Object.values(last.regions)).toEqual([0, 0, 0, 0]);
    expect(Object.values(last.areas)).toEqual(AREAS.map(() => 1));
  });

  it("keeps Tripura on the stage all through the zoom", () => {
    for (let t = 0; t <= DURATION; t += 100) {
      const [x, y] = toStage([0, 0], frameAt(t).camera);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(STAGE.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(STAGE.height);
    }
  });

  it("names every other language on the map or in the list, Kuki only in the list", () => {
    const named = AREAS.flatMap((a) => a.names);
    expect(OTHERS.map((o) => o.name).filter((name) => !named.includes(name))).toEqual(["Kuki"]);
  });

  it("holds still outside its own time", () => {
    expect(frameAt(-50)).toEqual(frameAt(0));
    expect(frameAt(DURATION + 5000)).toEqual(frameAt(DURATION));
  });
});
