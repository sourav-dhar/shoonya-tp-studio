import languageCodes from "../LanguageCode";

/**
 * Which transliteration language each app language uses.
 *
 * The service turns Latin typing into native script. A language is only given suggestions when the service has
 * a model for the script it is written in. `null` means: no suggestions, no request, plain typing.
 */

// Languages the AI4Bharat service documents (indic-transliterate README, section 6.2). It answers
// `result: ""` and an error for anything else.
export const XLIT_API_LANGUAGES = Object.freeze([
  "as", "bn", "brx", "gom", "gu", "hi", "kn", "ks", "mai", "ml", "mni",
  "mr", "ne", "or", "pa", "sa", "sd", "si", "ta", "te", "ur",
]);

const SUPPORTED = new Set(XLIT_API_LANGUAGES);

// App languages (src/utils/LanguageCode.js) that the service does not have under their own code.
// Bengali-script languages borrow the Bengali (bn) model; that gives Bengali-script suggestions.
const BENGALI_SCRIPT = [
  "trp",       // Kokborok
  "bpy",       // Bishnupriya
  "x-reang",   // Reang
  "x-jamatia", // Jamatia (a Kokborok dialect)
  "x-noatia",  // Noatia (a Kokborok dialect)
  "x-uchai",   // Uchai (a Kokborok dialect)
  "x-halam",   // Halam: Bengali script ASSUMED, verify with native speakers
  "x-orang",   // Orang: Bengali script ASSUMED, verify with native speakers
];

// Latin script, or a script the service has no model for (Chakma, Burmese). Plain typing.
const NO_SUGGESTIONS = [
  "en",
  "ccp",       // Chakma: Chakma script
  "rmz",       // Mog / Marma: Burmese script
  "lus",       // Mizo: Latin
  "grt",       // Garo: Latin
  "x-darlong", // Darlong: Latin
  "x-kuki",    // Kuki: Latin
];

const buildMap = () => {
  const map = {};
  XLIT_API_LANGUAGES.forEach((code) => {
    map[code] = code;
  });
  BENGALI_SCRIPT.forEach((code) => {
    map[code] = "bn";
  });
  NO_SUGGESTIONS.forEach((code) => {
    map[code] = null;
  });
  // Dogri and Santali appear in newer AI4Bharat server code but not in the documented 21: left without
  // suggestions until they are confirmed against the live /languages answer.
  ["doi", "sat"].forEach((code) => {
    map[code] = null;
  });
  return Object.freeze(map);
};

/** app language code -> service language code, or null for no suggestions. */
export const XLIT_LANGUAGE_MAP = buildMap();

// Labels the project API and the service use for the same languages ("Hindi", "Bangla", "Oriya", ...).
const labelToCode = {};
languageCodes.languages.forEach(({ code, label }) => {
  if (!(String(label).toLowerCase() in labelToCode)) labelToCode[String(label).toLowerCase()] = code;
});
Object.assign(labelToCode, {
  bangla: "bn",
  oriya: "or",
  panjabi: "pa",
  boro: "brx",
  marma: "rmz",
  manipuri: "mni",
});

/**
 * Entries for the language picker of the standalone transliteration page: the Tripura languages that get
 * suggestions, shaped like the service's own language list (DisplayName, LangCode) and carrying the app's code.
 */
export const XLIT_PICKER_EXTRAS = Object.freeze(
  BENGALI_SCRIPT.map((code) => {
    const entry = languageCodes.languages.find((language) => language.code === code);
    return Object.freeze({
      DisplayName: `${entry ? entry.label : code} (Bengali script)`,
      LangCode: code,
      Identifier: code,
      Direction: "ltr",
      ScriptCode: "Beng",
    });
  })
);

/**
 * The service language to use for an app language (code such as "trp" or label such as "Kokborok"),
 * or null when there should be no suggestions and no request.
 */
export const getXlitLang = (lang) => {
  if (typeof lang !== "string") return null;
  const key = lang.trim().toLowerCase();
  if (!key) return null;
  const code = key in XLIT_LANGUAGE_MAP ? key : labelToCode[key];
  if (!code || !(code in XLIT_LANGUAGE_MAP)) return null;
  const target = XLIT_LANGUAGE_MAP[code];
  return target && SUPPORTED.has(target) ? target : null;
};
