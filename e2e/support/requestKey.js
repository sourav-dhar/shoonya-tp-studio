// One key per API request, however the browser or Node spelled it. Used by mockApi (role mode), the recorder and the
// contract test. Pure: no network, no browser.
"use strict";
const crypto = require("node:crypto");

const BASE = "http://api.test";

// JSON.stringify with object keys sorted recursively (arrays keep their order). Written out instead of using a
// replacer so that a key called "__proto__" stays data.
function canonicalJson(value) {
  if (value !== null && typeof value === "object" && typeof value.toJSON === "function") {
    return canonicalJson(value.toJSON());
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined || typeof item === "function" ? "null" : canonicalJson(item))).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const parts = [];
    for (const key of Object.keys(value).sort()) {
      const item = value[key];
      if (item === undefined || typeof item === "function") continue;
      parts.push(`${JSON.stringify(key)}:${canonicalJson(item)}`);
    }
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}

function parsed(url) {
  return new URL(url, BASE);
}

function compare(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function sortedQuery(searchParams) {
  const entries = [...searchParams.entries()].sort(([na, va], [nb, vb]) => compare(na, nb) || compare(va, vb));
  return new URLSearchParams(entries).toString();
}

// The text that gets hashed, or null when the request has no body.
function bodyText(body) {
  if (body === undefined || body === null || body === "") return null;
  if (typeof body === "string") {
    try {
      return canonicalJson(JSON.parse(body));
    } catch (error) {
      return body;
    }
  }
  return canonicalJson(body);
}

function baseKey({ method, url }) {
  return `${String(method).toUpperCase()} ${parsed(url).pathname}`;
}

function requestKey({ method, url, body }) {
  let key = baseKey({ method, url });
  const query = sortedQuery(parsed(url).searchParams);
  if (query) key += `?${query}`;
  const text = bodyText(body);
  if (text !== null) key += ` #${crypto.createHash("sha1").update(text).digest("hex").slice(0, 10)}`;
  return key;
}

module.exports = { canonicalJson, requestKey, baseKey, bodyText };
