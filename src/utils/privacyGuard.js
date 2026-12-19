import axios from "axios";
import { isXlitUrl } from "./xlit/xlitConfig";
import { xlitFetch } from "./xlit/xlitTransport";

/**
 * Outbound calls this deployment does not make.
 *
 * The bundled @ai4bharat/indic-transliterate library posts a log of what people type to AI4Bharat's own Shoonya
 * backend (https://backend.shoonya.ai4bharat.org/logs/transliteration_selection/): the whole text of the
 * input box, the language and the selection steps. There is no switch for it in the library, so every request
 * to that host is stopped here, in the one place all of the app's transports pass through (fetch, axios,
 * beacons). The same goes for the glossary calls that publish text an annotator typed (add and suggest).
 *
 * Transliteration suggestion lookups (the Latin word being typed) are allowed, but only as bare GETs: whatever a
 * component passes, they leave without an Authorization header, cookies or referrer, are debounced and cancelled
 * when superseded, and time out (see xlit/xlitTransport.js). Our access token never goes to the service.
 */

export const BLOCKED_MESSAGE =
  "This is turned off on this deployment: it would send text you typed to AI4Bharat's servers.";

const BLOCKED_HOST_SUFFIX = "shoonya.ai4bharat.org";
const GLOSSARY_HOST = "glossary-api.ai4bharat.org";
const GLOSSARY_WRITE_PATH = /\/(?:glossary\/create|suggest)\/?$/;

export const isBlockedUrl = (url) => {
  if (typeof url !== "string") return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === BLOCKED_HOST_SUFFIX || host.endsWith(`.${BLOCKED_HOST_SUFFIX}`)) return true;
  return host === GLOSSARY_HOST && GLOSSARY_WRITE_PATH.test(parsed.pathname);
};

const blockedResponse = () =>
  typeof Response === "function"
    ? new Response("{}", { status: 200, headers: { "content-type": "application/json" } })
    : { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };

const fullUrl = (config) => {
  const url = (config && config.url) || "";
  const base = (config && config.baseURL) || "";
  return /^https?:\/\//i.test(url) ? url : `${base.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;
};

let installed = null;

/** Installs the guard on fetch, sendBeacon, the default axios and the given axios instances. */
export const installPrivacyGuard = ({ axiosInstances = [] } = {}) => {
  if (installed) installed();
  const restore = [];

  [axios, ...axiosInstances].forEach((instance) => {
    if (!instance || !instance.interceptors) return;
    const id = instance.interceptors.request.use((config) => {
      if (isBlockedUrl(fullUrl(config))) {
        const error = new Error(BLOCKED_MESSAGE);
        error.config = config;
        error.isPrivacyBlock = true;
        error.response = {
          status: 403,
          statusText: "Blocked",
          data: { message: BLOCKED_MESSAGE, why: BLOCKED_MESSAGE },
          headers: {},
          config,
        };
        return Promise.reject(error);
      }
      if (isXlitUrl(fullUrl(config))) {
        // The access token and cookies are ours, not AI4Bharat's.
        const headers = { ...(config.headers || {}) };
        Object.keys(headers).forEach((name) => {
          if (/^(authorization|cookie|proxy-authorization)$/i.test(name)) delete headers[name];
        });
        ["common", "get", "post", "put", "patch", "delete", "head"].forEach((method) => {
          if (headers[method] && typeof headers[method] === "object") {
            headers[method] = { ...headers[method] };
            delete headers[method].Authorization;
            delete headers[method].authorization;
          }
        });
        return { ...config, headers, withCredentials: false };
      }
      return config;
    });
    restore.push(() => instance.interceptors.request.eject(id));
  });

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function guardedFetch(input, init) {
      const url = typeof input === "string" ? input : input && input.url;
      if (isBlockedUrl(url)) return Promise.resolve(blockedResponse());
      if (isXlitUrl(url)) return xlitFetch((...args) => originalFetch.apply(this, args), input, init);
      return originalFetch.call(this, input, init);
    };
    restore.push(() => {
      window.fetch = originalFetch;
    });
  }

  const originalBeacon = navigator.sendBeacon;
  if (typeof originalBeacon === "function") {
    navigator.sendBeacon = function guardedBeacon(url, data) {
      if (isBlockedUrl(String(url))) return false;
      return originalBeacon.call(this, url, data);
    };
    restore.push(() => {
      navigator.sendBeacon = originalBeacon;
    });
  }

  installed = () => {
    restore.forEach((undo) => undo());
    installed = null;
  };
  return installed;
};
