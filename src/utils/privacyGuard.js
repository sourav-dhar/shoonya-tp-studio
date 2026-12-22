import axios from "axios";

/**
 * Outbound calls this deployment does not make.
 *
 * The bundled @ai4bharat/indic-transliterate library posts a log of what people type to AI4Bharat's own Shoonya
 * backend (https://backend.shoonya.ai4bharat.org/logs/transliteration_selection/): the whole text of the
 * input box, the language and the selection steps. There is no switch for it in the library, so every request
 * to that host is stopped here, in the one place all of the app's transports pass through (fetch,
 * XMLHttpRequest, axios, beacons). The same goes for every call to AI4Bharat's glossary service: the panel on the task screens searched it
 * with the task's source text as soon as a task was opened, and its add and suggest calls publish typed text.
 * Transliteration suggestion lookups are untouched.
 */

export const BLOCKED_MESSAGE =
  "This is turned off on this deployment: it would send your work to AI4Bharat's servers.";

const BLOCKED_HOST_SUFFIX = "shoonya.ai4bharat.org";
const GLOSSARY_HOST = "glossary-api.ai4bharat.org";

export const isBlockedUrl = (url) => {
  if (typeof url !== "string") return false;
  let parsed;
  try {
    // against the page's address, so that "//host/path" is read as the browser reads it
    parsed = new URL(url, window.location.href);
  } catch (error) {
    return false;
  }
  // "host." is the same host as "host"
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (host === BLOCKED_HOST_SUFFIX || host.endsWith(`.${BLOCKED_HOST_SUFFIX}`)) return true;
  return host === GLOSSARY_HOST;
};

const blockedResponse = () =>
  typeof Response === "function"
    ? new Response("{}", { status: 200, headers: { "content-type": "application/json" } })
    : { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };

const fullUrl = (config) => {
  const url = String((config && config.url) || "");
  const base = (config && config.baseURL) || "";
  // as axios does: an address with a scheme or starting with "//" does not take the base address
  return /^(https?:)?\/\//i.test(url) ? url : `${base.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;
};

/**
 * Wraps XMLHttpRequest.open and send: a blocked request is opened (which sends nothing) but never sent, and ends
 * with an "error" event. Returns the undo.
 */
const guardXhr = () => {
  const proto = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
  if (!proto) return () => {};
  const { open, send } = proto;
  const blocked = new WeakSet();
  proto.open = function guardedOpen(method, url, ...rest) {
    if (isBlockedUrl(String(url))) blocked.add(this);
    else blocked.delete(this);
    return open.call(this, method, url, ...rest);
  };
  proto.send = function guardedSend(body) {
    if (!blocked.has(this)) return send.call(this, body);
    setTimeout(() => {
      this.dispatchEvent(new ProgressEvent("error"));
      this.dispatchEvent(new ProgressEvent("loadend"));
    }, 0);
    return undefined;
  };
  return () => {
    proto.open = open;
    proto.send = send;
  };
};

let installed = null;

/** Installs the guard on fetch, XMLHttpRequest, sendBeacon, the default axios and the given axios instances. */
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
      return config;
    });
    restore.push(() => instance.interceptors.request.eject(id));
  });

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function guardedFetch(input, init) {
      // a string, a Request (it has a url) or a URL object
      const url = input && input.url !== undefined ? input.url : String(input);
      if (isBlockedUrl(url)) return Promise.resolve(blockedResponse());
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

  restore.push(guardXhr());

  installed = () => {
    restore.forEach((undo) => undo());
    installed = null;
  };
  return installed;
};
