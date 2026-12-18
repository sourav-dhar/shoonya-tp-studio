/**
 * Where transliteration suggestions come from. This is the only place the address is written down.
 *
 * Default: AI4Bharat's public IndicXlit service. `<URL><lang>/<word>` answers `{ success, result: [...] }`.
 * Set `REACT_APP_XLIT_API_URL` at build time to use another instance (for example a self-hosted
 * `ai4bharat-transliteration` server, which has the same routes), then allow that host in the CSP `connect-src`.
 */
export const DEFAULT_XLIT_API_URL = "https://xlit-api.ai4bharat.org/tl/";

// AI4Bharat's own host: the library also reads its supported-language list from here.
const AI4BHARAT_XLIT_HOST = "xlit-api.ai4bharat.org";

const parse = (value) => {
  try {
    return new URL(value);
  } catch (error) {
    return null;
  }
};

/** Normalises an override: http(s) only, no credentials or query, trailing slash. Anything else is ignored. */
export const getXlitApiUrl = (override) => {
  if (typeof override !== "string" || !override.trim()) return DEFAULT_XLIT_API_URL;
  const parsed = parse(override.trim());
  if (!parsed || !/^https?:$/.test(parsed.protocol)) return DEFAULT_XLIT_API_URL;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return DEFAULT_XLIT_API_URL;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}/`;
};

export const XLIT_API_URL = getXlitApiUrl(process.env.REACT_APP_XLIT_API_URL);

/** True for requests to the configured transliteration service (or AI4Bharat's xlit host). */
export const isXlitUrl = (url, apiUrl = XLIT_API_URL) => {
  if (typeof url !== "string") return false;
  const target = parse(url);
  if (!target) return false;
  const host = target.hostname.toLowerCase();
  if (host === AI4BHARAT_XLIT_HOST) return true;
  const service = parse(apiUrl);
  return !!service && target.origin === service.origin;
};
