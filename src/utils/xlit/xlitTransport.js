/**
 * How requests to the transliteration service are made, whatever component asks.
 *
 * What the library sends on its own: `fetch(url, { method: "GET", headers: { Authorization: apiKey } })`, one call
 * per keystroke, with no timeout and no cancelling. Here every call to the service is turned into:
 *  - a bare GET: no headers (so no Authorization, however the caller was configured), no cookies, no referrer;
 *  - one request per pause in typing (debounced), the previous word's request cancelled;
 *  - a hard timeout, after which the call is abandoned;
 *  - a pause after repeated failures (service down, unreachable or rate limiting): lookups are skipped for a
 *    while instead of being retried on every keystroke;
 *  - a rejection on any failure, which the library turns into "no suggestions" (typing is never blocked).
 */

const DEBOUNCE_MS = 120;
const TIMEOUT_MS = 4000;
const MAX_FAILURES = 3;
const PAUSE_MS = 30000;

const abortError = (message) => {
  if (typeof DOMException === "function") return new DOMException(message, "AbortError");
  const error = new Error(message);
  error.name = "AbortError";
  return error;
};

// Only the most recent word lookup is ever alive.
let latest = null;
let failures = 0;
let pausedUntil = 0;

export const resetXlitTransport = () => {
  if (latest) latest.cancel();
  latest = null;
  failures = 0;
  pausedUntil = 0;
};

const isLookup = (url) => /\/tl\/[^/]+\/[^/]*$/.test(new URL(url).pathname);

const send = async (baseFetch, url, signal, timeoutMs) => {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop);
  const timer = setTimeout(stop, timeoutMs);
  try {
    const response = await baseFetch(url, {
      method: "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
};

// The service answers { result: [...] }; the library reads { output: [{ target: [...] }] } when the URL it was
// given does not contain "xlit-api" (a self-hosted address). Provide both so either address works.
const readSuggestions = async (response) => {
  if (!response || !response.ok) throw new Error(`Transliteration service answered ${response && response.status}`);
  const data = await response.json();
  if (data && Array.isArray(data.result)) return { ...data, output: [{ target: data.result }] };
  return data;
};

/**
 * `baseFetch` is the real fetch. Returns a response-like object with `ok`, `status` and `json()`.
 * `options` exist for tests.
 */
export const xlitFetch = (baseFetch, input, init = {}, options = {}) => {
  const { debounceMs = DEBOUNCE_MS, timeoutMs = TIMEOUT_MS, maxFailures = MAX_FAILURES, pauseMs = PAUSE_MS } = options;
  const url = typeof input === "string" ? input : String(input && input.url);
  const method = String((init && init.method) || (typeof input === "object" && input && input.method) || "GET").toUpperCase();
  if (method !== "GET") return Promise.reject(new Error("Only GET requests are made to the transliteration service."));

  if (!isLookup(url)) {
    // The supported-language list: same bare request, nothing to debounce.
    const none = new AbortController();
    return send(baseFetch, url, none.signal, timeoutMs);
  }

  if (latest) latest.cancel();
  if (Date.now() < pausedUntil) return Promise.reject(new Error("Transliteration suggestions are paused after repeated failures."));
  const controller = new AbortController();
  let timer;
  let cancelled = false;
  let rejectPending;

  const attempt = new Promise((resolve, reject) => {
    rejectPending = reject;
    timer = setTimeout(() => {
      if (cancelled) return;
      send(baseFetch, url, controller.signal, timeoutMs)
        .then(readSuggestions)
        .then(
          (data) => {
            failures = 0;
            resolve({ ok: true, status: 200, json: async () => data });
          },
          (error) => {
            if (!cancelled) {
              failures += 1;
              if (failures >= maxFailures) {
                pausedUntil = Date.now() + pauseMs;
                failures = 0;
              }
            }
            reject(error);
          }
        );
    }, debounceMs);
  });

  const entry = {
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
      rejectPending(abortError("Superseded by a newer transliteration request."));
    },
  };
  latest = entry;
  const clear = () => {
    if (latest === entry) latest = null;
  };
  attempt.then(clear, clear);
  return attempt;
};
