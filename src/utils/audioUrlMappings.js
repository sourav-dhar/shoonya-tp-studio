import configs from "../config/config";

export const AUDIO_URL_MAPPINGS = [
  {
    sourcePrefix: "https://asr-transcription.objectstore.e2enetworks.net/",
    audioUrlParam: "asr-transcription/",
  },
  {
    sourcePrefix: "https://indic-asr-public.objectstore.e2enetworks.net/",
    audioUrlParam: "speechteam/",
  },
  {
    sourcePrefix: "https://sosnm1.shakticloud.ai:9024/iitmnewbkt/",
    audioUrlParam: "iitmnewbkt/",
  },
];

export const PUBLIC_AUDIO_URL_PATTERNS = [
  { pattern: "sarvam-benchmark.objectstore.e2enetworks.net", matcher: "includes" },
  { pattern: "https://objectstore.e2enetworks.net", matcher: "startsWith" },
];

export const isPublicAudioUrl = (audioUrl) =>
  PUBLIC_AUDIO_URL_PATTERNS.some(({ pattern, matcher }) =>
    matcher === "startsWith" ? audioUrl.startsWith(pattern) : audioUrl.includes(pattern)
  );

/**
 * Decides where to fetch task audio from and with which headers.
 *
 * `audio_url` is task data written by other users, so the access token must never go to it: a URL on a host
 * the attacker picks would receive `Authorization: JWT ...`. The token is sent only
 *  - to the backend proxy (`/task/get_audio_file/`), when the URL STARTS WITH a known private bucket prefix
 *    (a prefix found elsewhere in the string, as in https://evil.test/?<prefix>, is not a match), and the
 *    audio is not a public one, or
 *  - to a URL on the backend's own origin.
 * Everything else is fetched with no headers.
 *
 * @param {string} audioUrl the raw audio_url
 * @param {object} authHeaders headers carrying the token (the API object's getHeaders().headers)
 * @returns {{url: string, headers: object}}
 */
export const resolveAudioRequest = (audioUrl, authHeaders) => {
  const raw = String(audioUrl);
  const mapping = AUDIO_URL_MAPPINGS.find((m) => raw.startsWith(m.sourcePrefix));
  if (mapping) {
    return {
      url: `${configs.BASE_URL_AUTO}/task/get_audio_file/?audio_url=${mapping.audioUrlParam}${raw.slice(mapping.sourcePrefix.length)}`,
      headers: isPublicAudioUrl(raw) ? {} : authHeaders,
    };
  }
  let sameOrigin = false;
  try {
    sameOrigin = new URL(raw).origin === new URL(configs.BASE_URL_AUTO).origin;
  } catch (e) {
    sameOrigin = false;
  }
  return { url: raw, headers: sameOrigin ? authHeaders : {} };
};
