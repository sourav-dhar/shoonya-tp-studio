import { DIALECTS, LANGUAGES } from "./landingData";
import { TRIPURA_BOUNDS } from "./mapPaths";
import { GROUPS, project } from "./mapView";

const [kokborok, bengali, others] = GROUPS;
const inTripura = (place) => {
  const [x, y] = project(place);
  const [minX, minY, maxX, maxY] = TRIPURA_BOUNDS;
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
};

describe("the three groups", () => {
  it("are Kokborok, then Bengali, then the other languages, with 1, 5 and 14 stops", () => {
    expect(GROUPS.map((g) => g.name)).toEqual(["Kokborok", "Bengali", "Other languages"]);
    expect(GROUPS.map((g) => g.stops.length)).toEqual([1, 5, 14]);
    expect(GROUPS.map((g) => g.figure)).toEqual(["24.2%", "63.4%", "14 languages"]);
  });

  it("says in words the count that each group has", () => {
    expect(kokborok.status).toBe("The data produced so far is all in Kokborok.");
    expect(bengali.status).toBe("Five dialects, each waiting for its first annotators.");
    expect(others.status).toBe("Fourteen languages, each waiting for its first annotators.");
  });

  it("holds every language of the data once, Kokborok never under the others", () => {
    const codes = (group) => group.stops.map((s) => s.code).sort();
    expect(codes(kokborok)).toEqual(["trp"]);
    expect(codes(bengali)).toEqual(DIALECTS.map((d) => d.code).sort());
    expect(codes(others)).toEqual(LANGUAGES.map((l) => l.code).filter((c) => c !== "trp").sort());
  });

  it("gives Kokborok the whole state and the only datasets", () => {
    expect(kokborok.stops[0]).toMatchObject({ whole: true, share: "24.2%", tone: "vermilion" });
    expect(kokborok.stops[0].datasets.map((d) => d.count)).toEqual([2514, 4210]);
    expect([...bengali.stops, ...others.stops].filter((s) => s.datasets?.length)).toEqual([]);
  });

  it("places every stop inside Tripura, except Cumilla and Kuki, which have no single area", () => {
    const stops = GROUPS.flatMap((g) => g.stops);
    expect(stops.filter((s) => !s.at).map((s) => s.name)).toEqual(["Cumilla", "Kuki"]);
    stops.filter((s) => s.at).forEach((s) => expect([s.name, inTripura(s.at)]).toEqual([s.name, true]));
    stops.filter((s) => !s.at).forEach((s) => expect(s.glows).toEqual([]));
  });

  it("sweeps the other languages from north to south, the one with no area last", () => {
    expect(others.stops.map((s) => s.name)).toEqual([
      "Bishnupriya",
      "Darlong",
      "Reang",
      "Mizo",
      "Manipuri",
      "Orang",
      "Chakma",
      "Halam",
      "Garo",
      "Jamatia",
      "Uchai",
      "Mog",
      "Noatia",
      "Kuki",
    ]);
  });

  it("gives each stop words for where it is heard", () => {
    GROUPS.flatMap((g) => g.stops).forEach((s) => expect([s.name, s.area]).toEqual([s.name, expect.stringMatching(/\.$/)]));
  });

  it("shows no own-script name before a speaker has confirmed it", () => {
    expect(JSON.stringify([GROUPS, LANGUAGES, DIALECTS])).not.toMatch(/nativeName|[ঀ-৿]/);
  });
});
