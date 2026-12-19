import { createHash } from "crypto";
import axios from "axios";

// The request key format of the mocked e2e fixtures (stage-3.0 task 3.0-4a, `requestKey`): "<METHOD> <pathname>",
// then "?" and the query pairs sorted by name then value, then " #" and the first 10 hex of the sha1 of the body's
// canonical JSON (a Date hashes as its ISO string, like `toJSON`). The host is ignored. Deliberate differences from
// e2e/support/requestKey.js: a URLSearchParams, FormData or Blob body adds no hash here (the e2e key would hash its
// empty own-property object). 3.0-4a (PR #30) merges the e2e module; the agreement test over a table of requests is
// a follow-up in `PHASE3-STATUS.md` (P-103).

const AXIOS_METHODS = ["get", "post", "put", "patch", "delete"];

// JSON with object keys sorted recursively (arrays keep their order).
const canonicalJson = (value) => {
  const order = (item) => {
    // like JSON.stringify and the e2e requestKey: a Date (or anything with toJSON) is what its toJSON returns
    if (item && typeof item === "object" && typeof item.toJSON === "function") return order(item.toJSON());
    if (Array.isArray(item)) return item.map(order);
    if (item && typeof item === "object") {
      return Object.keys(item)
        .sort()
        .reduce((sorted, key) => ({ ...sorted, [key]: order(item[key]) }), {});
    }
    return item;
  };
  return JSON.stringify(order(value));
};

const sha10 = (text) => createHash("sha1").update(text).digest("hex").slice(0, 10);

const isOpaque = (body) =>
  (typeof FormData !== "undefined" && body instanceof FormData) ||
  (typeof Blob !== "undefined" && body instanceof Blob) ||
  (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams);

// The text that is hashed for a body: nothing for an empty or opaque body (FormData, Blob), canonical JSON for an
// object or a JSON string, the raw text otherwise.
const bodyText = (body) => {
  if (body === undefined || body === null || body === "" || isOpaque(body)) return "";
  if (typeof body === "string") {
    try {
      return canonicalJson(JSON.parse(body));
    } catch (error) {
      return body;
    }
  }
  return canonicalJson(body);
};

// The body as a test wants to read it: a JSON string is parsed, everything else is kept.
const readBody = (body) => {
  if (typeof body !== "string" || body === "") return body;
  try {
    return JSON.parse(body);
  } catch (error) {
    return body;
  }
};

const parseUrl = (url) => new URL(String(url), "http://api.test");

const baseKeyOf = (method, url) => `${String(method).toUpperCase()} ${parseUrl(url).pathname}`;

/** `"<METHOD> <pathname>"` + `"?<sorted query>"` + `" #<10 hex>"` when there is a body. The host is ignored. */
export const requestKey = ({ method, url, body }) => {
  const parsed = parseUrl(url);
  const pairs = [...parsed.searchParams.entries()].sort(([nameA, valueA], [nameB, valueB]) =>
    nameA === nameB ? (valueA < valueB ? -1 : valueA > valueB ? 1 : 0) : nameA < nameB ? -1 : 1
  );
  const query = new URLSearchParams(pairs).toString();
  const text = bodyText(body);
  return `${baseKeyOf(method, url)}${query ? `?${query}` : ""}${text ? ` #${sha10(text)}` : ""}`;
};

// An axios call's url with its `params` option appended, as axios would send it.
const withParams = (url, config) => {
  if (!config || !config.params) return url;
  const joined = new URL(String(url), "http://api.test");
  // as axios 0.27 serialises them: null and undefined are skipped, an array is sent as name[]=a&name[]=b, a Date as its
  // ISO string, any other object as JSON
  const text = (item) => (item instanceof Date ? item.toISOString() : item !== null && typeof item === "object" ? JSON.stringify(item) : String(item));
  Object.entries(config.params).forEach(([name, value]) => {
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) value.forEach((item) => joined.searchParams.append(`${name}[]`, text(item)));
    else joined.searchParams.append(name, text(value));
  });
  return /^https?:\/\//.test(String(url)) ? joined.toString() : `${joined.pathname}${joined.search}`;
};

const findRoute = (routes, key, baseKey) => {
  if (Object.prototype.hasOwnProperty.call(routes, key)) return routes[key];
  if (Object.prototype.hasOwnProperty.call(routes, baseKey)) return routes[baseKey];
  const prefix = Object.keys(routes)
    .filter((name) => name.endsWith("*") && key.startsWith(name.slice(0, -1)))
    .sort((a, b) => b.length - a.length)[0];
  return prefix === undefined ? undefined : routes[prefix];
};

/**
 * Answers `fetch` and the axios transport (`axios.get/post/put/patch/delete`, what `apitransport.js` calls) from
 * `routes`: `{ [key]: { status = 200, body } | (req) => ({ status, body }) }`, `req = { method, url, key, body }`.
 * Lookup: the exact key, then "<METHOD> <pathname>", then the longest key ending in `*` that prefixes the key.
 * `axios.create()` instances and `axios(config)` are not covered.
 *
 * `unmatched: "throw"` (default): an unmatched call rejects with `mockHttp: no route for <key>` and `restore()`
 * throws the list, so an `afterEach(() => http.restore())` fails the test even if a component swallowed the
 * rejection. `unmatched: "empty"`: 200 with `[]` for GET and `{}` otherwise.
 *
 * Returns `{ calls, restore }`; `calls` is `[{ via: "fetch" | "axios", method, key, url, body }]` in call order
 * (`body` parsed when it is JSON; a FormData is kept as it is and adds no hash to the key).
 */
export function mockHttp(routes, { unmatched = "throw" } = {}) {
  const calls = [];
  const missing = [];
  const hadFetch = Object.prototype.hasOwnProperty.call(global, "fetch");
  const originalFetch = global.fetch;
  const originalAxios = {};
  AXIOS_METHODS.forEach((name) => {
    originalAxios[name] = axios[name];
  });

  const answer = (via, method, url, body) => {
    const upper = String(method).toUpperCase();
    const key = requestKey({ method: upper, url, body });
    const readable = readBody(body);
    calls.push({ via, method: upper, key, url: String(url), body: readable });
    const route = findRoute(routes, key, baseKeyOf(upper, url));
    if (route === undefined) {
      if (unmatched === "empty") return { status: 200, body: upper === "GET" ? [] : {} };
      missing.push(key);
      return { missing: key };
    }
    const result = typeof route === "function" ? route({ method: upper, url: String(url), key, body: readable }) : route;
    return { status: result.status === undefined ? 200 : result.status, body: result.body };
  };

  global.fetch = (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url || String(input);
    const method = init.method || (input && input.method) || "GET";
    const result = answer("fetch", method, url, init.body);
    if (result.missing) return Promise.reject(new Error(`mockHttp: no route for ${result.missing}`));
    return Promise.resolve(
      new Response(JSON.stringify(result.body), { status: result.status, headers: { "Content-Type": "application/json" } })
    );
  };

  const respond = (via, method, url, body, config) => {
    const result = answer(via, method, withParams(url, config), body);
    if (result.missing) return Promise.reject(new Error(`mockHttp: no route for ${result.missing}`));
    if (result.status >= 400) {
      const error = new Error(`Request failed with status code ${result.status}`);
      error.response = { status: result.status, data: result.body };
      return Promise.reject(error);
    }
    return Promise.resolve({ data: result.body, status: result.status, statusText: "", headers: {}, config: config || {} });
  };
  axios.get = (url, config) => respond("axios", "GET", url, undefined, config);
  axios.post = (url, data, config) => respond("axios", "POST", url, data, config);
  axios.put = (url, data, config) => respond("axios", "PUT", url, data, config);
  axios.patch = (url, data, config) => respond("axios", "PATCH", url, data, config);
  axios.delete = (url, config) => respond("axios", "DELETE", url, undefined, config);

  const restore = () => {
    if (hadFetch) global.fetch = originalFetch;
    else delete global.fetch;
    AXIOS_METHODS.forEach((name) => {
      axios[name] = originalAxios[name];
    });
    if (missing.length > 0) throw new Error(`mockHttp: unmatched requests: ${missing.join(", ")}`);
  };

  return { calls, restore };
}
