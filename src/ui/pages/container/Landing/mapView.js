// What the landing map shows: the places and the order of the tour. Pure data; the drawing is in LanguageMap and the
// clock in useTour.
//
// The places are approximate, from the district towns (no district data, so no district or region border is drawn):
// Sylheti in the north, Khas Bangla in the west (and Udaipur, the owner's correction), Noakhali in the south-west and
// south, Chittagonian an influence in the far south. Cumilla is listed but not placed.
//
// The other languages are placed from the mother-tongue rows of Census of India 2011, table C-16 (district and
// sub-division), and from the Tribal Research and Cultural Institute (trci.tripura.gov.in) and IGNOU eGyanKosh "Tribes
// of Tripura" (egyankosh.ac.in/bitstream/123456789/69433/1/Unit-3.pdf). Darlong follows Wikipedia. Bishnupriya's places
// rest on the census and weak community sources. Kuki has no single area. Shares are the C-16 mother-tongue rows (not
// the language-group totals). The census counts no Bengali dialect.
import { DIALECTS, LANGUAGES } from "./landingData";
import { PROJECTION } from "./mapPaths";

const dialect = (code) => ({ code, name: DIALECTS.find((d) => d.code === code).name });

export const project = ([lon, lat]) => [
  (lon - PROJECTION.lon0) * PROJECTION.k * PROJECTION.unit || 0,
  (PROJECTION.lat0 - lat) * PROJECTION.unit || 0,
];
/** Degrees of latitude as a length in path units. */
export const degrees = (d) => d * PROJECTION.unit;

const AGARTALA = [91.29, 23.845];
// Towns named on the map; `end` puts the name to the left of its dot.
export const TOWNS = [
  { name: "Agartala", at: AGARTALA },
  { name: "Dharmanagar", at: [92.15, 24.36], end: true },
  { name: "Udaipur", at: [91.49, 23.535] },
  { name: "Sabroom", at: [91.7, 23.02], end: true },
];

// `leader` is the place the line from the card points at; `glows` are where the colour is laid, `r` in degrees.
const REGIONS = [
  {
    ...dialect("syl"),
    area: "In the north: North Tripura with Dharmanagar, Unakoti and northern Dhalai.",
    tone: "water",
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
    leader: [91.71, 23.07],
    glows: [{ at: [91.7, 23.07], r: 0.17 }],
  },
];

const UNPLACED = [
  { ...dialect("bn-x-cumilla"), area: "Not placed on the map." },
];

const language = (code, share) => ({ code, name: LANGUAGES.find((l) => l.code === code).name, share });

const OTHERS = [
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

// The point of each area and which of the other languages are mostly heard there, listed north to south: the order of
// the tour, so that the pointer sweeps down the state once.
const AREAS = [
  { at: [92.02, 24.22], names: ["Darlong", "Bishnupriya"] },
  { at: [92.25, 24.02], names: ["Mizo", "Reang"] },
  { at: [91.62, 24.05], names: ["Orang", "Manipuri"] },
  { at: [91.86, 23.92], names: ["Chakma", "Halam", "Garo"] },
  { at: [91.62, 23.52], names: ["Jamatia", "Uchai"] },
  { at: [91.52, 23.27], names: ["Mog", "Noatia"] },
];
const rank = (name) => {
  const found = AREAS.findIndex((area) => area.names.includes(name));
  return found < 0 ? AREAS.length : found;
};

const kokborok = OTHERS.find((l) => l.code === "trp");
// A language with no single area comes last.
const others = OTHERS.filter((l) => l.code !== "trp").sort((a, b) => rank(a.name) - rank(b.name));

const NUMBERS = "No One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen".split(" ");
const waiting = (count, what) => `${NUMBERS[count] || count} ${what}, each waiting for its first annotators.`;

const bengali = [...REGIONS, ...UNPLACED];

/** The three tabs, in the owner's order. A stop is one language on the map and on the card; `hold` is how long the
    tour rests on each, in milliseconds. */
export const GROUPS = [
  {
    id: "kokborok",
    name: "Kokborok",
    figure: kokborok.share,
    status: "The data produced so far is all in Kokborok.",
    hold: 6500,
    stops: [
      {
        code: "trp",
        name: kokborok.name,
        share: kokborok.share,
        area: kokborok.area,
        at: [91.62, 23.72],
        whole: true,
        glows: [],
        tone: "vermilion",
        datasets: LANGUAGES.find((l) => l.code === "trp").datasets,
      },
    ],
  },
  {
    id: "bengali",
    name: "Bengali",
    listName: "Bengali dialects",
    figure: "63.4%",
    status: waiting(bengali.length, "dialects"),
    hold: 1900,
    // The dialects already passed stay on the map, dimmed: together they are one language.
    keepPassed: true,
    stops: bengali.map(({ leader, glows = [], ...region }) => ({ ...region, at: leader || null, glows })),
  },
  {
    id: "others",
    name: "Other languages",
    listName: "Other languages",
    figure: `${others.length} languages`,
    status: waiting(others.length, "languages"),
    hold: 1500,
    stops: others.map((language) => {
      const at = AREAS[rank(language.name)]?.at || null;
      return { ...language, at, glows: at ? [{ at, r: 0.2 }] : [], tone: "water" };
    }),
  },
];
