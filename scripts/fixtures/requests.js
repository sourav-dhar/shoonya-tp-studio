// Pure logic for e2e/fixtures/requests.json (the list of requests the screens make): merging what a discover run saw
// and writing the file deterministically. No I/O here; discover.js and record.js read and write.
"use strict";
const { requestKey, canonicalJson } = require("../../e2e/support/requestKey");
const { isReadOnly } = require("./classify");

const MUTATION_NOTE = "mutation: not recorded; tests give an override";
const BASE = "http://api.test";

// Two-space JSON with a final newline. Only the top-level object keys are sorted: response bodies keep the backend's
// key order because screens may render Object.keys order (P-96).
function stableStringify(value) {
  let out = value;
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    out = Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

// The body as data: parsed JSON (keys sorted, so the file does not depend on which spelling was seen), or the raw text.
function bodyData(body) {
  if (body === undefined || body === null || body === "") return undefined;
  if (typeof body === "string") {
    try {
      return JSON.parse(canonicalJson(JSON.parse(body)));
    } catch (error) {
      return body;
    }
  }
  return JSON.parse(canonicalJson(body));
}

function pathOf(url) {
  const parsed = new URL(url, BASE);
  return parsed.pathname + parsed.search;
}

// Whether an entry may be replayed NOW: the file says so AND today's classifier agrees (it knows more than the run that
// wrote the entry: a deny-list entry added since, a body that asks to send mail). Discover, record and the merge below
// all ask this, so a stale `readOnly: true` can never be replayed.
function isReplayable(entry) {
  return entry.readOnly === true && isReadOnly(entry.method, entry.path, { body: entry.body });
}

// observed: [{ method, url, body, role }] from a discover run. Keys come from `observed` only: a key that was not
// seen is dropped (and listed). `readOnly` and `note` of a key that already exists are kept, except that a stale
// `readOnly: true` is flipped to false when the classifier now says no (and listed in `flipped`); a false never
// becomes true.
function mergeRequests(previous, observed) {
  const before = new Map((previous || []).map((entry) => [entry.key, entry]));
  const seen = new Map();
  for (const request of observed) {
    const key = requestKey(request);
    const path = pathOf(request.url);
    const entry = seen.get(key) || { key, method: String(request.method).toUpperCase(), path, roles: new Set() };
    // the smallest spelling of the query, so the file does not depend on the order of the observations
    if (path < entry.path) entry.path = path;
    const body = bodyData(request.body);
    if (body !== undefined) entry.body = body;
    entry.roles.add(request.role);
    seen.set(key, entry);
  }
  const flipped = [];
  const entries = [...seen.keys()].sort().map((key) => {
    const entry = seen.get(key);
    const old = before.get(key);
    const classified = isReadOnly(entry.method, entry.path, { body: entry.body });
    const readOnly = old ? old.readOnly === true && classified : classified;
    if (old && old.readOnly === true && !classified) flipped.push(key);
    const out = { key, method: entry.method, path: entry.path };
    if ("body" in entry) out.body = entry.body;
    out.roles = [...entry.roles].sort((a, b) => a - b);
    out.readOnly = readOnly;
    if (old && old.note !== undefined) out.note = old.note;
    else if (!readOnly) out.note = MUTATION_NOTE;
    return out;
  });
  const dropped = [...before.keys()].filter((key) => !seen.has(key)).sort();
  return { entries, dropped, flipped };
}

module.exports = { stableStringify, mergeRequests, isReplayable, MUTATION_NOTE };
